import { z } from 'zod'
import { date, id, label, requireValue, stamp, type Route } from './core.js'
import { selectedQuotes } from './market/quotes.js'
import { ticker, type Fuyao } from './market/fuyao.js'
import type { QuantRepository } from './quant/repository.js'
import type { Store } from './store.js'
import type { WatchQuote } from '../shared/watchlist.js'

const group = z.object({ name: label.max(40) })
const membership = z.object({ groupId: id.nullable() })
const stock = membership.extend({ stockCode: ticker, stockName: label })
const positivePrice = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null

export function registerWatchlist(route: Route, db: Store, fu: Fuyao, repository: QuantRepository) {
  const groups = () => db.list('watchGroup')
  const stocks = () => db.list('watchStock')
  const findStock = (code: string) => stocks().find(row => row.stockCode === code)
  function checkGroup(groupId: number | null) {
    if (groupId !== null) db.get('watchGroup', groupId)
  }
  function saveGroup(body: unknown, key?: string) {
    const { name } = group.parse(body)
    return db.transaction(() => {
      requireValue(!groups().some(row => row.id !== Number(key) && row.name === name), '分组名称已存在', 409)
      return key ? db.update('watchGroup', key, { name }) : db.create('watchGroup', { name })
    })
  }

  async function quotes(codes: string[]) {
    const result: Record<string, WatchQuote> = {}
    if (!codes.length) return result
    const snapshots = fu.configured()
      ? await selectedQuotes(codes, () => fu.stocks(), ['last_price', 'open_price', 'high_price', 'low_price', 'price_change_ratio_pct']).catch(() => [])
      : []
    for (const [code, { row, timestamp, source }] of snapshots) {
      result[code] = {
        lastPrice: row.last_price, open: positivePrice(row.open_price), high: positivePrice(row.high_price),
        low: positivePrice(row.low_price), changePct: row.price_change_ratio_pct ?? null,
        asOf: stamp(timestamp), source: 'snapshot', provider: source,
      }
    }
    const missing = codes.filter(code => !result[code])
    for (const bar of await repository.latestDailyQuotes(missing, date())) {
      result[bar.code] = {
        lastPrice: bar.close, open: positivePrice(bar.open), high: positivePrice(bar.high), low: positivePrice(bar.low),
        changePct: bar.prevClose && bar.prevClose > 0 ? (bar.close / bar.prevClose - 1) * 100 : null,
        asOf: bar.date, source: 'daily',
      }
    }
    return result
  }

  route('GET', 'watchlist', () => ({ groups: groups(), stocks: stocks() }))
  route('GET', 'watchlist/quotes', () => quotes(stocks().map(row => row.stockCode)))
  route('POST', 'watchlist/groups', ({ body }) => saveGroup(body))
  route('PUT', 'watchlist/groups/:id', ({ params, body }) => saveGroup(body, params.id))
  route('DELETE', 'watchlist/groups/:id', ({ params }) => db.transaction(() => {
    const key = id.parse(params.id)
    db.remove('watchGroup', key)
    for (const row of stocks().filter(row => row.groupId === key))
      db.update('watchStock', row.id, { groupId: null })
  }))
  route('POST', 'watchlist/stocks', async ({ body }) => {
    const input = stock.parse(body)
    const existing = findStock(input.stockCode)
    if (existing) return { stock: existing, created: false }
    checkGroup(input.groupId)
    const quote = (await quotes([input.stockCode]))[input.stockCode]
    return db.transaction(() => {
      const concurrent = findStock(input.stockCode)
      if (concurrent) return { stock: concurrent, created: false }
      checkGroup(input.groupId)
      const saved = db.create('watchStock', {
        ...input, addedOn: date(), addedPrice: quote?.lastPrice ?? null, addedPriceTime: quote?.asOf ?? null,
      })
      return { stock: saved, created: true }
    })
  })
  route('PUT', 'watchlist/stocks/:id', ({ params, body }) => db.transaction(() => {
    const patch = membership.parse(body)
    checkGroup(patch.groupId)
    return db.update('watchStock', params.id, patch)
  }))
  route('DELETE', 'watchlist/stocks/:id', ({ params }) => db.remove('watchStock', params.id))
}
