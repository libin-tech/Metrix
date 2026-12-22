import { fuyaoDefaults } from '../../shared/fuyao.js'
import { LRUCache } from 'lru-cache'
import { setTimeout as sleep } from 'node:timers/promises'
import { z } from 'zod'
import { marketPeriod, remote, requireValue, Problem, id, type Row, type Route } from '../core.js'
import type { Store } from '../store.js'
import type { Config } from '../config.js'
import { SourceCooldown } from '../sourceRetry.js'
export const symbol = (code: string) => code.slice(-2).toLowerCase() + code.slice(0, 6)
export const ticker = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^\d{6}\.(SH|SZ|BJ)$/)
export type Data = { item: Row[]; timestamp: number; total?: number }
export function unique(rows: Row[], field = 'thscode') {
  const items = new Map<string, Row>()
  for (const row of rows) {
    const key = row[field]
    requireValue(key && !items.has(key), '上游数据缺少代码或返回重复代码', 502)
    items.set(key, row)
  }
  return items
}
export class Fuyao {
  private memory = new LRUCache<string, Data>({ max: 64 })
  private pending = new Map<string, Promise<Data>>()
  private lastRequestAt = 0
  private controller = new AbortController()
  private cooldown: SourceCooldown
  constructor(
    private config: Config,
    private db: Store,
  ) {
    this.cooldown = new SourceCooldown(db, 'quant-fuyao-paused', 'Fuyao')
  }
  reset() {
    this.controller.abort()
    this.controller = new AbortController()
    this.memory.clear()
    this.pending.clear()
  }
  configured() {
    return !!this.config.active('market-data')
  }
  private async payload(path: string, signal: AbortSignal): Promise<Row> {
    const settings = this.config.active('market-data')
    requireValue(settings, '请先配置同花顺 Fuyao 数据源', 409)
    this.cooldown.check()
    const gap = settings.requestGapMs ?? fuyaoDefaults.requestGapMs
    while (this.lastRequestAt + gap > Date.now())
      await sleep(this.lastRequestAt + gap - Date.now(), undefined, { signal })
    signal.throwIfAborted()
    this.cooldown.check()
    this.lastRequestAt = Date.now()
    try {
      const response = await remote(
        settings.apiUrl.replace(/\/$/, '') + '/api/' + path,
        { headers: { 'X-api-key': settings.apiKey }, signal },
        settings.timeout,
      )
      const payload = (await response.json()) as Row
      if (payload.code !== 0) throw new Problem('请求失败 ' + Number(payload.code), 502)
      this.cooldown.success()
      return payload.data as Row
    } catch (error) {
      signal.throwIfAborted()
      throw this.cooldown.fail(error)
    }
  }
  private async request(path: string, signal: AbortSignal): Promise<Data> {
    const data = await this.payload(path, signal)
    if (!Array.isArray(data?.item)) throw this.cooldown.fail(new Problem('响应格式错误', 502))
    return data as Data
  }
  async marketDump(kind: 'daily-k' | 'daily-k-10d' | 'adjustment-factors', signal: AbortSignal) {
    const data = await this.payload('dump/market-dumps/' + kind + '/download-url', AbortSignal.any([this.controller.signal, signal]))
    const link = typeof data?.presigned_url === 'string' ? new URL(data.presigned_url) : null
    requireValue(link?.protocol === 'https:' && !link.username && !link.password, '全市场数据下载地址无效', 502)
    return link
  }
  get(path: string, ttl = 0) {
    const key = path.includes('/prices/snapshot?') ? marketPeriod() + path : path
    const previous = this.memory.get(key),
      flight = this.pending.get(key)
    if (previous) return Promise.resolve(previous)
    if (flight) return flight
    const signal = this.controller.signal
    const promise = this.request(path, signal)
      .then((data) => {
        signal.throwIfAborted()
        this.memory.set(key, data, {
          ttl: Math.max(
            ttl,
            1000 * (this.config.active('market-data')?.requestInterval ?? fuyaoDefaults.requestInterval),
          ),
        })
        return data
      })
      .finally(() => {
        if (!signal.aborted) this.pending.delete(key)
      })
    this.pending.set(key, promise)
    return promise
  }
  async pages(path: string) {
    const rows: Row[] = []
    for (let page = 0; page < 32; page++) {
      const data = await this.get(path + 'limit=10000&offset=' + rows.length)
      rows.push(...data.item)
      const done = data.total == null ? data.item.length < 10000 : rows.length === data.total
      if (done && rows.length && unique(rows).size === rows.length) return { ...data, item: rows }
      requireValue(data.item.length && rows.length <= (data.total ?? Infinity), 'Fuyao 分页异常', 502)
    }
    throw new Problem('Fuyao 分页超限', 502)
  }
  statement(path: string, query: string, signal: AbortSignal) {
    // The financial history record owns this cache, including deletion and refresh.
    return this.request(
      'a-share/financials/' + path + '?' + query,
      AbortSignal.any([this.controller.signal, signal]),
    )
  }
  stocks() {
    return this.pages('a-share/prices/snapshot?')
  }
  basics(): Row[] {
    return this.db.read('basics')?.items ?? []
  }
  async sync() {
    if (!this.configured())
      return { configurationRequired: true, inserted: 0, updated: 0, unchanged: 0, total: 0 }
    const data = await this.pages('meta/tickers/list?asset_type=a-share&')
    const old = unique(this.basics(), 'tsCode')
    let inserted = 0,
      updated = 0
    const items = data.item.map((r) => {
      const tsCode = ticker.parse(r.thscode)
      requireValue(
        r.asset_type === 'a-share' && r.name && tsCode.startsWith(r.ticker + '.'),
        '标的格式错误',
        502,
      )
      const previous = old.get(tsCode)
      inserted += Number(!previous)
      updated += Number(!!previous && previous.name !== r.name)
      return { tsCode, symbol: r.ticker, name: r.name, market: tsCode.slice(-2) }
    })
    this.db.save('basics', { items })
    return {
      configurationRequired: false,
      inserted,
      updated,
      unchanged: items.length - inserted - updated,
      total: items.length,
    }
  }
  register(route: Route) {
    const search = (keyword = ''): Row[] => {
      const industry = this.db.read('industry') ?? {}
      const term = keyword.trim().toUpperCase()
      return this.basics()
        .filter((r) => r.tsCode.includes(term) || r.name.toUpperCase().includes(term))
        .map((r) => ({ ...r, industry: industry[r.tsCode]?.name }))
    }
    route('POST', 'stock-basic/sync', () => this.sync())
    route('GET', 'stock-basic/page', ({ query }) => {
      const items = search(query.keyword),
        page = id.parse(query.page ?? 1),
        size = Math.min(500, id.parse(query.size ?? 20))
      return { records: items.slice((page - 1) * size, page * size), total: items.length }
    })
    route('GET', 'stocks/search', ({ query }) =>
      query.keyword?.trim()
        ? search(query.keyword)
            .slice(0, 30)
            .map((r) => ({ stockCode: r.tsCode, stockName: r.name, market: r.market }))
        : [],
    )
  }
}
