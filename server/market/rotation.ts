import type { RotationSnapshot } from '../../shared/rotation.js'
import { createHash } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import { date, marketPeriod, stamp, requireValue, reason, remote, type Row } from '../core.js'
import type { Store } from '../store.js'
import { symbol, unique, type Fuyao } from './fuyao.js'
import { northbound, minuteTrend } from './sources.js'
import { approvedCodes } from '../../shared/industries.js'

export const benchmarks: Record<string, string> = {
  '000001.SH': '上证指数',
  '399001.SZ': '深证成指',
  '399006.SZ': '创业板指',
  '000300.SH': '沪深300',
  '399373.SZ': '大盘价值',
  '399376.SZ': '小盘成长',
  '399371.SZ': '国证价值',
  '399370.SZ': '国证成长',
  '000852.SH': '中证1000',
}
const root = 'a-share-index/'
const valid = (x: unknown) => x != null && String(x).trim() !== '' && Number.isFinite(Number(x))
const cents = (x: string) => Math.round(Number(x) * 100)
export function indexReturn(now: Row, days: Row[], tradeDate: string) {
  const sorted = days
    .filter((d) => date(d.date_ms) < tradeDate)
    .sort((a, b) => b.date_ms - a.date_ms)
    .slice(0, 5)
  requireValue(
    sorted.length === 5 &&
      new Set(sorted.map((d) => date(d.date_ms))).size === 5 &&
      sorted.every((d) => d.close_price > 0) &&
      Math.abs(sorted[0].close_price - now.prev_price) < 0.0001 &&
      now.last_price > 0 &&
      valid(now.price_change_ratio_pct),
    '指数日线缺失或昨收不匹配',
    502,
  )
  return {
    price: now.last_price,
    change: now.price_change_ratio_pct,
    five: (now.last_price / sorted[4].close_price - 1) * 100,
    baseDate: date(sorted[4].date_ms),
  }
}
export function aggregate(
  catalog: Row[],
  members: Map<string, Row[]>,
  quotes: Row[],
  history: Row[],
  stocks: Row[],
  flows: Row[],
  tradeDate: string,
) {
  const index = unique(quotes),
    daily = unique(history),
    prices = unique(stocks),
    money = unique(flows, 'symbol')
  const industry: Row = {}
  const sectors = catalog.map(({ thscode: code, name }) => {
    const rows = members.get(code)
    requireValue(rows?.length && daily.has(code) && index.has(code), '行业数据不完整 ' + code, 502)
    let net = 0
    const ranked: Row[] = []
    for (const member of rows) {
      const key = member.thscode,
        q = prices.get(key),
        f = money.get(symbol(key))
      requireValue(
        !industry[key] &&
          q &&
          f &&
          [f.r0_in, f.r0_out, f.r0_net].every(valid) &&
          Math.abs(cents(f.r0_in) - cents(f.r0_out) - cents(f.r0_net)) <= 1,
        '资金或行情不完整 ' + key,
        502,
      )
      industry[key] = { code, name, stockName: member.name }
      net += cents(f.r0_net)
      if (q.volume === 0 && Number(f.amount) === 0 && Number(f.r0_net) === 0) continue
      requireValue(
        q.volume > 0 && q.last_price > 0 && valid(q.price_change_ratio_pct),
        '成分股报价缺失 ' + key,
        502,
      )
      ranked.push({ id: key, name: member.name, change: Number(q.price_change_ratio_pct) })
    }
    ranked.sort((a, b) => b.change - a.change || a.id.localeCompare(b.id))
    const top = ranked[0]
    requireValue(top, '暂无可参选的成分股 ' + name, 502)
    return {
      code,
      name,
      ...indexReturn(index.get(code)!, daily.get(code)!.item, tradeDate),
      net: net / 1e10,
      leader: top.name,
      leaderCode: top.id,
      leaderChange: top.change,
      ties: ranked.filter((r) => r.change === top.change).map((r) => r.id),
      count: rows.length,
      active: ranked.length,
    }
  })
  requireValue(new Set(sectors.map((s) => s.baseDate)).size === 1, '行业交易日未对齐', 502)
  return { sectors, industry }
}
async function loadMoney(signal: AbortSignal) {
  const rows: Row[] = []
  for (let page = 1; page <= 25; page++) {
    const data = await (
      await remote(
        'https://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/MoneyFlow.ssl_bkzj_ssggzj?sort=symbol&asc=1&num=500&page=' +
          page,
        { signal },
      )
    ).json()
    requireValue(Array.isArray(data), '新浪资金格式异常', 502)
    rows.push(...data)
    if (data.length < 500) return rows
    await sleep(600, undefined, { signal })
  }
  throw new Error('Incomplete money flow')
}
export class Rotation {
  private controller = new AbortController()
  private pending?: Promise<void>
  private funding?: { period: string; request: Promise<Row> }
  private retryAt = 0
  private progress: Row = { state: 'idle' }
  constructor(
    private db: Store,
    private fu: Fuyao,
  ) {}
  reset() {
    this.controller.abort()
    this.funding = undefined
    this.controller = new AbortController()
    this.pending = undefined
    this.retryAt = 0
    this.progress = { state: 'idle' }
  }
  industry(code: string): { name: string; code: string; stockName: string } | undefined {
    return this.db.read('industry')?.[code]
  }
  snapshot() {
    if (!this.fu.configured()) return { state: 'configurationRequired' }
    const cached = this.db.read('rotation')
    const now = stamp(),
      clock = now.slice(11, 16)
    const live =
      clock >= '09:30' &&
      clock <= '15:05' &&
      (clock <= '11:31' || clock >= '13:00') &&
      ![0, 6].includes(new Date(now.slice(0, 10)).getUTCDay())
    const ttl = live ? 60000 : 3600000
    const expired = !this.db.read('rotation', ttl)
    const stale = expired || cached?.tradeDate !== date()
    const refresh = expired || cached?.fetchedAt?.slice(0, 10) !== date()
    if (refresh && !this.pending && Date.now() >= this.retryAt) this.start()
    return { ...cached, ...this.progress, stale, north: this.db.read('north')?.rows ?? cached?.north ?? [] }
  }
  async closingSnapshot(day: string): Promise<Row> {
    await this.pending
    const cached = this.db.read('rotation')
    if (day !== date() || cached?.asOf >= day + ' 15:00:00') return cached ?? {}
    if (Date.now() < this.retryAt) return cached ?? {}
    this.start()
    await this.pending
    return this.db.read('rotation') ?? {}
  }
  private start() {
    this.progress = { state: 'loading', loaded: 0, total: approvedCodes.length }
    const signal = this.controller.signal
    this.pending = this.build(signal)
      .then(() => {
        if (!signal.aborted) this.progress = { state: 'ready' }
      })
      .catch((e) => {
        if (signal.aborted) return
        this.db.logs.background('rotation', e)
        this.progress = { ...this.progress, state: 'failed', error: reason(e) }
        this.retryAt = Date.now() + 60000
      })
      .finally(() => {
        if (!signal.aborted) this.pending = undefined
      })
  }
  private async history(codes: string[], day: string, signal: AbortSignal) {
    const end = Date.parse(day + 'T00:00:00+08:00') - 1
    const rows: Row[] = []
    for (let i = 0; i < codes.length; i += 10) {
      const batch = codes.slice(i, i + 10)
      const key = 'daily:' + batch.join(',')
      const cached = this.db.read(key)
      if (cached?.day === day) {
        rows.push(...cached.item)
        continue
      }
      const { item } = await this.fu.get(
        root +
          'prices/historical-batch?interval=1d&start=' +
          (end - 32 * 86400000) +
          '&end=' +
          end +
          '&thscodes=' +
          batch.join(','),
      )
      signal.throwIfAborted()
      const byCode = unique(item)
      requireValue(
        batch.every((c) => byCode.get(c)?.item?.length >= 5),
        '指数日线不全',
        502,
      )
      this.db.save(key, { item, day })
      rows.push(...item)
    }
    return rows
  }
  async build(signal: AbortSignal) {
    const day = date()
    const catalog = (await this.fu.get(root + 'catalog/ths-index-list?tag=industry', 3600000)).item.filter(
      (r) => /^881\d{3}\.TI$/.test(r.thscode),
    )
    const codes = [...unique(catalog).keys()].sort()
    requireValue(codes.join() === approvedCodes.join(), 'Fuyao 行业目录发生变更，请核对目录', 502)
    const members = new Map<string, Row[]>()
    for (const code of codes) {
      signal.throwIfAborted()
      const key = 'members:' + code
      const cache = this.db.read(key)
      const data =
        cache?.day === day ? cache : await this.fu.get(root + 'constituents/ths-stock-list?thscode=' + code)
      signal.throwIfAborted()
      requireValue(
        data.item.length && (data.total == null || data.total === data.item.length),
        '行业成分不完整 ' + code,
        502,
      )
      if (cache?.day !== day) this.db.save(key, { day, item: data.item })
      members.set(code, data.item)
      this.progress.loaded = members.size
    }
    const history = await this.history(codes, day, signal)
    const bases = Object.keys(benchmarks)
    const benchHistory = await this.history(bases, day, signal).catch(() => [])
    const [quote, stock, flow, bench, north, trends] = await Promise.all([
      this.fu.get(root + 'prices/snapshot?thscodes=' + codes.join(',')),
      this.fu.stocks(),
      this.funds(),
      this.fu.get(root + 'prices/snapshot?thscodes=' + bases.join(',')).catch(() => null),
      this.north(signal),
      Promise.all(bases.slice(0, 3).map((c) => minuteTrend(symbol(c), signal).catch(() => []))),
    ])
    signal.throwIfAborted()
    const tradeDate = date(quote.timestamp)
    requireValue(
      tradeDate === date(stock.timestamp) && tradeDate <= day && day === date(),
      '行情交易日不一致',
      502,
    )
    requireValue(flow.day === day, '资金采集跨日', 502)
    const { sectors, industry } = aggregate(
      catalog,
      members,
      quote.item,
      history,
      stock.item,
      flow.rows,
      tradeDate,
    )
    const daily = unique(benchHistory)
    const indices = bases.flatMap((code, i) => {
      const q = bench?.item.find((r) => r.thscode === code)
      if (!q || !bench || date(bench.timestamp) !== tradeDate || !daily.has(code)) return []
      try {
        return [
          {
            code: code.slice(0, 6),
            name: benchmarks[code],
            ...indexReturn(q, daily.get(code)!.item, tradeDate),
            trend: trends[i] ?? [],
            turnover: q.turnover,
          },
        ]
      } catch {
        return []
      }
    })
    const complete = indices.length === bases.length
    const asOf = stamp(quote.timestamp)
    requireValue(asOf >= (this.db.read('rotation')?.asOf ?? ''), '快照早于已有数据', 502)
    const snapshot: RotationSnapshot & Row = {
      sectors,
      industryCount: codes.length,
      codes,
      version: createHash('sha256').update(codes.join()).digest('hex').slice(0, 12),
      tradeDate,
      asOf,
      stockAsOf: stamp(stock.timestamp),
      fundsFetchedAt: flow.at,
      fetchedAt: stamp(),
      source: 'Fuyao / 新浪',
      indices: complete ? indices.slice(0, 4) : [],
      styles: complete ? indices.slice(4) : [],
      turnover: complete ? (indices[0].turnover + indices[1].turnover) / 1e8 : null,
      north,
    }
    this.db.transaction(() => {
      this.db.save('industry', industry)
      this.db.save('rotation', snapshot)
    })
    this.retryAt = Date.now() + 60000
  }
  funds() {
    const period = marketPeriod()
    if (this.funding?.period === period) return this.funding.request
    const request = this.money(this.controller.signal, period).finally(() => {
      if (this.funding?.request === request) this.funding = undefined
    })
    this.funding = { period, request }
    return request
  }
  private async money(signal: AbortSignal, period: string) {
    const old = this.db.read('money', 300000)
    if (old?.period === period) return old
    const day = date()
    const rows = await loadMoney(signal)
    requireValue(day === date(), '资金采集跨日', 502)
    unique(rows, 'symbol')
    signal.throwIfAborted()
    const data = { rows, day, period, at: stamp() }
    if (marketPeriod() === period) this.db.save('money', data)
    return data
  }
  private async north(signal: AbortSignal) {
    const cached = this.db.read('north', 3600000)
    if (cached) return cached.rows
    const rows = await northbound(signal).catch(() => [])
    signal.throwIfAborted()
    if (rows.length === 20) this.db.save('north', { rows })
    return this.db.read('north')?.rows ?? []
  }
}
