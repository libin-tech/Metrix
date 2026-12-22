import { date, type Row } from '../core.js'
import { tailMarketIncludes, type DailyBar, type MinuteBar, type TailConfig, type TailMarketEvaluation, type TailMarketScope } from '../../shared/quant.js'
import type { QuantRepository } from './repository.js'
import type { QuantSources } from './sources.js'

const benchmarkCode = '000300.SH'
const precedingSessions = 6
const trendEnabled = (settings: TailConfig) =>
  settings.marketReturn5Min != null || settings.marketReturn5Max != null
export const sentimentEnabled = (settings: TailConfig) => settings.marketBreadthChangeMin != null
export const tailMarketFilterEnabled = (settings: TailConfig) => trendEnabled(settings) || sentimentEnabled(settings)

export function evaluateTailMarket(
  settings: TailConfig,
  fiveDayReturn: number | null,
  breadth: number | null,
  previousBreadth: number | null,
): TailMarketEvaluation {
  const breadthChange = breadth == null || previousBreadth == null ? null : breadth - previousBreadth
  const limits = [
    { value: fiveDayReturn, min: settings.marketReturn5Min, max: settings.marketReturn5Max },
    { value: breadthChange, min: settings.marketBreadthChangeMin, max: null },
  ].filter((limit) => limit.min != null || limit.max != null)
  const unavailable = limits.some(({ value }) => value == null || !Number.isFinite(value))
  const filtered = limits.some(({ value, min, max }) =>
    value != null && ((min != null && value < min) || (max != null && value > max)),
  )
  return {
    status: unavailable ? 'unavailable' : filtered ? 'filtered' : 'passed',
    fiveDayReturn, breadth, previousBreadth, breadthChange,
  }
}

export function tailBreadth(
  quotes: Iterable<{ code: string; price: number; prevClose: number; tradable: boolean }>,
  scope: TailMarketScope,
) {
  const eligible = [...quotes].filter((row) =>
    tailMarketIncludes(row.code, scope) && row.tradable && row.price > 0 && row.prevClose > 0,
  )
  return eligible.length ? eligible.filter((row) => row.price > row.prevClose).length / eligible.length * 100 : null
}

export function liveTailBreadth(quotes: Row[], scope: TailMarketScope) {
  return tailBreadth(quotes.map((quote) => ({
    code: String(quote.thscode),
    price: Number(quote.last_price),
    prevClose: Number(quote.prev_price),
    tradable: Number(quote.volume) > 0,
  })), scope)
}

export function historicalTailBreadth(
  daily: Iterable<DailyBar>, minutes: MinuteBar[], cutoff: string, scope: TailMarketScope,
) {
  const stocks = [...daily].filter((row) =>
    tailMarketIncludes(row.code, scope) && row.tradable && row.prevClose != null && row.prevClose > 0,
  )
  const latest = new Map(minutes.map((point) => [point.code, point]))
  if (!stocks.length || stocks.some((stock) => {
    const point = latest.get(stock.code)
    return !point || point.time < cutoff || !(point.price > 0)
  })) return null
  return tailBreadth(stocks.map((stock) => ({
    code: stock.code, price: latest.get(stock.code)!.price, prevClose: stock.prevClose!, tradable: true,
  })), scope)
}

export async function tailMarketEvaluations(
  repository: QuantRepository,
  sources: QuantSources,
  settings: TailConfig,
  days: string[],
  signal = AbortSignal.timeout(30000),
  currentBreadths = new Map<string, number | null>(),
) {
  const evaluations = new Map<string, TailMarketEvaluation>()
  if (!days.length || !tailMarketFilterEnabled(settings)) return evaluations
  const decisions = [...new Set(days)].sort()
  const start = date(Date.parse(decisions[0] + 'T00:00:00+08:00') - 45 * 86400000)
  const end = decisions.at(-1)!
  const trend = trendEnabled(settings)
  const sentiment = sentimentEnabled(settings)
  const [trading, breadthRows, savedBenchmark] = await Promise.all([
    repository.tailTradingDays(start, end),
    sentiment ? repository.tailMarketBreadths(start, end, settings.marketScope) : Promise.resolve([]),
    trend ? repository.benchmark(benchmarkCode, start, end) : Promise.resolve([]),
  ])
  let benchmarkRows = savedBenchmark
  const marketDays = () => [...new Set([
    ...trading.map((row) => row.date), ...decisions, ...benchmarkRows.map((row) => row.date),
  ])].sort()
  let timeline = marketDays()
  let closes = new Map(benchmarkRows.filter((row) => row.close > 0).map((row) => [row.date, row.close]))
  const required = decisions.flatMap((day) => {
    const index = timeline.indexOf(day)
    return timeline.slice(Math.max(0, index - precedingSessions), index)
  })
  const missing = [...new Set(required.filter((day) => !closes.has(day)))].sort()
  const insufficientHistory = timeline.indexOf(decisions[0]) < precedingSessions
  if (trend && (missing.length || insufficientHistory)) {
    const endBeforeDecision = timeline[timeline.indexOf(end) - 1] ?? date(Date.parse(end + 'T00:00:00+08:00') - 86400000)
    await sources.benchmark(
      benchmarkCode, insufficientHistory ? start : missing[0],
      insufficientHistory ? endBeforeDecision : missing.at(-1)!, signal,
    ).catch(() => signal.throwIfAborted())
    benchmarkRows = await repository.benchmark(benchmarkCode, start, end)
    timeline = marketDays()
    closes = new Map(benchmarkRows.filter((row) => row.close > 0).map((row) => [row.date, row.close]))
  }
  signal.throwIfAborted()
  const breadths = new Map(breadthRows.map((row) => [row.date, row.breadth]))
  const positions = new Map(timeline.map((day, index) => [day, index]))
  for (const day of decisions) {
    const index = positions.get(day)!
    const previous = timeline.slice(Math.max(0, index - precedingSessions), index).map((session) => closes.get(session))
    const fiveDayReturn = trend && previous.length === precedingSessions && previous.every((value) => value != null)
      ? (previous.at(-1)! / previous[0]! - 1) * 100
      : null
    const breadth = currentBreadths.has(day) ? currentBreadths.get(day) ?? null : breadths.get(day) ?? null
    evaluations.set(day, evaluateTailMarket(settings, fiveDayReturn, breadth, breadths.get(timeline[index - 1]) ?? null))
  }
  return evaluations
}
