import { Decimal } from 'decimal.js'
import { z } from 'zod'
import { date, id, label, positive, requireValue, stamp, type Row, type Route } from './core.js'
import { type Store } from './store.js'
import { type Fuyao, ticker } from './market/fuyao.js'
import { selectedQuotes } from './market/quotes.js'
const amount = z.coerce.number().refine((n) => Math.abs(n) < 1e13 && new Decimal(n).dp() <= 2)
const account = z.object({
  brokerName: label.max(10),
  accountNumber: z.string().max(30).nullish(),
  remark: z.string().max(50).nullish(),
  totalPrincipal: amount.refine((n) => n >= 0).default(0),
  realizedProfitLoss: amount.default(0),
})
const holding = z.object({
  stockCode: ticker,
  stockName: label,
  cost: positive.min(0.001).max(1e9),
  quantity: positive.min(0.01).max(1e12),
})
const ratio = z.number().min(0).max(100).nullish()
const plan = z
  .object({
    enabled: z.boolean(),
    firstTargetPrice: positive.nullish(),
    secondTargetPrice: positive.nullish(),
    firstTargetRatio: ratio,
    secondTargetRatio: ratio,
    trailingDrawdownPercent: z.number().min(0.1).max(100).nullish(),
    expiresOn: z.iso.date().nullish(),
  })
  .refine(
    (p) =>
      !p.enabled ||
      (!!(p.firstTargetPrice || p.secondTargetPrice || p.trailingDrawdownPercent) &&
        (p.firstTargetRatio ?? 0) + (p.secondTargetRatio ?? 0) <= 100 &&
        (!p.firstTargetPrice || !p.secondTargetPrice || p.secondTargetPrice > p.firstTargetPrice)),
  )
const money = (n: Decimal) => n.toDecimalPlaces(2).toNumber()
function percent(n: Decimal, d: Decimal) {
  return d.isZero() ? null : money(n.mul(100).div(d))
}
export function resolvePlan(p: Row, price?: number): Row {
  const result = (status: string, nextTargetPrice: number | null = null) => ({
    ...p,
    status,
    nextTargetPrice,
  })
  if (!p.enabled) return result('DISABLED')
  if (p.trailingStopTriggered) return result('TRAILING_STOP_TRIGGERED')
  if (p.expiresOn && p.expiresOn < date()) return result('EXPIRED')
  const tracking =
    p.trailingPeakPrice ||
    (price && price >= p.secondTargetPrice && p.secondTargetPrice) ||
    (!p.firstTargetPrice && !p.secondTargetPrice)
  if (!price) return result('WAITING', p.firstTargetPrice ?? p.secondTargetPrice)
  if (!tracking && p.firstTargetPrice && price >= p.firstTargetPrice)
    return result('FIRST_TARGET_REACHED', p.secondTargetPrice)
  if (!tracking) return result('WAITING', p.firstTargetPrice ?? p.secondTargetPrice)
  if (!p.trailingDrawdownPercent) return result('SECOND_TARGET_REACHED')
  const peak = Math.max(p.trailingPeakPrice ?? price, price)
  const hit = new Decimal(price)
    .mul(100)
    .lte(new Decimal(peak).mul(new Decimal(100).minus(p.trailingDrawdownPercent)))
  return {
    ...result(hit ? 'TRAILING_STOP_TRIGGERED' : 'TRACKING'),
    trailingPeakPrice: peak,
    trailingStopTriggered: hit,
  }
}
export class Portfolio {
  private refreshing?: Promise<void>
  private done = new Set<number>()
  constructor(
    private db: Store,
    private fu: Fuyao,
  ) {}
  list(accountId?: number, keyword = '') {
    const accounts = this.db.list('account').filter((a) => !accountId || accountId === a.id)
    const byId = new Map(accounts.map((a) => [a.id, a]))
    const all = this.db.list('holding').filter((r) => byId.has(r.accountId))
    let value = new Decimal(0),
      cost = new Decimal(0),
      refreshTime = ''
    const holdings = all
      .map((h) => {
        const a = byId.get(h.accountId)!,
          price = h.cachedPrice
        const current = new Decimal(price ?? 0).mul(h.quantity),
          basis = new Decimal(h.cost).mul(h.quantity)
        if (price) {
          value = value.add(current)
          cost = cost.add(basis)
          refreshTime = refreshTime > h.cachedPriceTime ? refreshTime : h.cachedPriceTime
        }
        return {
          ...h,
          marketValue: price ? money(current) : null,
          stockCode: h.stockCode,
          stockName: h.stockName,
          brokerName: a.brokerName,
          accountNumber: a.accountNumber,
          currentPrice: price ?? null,
          profitLossAmount: price ? money(current.minus(basis)) : null,
          profitLossPercent: price ? percent(current.minus(basis), basis) : null,
          takeProfitPlan: resolvePlan(h.takeProfitPlan ?? { enabled: false }, price),
        }
      })
      .filter((h) =>
        [h.brokerName, h.stockName, h.stockCode].some((x) =>
          x.toUpperCase().includes(keyword.trim().toUpperCase()),
        ),
      )
    const sum = (field: string) => accounts.reduce((s, a) => s.add(a[field] ?? 0), new Decimal(0))
    const profit = value.minus(cost),
      realized = sum('realizedProfitLoss')
    const summary = {
      totalMarketValue: money(value),
      totalProfitLossAmount: money(profit),
      totalProfitLossPercent: percent(profit, cost),
      refreshTime: refreshTime || null,
    }
    const accountSummary = {
      totalPrincipal: money(sum('totalPrincipal')),
      totalAssets: money(value),
      totalMarketValue: money(value),
      totalProfitLoss: money(profit),
      realizedProfitLoss: money(realized),
      cumulativeProfitLoss: money(profit.plus(realized)),
    }
    return { holdings, summary, accountSummary }
  }
  private add(accountId: number, items: z.infer<typeof holding>[]) {
    this.db.transaction(() => {
      this.db.get('account', accountId)
      const old = this.db.list('holding')
      requireValue(old.length + items.length <= 100, '最多添加 100 条持仓')
      const codes = new Set(old.filter((r) => r.accountId === accountId).map((r) => r.stockCode))
      for (const item of items) {
        requireValue(!codes.has(item.stockCode), '该账户已存在该持仓')
        codes.add(item.stockCode)
        this.db.create('holding', { ...item, accountId, cost: new Decimal(item.cost).toDP(3).toNumber() })
      }
    })
  }
  private defaults() {
    const rows = this.db
      .list('holding')
      .filter(
        (r) =>
          !r.takeProfitPlan?.firstTargetPrice &&
          !r.takeProfitPlan?.secondTargetPrice &&
          !r.takeProfitPlan?.trailingDrawdownPercent,
      )
    return this.db.transaction(() => {
      for (const row of rows) {
        const target = (factor: string) => new Decimal(row.cost).mul(factor).toDP(3).toNumber()
        this.db.update('holding', row.id, {
          takeProfitPlan: {
            enabled: true,
            firstTargetPrice: target('1.1'),
            secondTargetPrice: target('1.2'),
            firstTargetRatio: 25,
            secondTargetRatio: 25,
            trailingDrawdownPercent: 8,
          },
        })
      }
      return rows.length
    })
  }
  private refresh() {
    const list = this.list().holdings
    if (!list.length || this.refreshing) return list
    requireValue(this.fu.configured(), '请先配置 Fuyao')
    this.done.clear()
    this.refreshing = selectedQuotes(list.map(h => h.stockCode), () => this.fu.stocks(), ['last_price'])
      .then((prices) => {
        this.db.transaction(() => {
          for (const h of this.db.list('holding')) {
            const quote = prices.get(h.stockCode)
            if (!quote || stamp(quote.timestamp) < (h.cachedPriceTime ?? '')) continue
            const price = quote.row.last_price
            this.db.update('holding', h.id, {
              cachedPrice: price,
              cachedPriceTime: stamp(quote.timestamp),
              cachedPriceSource: quote.source,
              takeProfitPlan: resolvePlan(h.takeProfitPlan ?? { enabled: false }, price),
            })
          }
        })
      })
      .catch((error) => {
        this.db.logs.background('portfolio', error, 'warn')
        console.warn('行情刷新失败，保留上次估值')
      })
      .finally(() => {
        this.done = new Set(list.map((h) => h.id))
        this.refreshing = undefined
      })
    return list
  }
  register(route: Route) {
    const db = this.db
    route('GET', 'portfolio/accounts', () => db.list('account'))
    route('POST', 'portfolio/accounts', ({ body }) => db.create('account', account.parse(body)))
    route('PUT', 'portfolio/accounts/:id', ({ params, body }) =>
      db.update('account', params.id, account.parse(body)),
    )
    route('DELETE', 'portfolio/accounts/:id', ({ params }) =>
      db.transaction(() => {
        const key = id.parse(params.id)
        for (const r of db.list('holding').filter((r) => r.accountId === key)) db.remove('holding', r.id)
        db.remove('account', key)
      }),
    )
    route('GET', 'portfolio/holdings', ({ query }) =>
      this.list(id.optional().parse(query.accountId), query.keyword),
    )
    route('POST', 'portfolio/holdings', ({ body }) =>
      this.add(z.object({ accountId: id }).parse(body).accountId, [holding.parse(body)]),
    )
    route('POST', 'portfolio/holdings/batch', ({ query, body }) =>
      this.add(id.parse(query.accountId), z.array(holding).min(1).max(100).parse(body)),
    )
    route('DELETE', 'portfolio/holdings/:id', ({ params }) => db.remove('holding', params.id))
    route('PUT', 'portfolio/holdings/:id/take-profit-plan', ({ params, body }) => {
      db.update('holding', params.id, { takeProfitPlan: plan.parse(body) })
    })
    route('POST', 'portfolio/holdings/take-profit-plans/default', () => this.defaults())
    route('POST', 'portfolio/holdings/refresh-prices', () => this.refresh())
    route('POST', 'portfolio/holdings/poll-refreshed', ({ body }) => {
      const ids = z.array(id).parse(body)
      return Object.fromEntries(
        this.list()
          .holdings.filter((h) => ids.includes(h.id) && this.done.has(h.id))
          .map((h) => [h.id, h]),
      )
    })
    route('GET', 'market-workbench/holdings', () => this.list().holdings.slice(0, 8))
    route('GET', 'market-workbench/account-summary', () => this.list().accountSummary)
  }
}
