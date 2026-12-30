import type { DailyBar, StockMeta } from '../../shared/quant.js'
import type { WyckoffResult, WyckoffQuery, WyckoffPoint } from '../../shared/wyckoff.js'
import { analyzeWyckoff } from './wyckoff.js'
import type { ResearchStock } from '../../shared/research.js'
import type {
  PriceSpreadQuery,
  PriceSpreadResult,
  SpreadAdjustment,
  SpreadHistory,
  SpreadPoint,
  SpreadStatistics,
} from '../../shared/priceSpread.js'
import type { Store } from '../store.js'
import { date, stamp } from '../core.js'
import { suggestStocks } from '../market/research.js'
import { cached } from '../market/sources.js'
import type { CorporateAction, QuantRepository } from './repository.js'
import { isAShare, type QuantSources } from './sources.js'

const positivePrice = (value: number) => Number.isFinite(value) && value > 0

function validHistory(bars: readonly DailyBar[], adjustment: SpreadAdjustment) {
  const byDate = new Map(
    bars
      .filter(
        (bar) =>
          bar.tradable && positivePrice(bar.close) && (adjustment === 'none' || positivePrice(bar.adjusted)),
      )
      .map((bar) => [bar.date, bar]),
  )
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export function summarizeSpread(values: number[]): SpreadStatistics {
  const current = values.at(-1) ?? null
  if (current === null) return { current, mean: null, standardDeviation: null, zScore: null }
  let mean = 0,
    squaredDeviation = 0
  for (const [index, value] of values.entries()) {
    const delta = value - mean
    mean += delta / (index + 1)
    squaredDeviation += delta * (value - mean)
  }
  const standardDeviation =
    values.length > 1 ? Math.sqrt(Math.max(0, squaredDeviation) / (values.length - 1)) : null
  return {
    current,
    mean,
    standardDeviation,
    zScore: standardDeviation ? (current - mean) / standardDeviation : null,
  }
}

// Use consecutive common closes so both returns span the same interval, even across suspensions.
export function spreadCorrelation(points: readonly SpreadPoint[]) {
  if (points.length < 4) return null
  const returns = (key: 'priceA' | 'priceB') =>
    points.slice(1).map((point, i) => point[key] / points[i][key] - 1)
  const a = returns('priceA')
  const b = returns('priceB')
  const x = summarizeSpread(a)
  const y = summarizeSpread(b)
  if (!x.standardDeviation || !y.standardDeviation) return null
  const covariance = a.reduce((sum, n, i) => sum + (n - x.mean!) * (b[i] - y.mean!), 0) / (a.length - 1)
  const r = covariance / (x.standardDeviation * y.standardDeviation)
  return Number.isFinite(r) ? Math.max(-1, Math.min(1, r)) : null
}

export function calculateSpread(
  barsA: readonly DailyBar[],
  barsB: readonly DailyBar[],
  adjustment: SpreadAdjustment,
) {
  const historyA = validHistory(barsA, adjustment)
  const historyB = new Map(validHistory(barsB, adjustment).map((bar) => [bar.date, bar]))
  const pairs = historyA.flatMap((a) => {
    const b = historyB.get(a.date)
    return b ? [{ a, b }] : []
  })
  const last = pairs.at(-1)
  if (!last) return []
  // Normalize each adjusted series to the actual close on the last shared trading day.
  const scaleA = adjustment === 'forward' ? last.a.close / last.a.adjusted : 1
  const scaleB = adjustment === 'forward' ? last.b.close / last.b.adjusted : 1
  return pairs.flatMap(({ a, b }): SpreadPoint[] => {
    const priceA = adjustment === 'forward' && a !== last.a ? a.adjusted * scaleA : a.close
    const priceB = adjustment === 'forward' && b !== last.b ? b.adjusted * scaleB : b.close
    if (!positivePrice(priceA) || !positivePrice(priceB)) return []
    const ratio = priceA / priceB
    return Number.isFinite(ratio) ? [{ date: a.date, priceA, priceB, spread: priceA - priceB, ratio }] : []
  })
}

// Use the same ex-rights reference-price formula as the historical market dump import.
// Build the adjustment before intersecting trading days so suspended securities keep their own events.
export function adjustWithCorporateActions(bars: readonly DailyBar[], actions: readonly CorporateAction[]) {
  const history = validHistory(bars, 'none')
  const first = history[0]
  if (!first) return []
  const events = actions
    .filter((action) => action.code === first.code && action.day > first.date)
    .sort((a, b) => a.day.localeCompare(b.day))
  const adjusted = [{ ...first, adjusted: first.close }]
  let previous = first,
    factor = 1,
    cursor = 0
  for (const bar of history.slice(1)) {
    let reference = previous.close
    while (cursor < events.length && events[cursor].day <= bar.date) {
      const action = events[cursor++]
      reference =
        (reference - action.dividend + (action.allotmentCash ?? 0)) /
        (1 + (action.bonus ?? 0) + (action.allotment ?? 0))
      if (!positivePrice(reference)) return null
    }
    factor *= previous.close / reference
    const price = bar.close * factor
    if (!positivePrice(price)) return null
    adjusted.push({ ...bar, adjusted: price })
    previous = bar
  }
  return adjusted
}

export class PriceSpread {
  constructor(
    private repository: QuantRepository,
    private sources: QuantSources,
    private db: Store,
  ) {}

  private async stocks() {
    const stocks = new Map<string, ResearchStock>()
    for (const stock of await this.repository.meta()) {
      if (isAShare(stock.code))
        stocks.set(stock.code, { stockCode: stock.code, stockName: stock.name, market: stock.market })
    }
    for (const stock of this.db.read('basics')?.items ?? []) {
      if (isAShare(stock.tsCode))
        stocks.set(stock.tsCode, { stockCode: stock.tsCode, stockName: stock.name, market: stock.market })
    }
    return stocks
  }

  async search(keyword: string): Promise<ResearchStock[]> {
    const term = keyword.replace(/^(SH|SZ|BJ)(\d{6})$/, '$2.$1')
    const matches = [...(await this.stocks()).values()]
      .filter((stock) => stock.stockCode.includes(term) || stock.stockName.toUpperCase().includes(term))
      .sort(
        (a, b) =>
          Number(b.stockCode === term || b.stockName.toUpperCase() === term) -
          Number(a.stockCode === term || a.stockName.toUpperCase() === term),
      )
      .slice(0, 30)
    if (matches.length) return matches
    return cached('price-spread-search:' + term, () => suggestStocks(term), 300000)
  }

  private completedEnd(requestedEnd: string) {
    const now = date()
    const limit = stamp().slice(11, 16) < '15:00' ? date(Date.now() - 86400000) : now
    let end = requestedEnd < limit ? requestedEnd : limit
    const calendar = this.db.read('calendar')
    if (calendar && calendar.day >= end)
      return (
        calendar.trading
          ?.filter((day: string) => day <= end)
          .sort()
          .at(-1) ?? end
      )
    while ([0, 6].includes(new Date(end).getUTCDay())) end = date(Date.parse(end) - 86400000)
    return end
  }

  private async history(stock: StockMeta, start: string, end: string) {
    if (start > end) return { bars: [], source: 'missing' as const }
    const local = validHistory(await this.repository.daily(stock.code, start, end), 'none')
    const covered =
      local.length &&
      ((await this.repository.contiguousCoverage('daily', stock.code, start, end)) ||
        (await this.repository.contiguousCoverage('dump', 'all', start, end)) ||
        (local[0].date === start && local.at(-1)?.date === end))
    if (covered) return { bars: local, source: 'warehouse' as const }
    try {
      const signal = AbortSignal.timeout(90000)
      const primary = await this.sources.daily(stock, start, end, signal).catch(() => {
        signal.throwIfAborted()
        return []
      })
      const remote = validHistory(
        primary.length ? primary : await this.sources.publicDaily(stock, start, end, signal),
        'none',
      ).filter((bar) => bar.date >= start && bar.date <= end)
      if (remote.length && remote.length >= local.length) return { bars: remote, source: 'onDemand' as const }
    } catch {
      // Retain any available local history and disclose its incomplete coverage below.
    }
    return { bars: local, source: local.length ? ('partial' as const) : ('missing' as const) }
  }

  private async actionHistory(codes: string[], start: string, end: string) {
    if (start > end) return undefined
    const stored = await this.repository.verifiedCorporateActions(start, end, codes)
    if (stored) return stored
    if (!this.sources.configured) return undefined
    try {
      return (await Promise.all(codes.map((code) => this.sources.stockCorporateActions(code))))
        .flat()
        .filter((action) => action.day >= start && action.day <= end)
    } catch {
      // Both series must use the same verified corporate-action basis.
      return undefined
    }
  }

  async adjustedHistory(query: WyckoffQuery) {
    const effectiveEnd = this.completedEnd(query.end)
    const name = (await this.stocks()).get(query.code)?.stockName ?? query.code
    const stock = { code: query.code, name, market: query.code.slice(-2) }
    const [{ bars, source }, actions] = await Promise.all([
      this.history(stock, query.start, effectiveEnd),
      this.actionHistory([query.code], query.start, effectiveEnd),
    ])
    const canonical = actions && adjustWithCorporateActions(bars, actions)
    const history = canonical ?? validHistory(bars, 'forward')
    const last = history.at(-1)
    const scale = last ? last.close / last.adjusted : 1
    const points = history.flatMap((bar): WyckoffPoint[] => {
      const factor = bar.adjusted / bar.close * scale
      if (!positivePrice(factor) || !positivePrice(bar.open) || !positivePrice(bar.high) ||
          !positivePrice(bar.low) || !Number.isFinite(bar.volume) || bar.volume<0) return []
      return [{ date:bar.date,open:bar.open*factor,high:bar.high*factor,low:bar.low*factor,
        close:bar.close*factor,volume:bar.volume }]
    })
    const coverage: SpreadHistory = {
      code:query.code,name,source,sessions:points.length,
      firstDate:points[0]?.date ?? null,lastDate:points.at(-1)?.date ?? null,
      providers:[...new Set(bars.map((bar)=>bar.source).filter(Boolean))],
    }
    const adjustmentBasis = canonical ? 'corporateActions' as const : 'provider' as const
    return { query, coverage, adjustmentBasis, points }
  }

  async wyckoff(query: WyckoffQuery): Promise<WyckoffResult> {
    const history = await this.adjustedHistory(query)
    return { ...history, ...analyzeWyckoff(history.points) }
  }

  async compare(query: PriceSpreadQuery): Promise<PriceSpreadResult> {
    const effectiveEnd = this.completedEnd(query.end)
    const stocks = await this.stocks()
    const codes = [query.codeA, query.codeB] as const
    const [histories, actions] = await Promise.all([
      Promise.all(
        codes.map(async (code) => {
          const name = stocks.get(code)?.stockName ?? code
          const { bars, source } = await this.history(
            { code, name, market: code.slice(-2) },
            query.start,
            effectiveEnd,
          )
          const coverage: SpreadHistory = {
            code,
            name,
            source,
            providers: [...new Set(bars.map((bar) => bar.source).filter(Boolean))],
            sessions: bars.length,
            firstDate: bars[0]?.date ?? null,
            lastDate: bars.at(-1)?.date ?? null,
          }
          return { bars, coverage }
        }),
      ),
      query.adjustment === 'forward' ? this.actionHistory([...codes], query.start, effectiveEnd) : undefined,
    ])
    const [a, b] = histories
    const canonicalA = actions && adjustWithCorporateActions(a.bars, actions)
    const canonicalB = actions && adjustWithCorporateActions(b.bars, actions)
    const canonical = canonicalA != null && canonicalB != null
    const points = canonical
      ? calculateSpread(canonicalA, canonicalB, 'forward')
      : calculateSpread(a.bars, b.bars, query.adjustment)
    const adjustmentBasis = query.adjustment === 'none' ? 'raw' : canonical ? 'corporateActions' : 'provider'
    return {
      query,
      effectiveEnd,
      adjustmentBasis,
      history: [a.coverage, b.coverage],
      points,
      spread: summarizeSpread(points.map((point) => point.spread)),
      ratio: summarizeSpread(points.map((point) => point.ratio)),
    }
  }
}
