import {
  tailPerformanceHorizons,
  tailPerformanceMonths,
  type DailyBar,
  type TailExitRules,
  type TailResult,
} from '../../shared/quant.js'
import type { Row } from '../core.js'
import type { QuantRepository } from './repository.js'
import { riskStatusWithName } from './statusHistory.js'
import { canTrade } from './tradeExecution.js'

type ExitBar = Pick<DailyBar, 'code' | 'date' | 'open' | 'close' | 'adjusted' | 'prevClose' | 'tradable' | 'isSt'>
const usableClose = (bar: ExitBar | undefined): bar is ExitBar =>
  !!bar?.tradable && bar.close > 0 && bar.adjusted > 0 && Number.isFinite(bar.adjusted)
const exitRulesEnabled = (rules?: TailExitRules) =>
  (rules?.exitStopLoss ?? 0) > 0 || (rules?.exitTakeProfit ?? 0) > 0

export function tailRiskAdjustedReturns(
  entry: ExitBar,
  path: (ExitBar | undefined)[],
  closingReturns: (number | null)[],
  rules: TailExitRules,
  unrestricted: ReadonlySet<string> = new Set(),
) {
  if (!exitRulesEnabled(rules)) return closingReturns
  const stopLoss = rules.exitStopLoss ?? 0
  const takeProfit = rules.exitTakeProfit ?? 0
  return closingReturns.map((closingReturn, index) => {
    if (closingReturn == null) return null
    const horizon = tailPerformanceHorizons[index]
    let pending = false
    for (let offset = 0; offset < horizon; offset++) {
      const bar = path[offset]
      if (!bar || (bar.tradable && !usableClose(bar)))
        return offset === horizon - 1 && !pending ? closingReturn : null
      if (!bar.tradable) continue
      if (pending && !(bar.open > 0 && Number.isFinite(bar.open))) return null
      // A close-confirmed signal can only submit a sell for a subsequent session's open.
      if (pending && canTrade(bar, bar.open, 'sell', unrestricted.has(bar.code + '|' + bar.date)))
        return (bar.open * (bar.adjusted / bar.close) / entry.adjusted - 1) * 100
      const change = (bar.adjusted / entry.adjusted - 1) * 100
      pending ||= (stopLoss > 0 && change <= -stopLoss) || (takeProfit > 0 && change >= takeProfit)
    }
    return closingReturn
  })
}

interface ClosingQuote {
  thscode: string
  last_price: number
  prev_price: number
  volume: number
}

export function closingSnapshotQuotes(snapshot: Row | undefined, day: string) {
  return snapshot?.date === day && snapshot.time >= '15:00' && Array.isArray(snapshot.rows)
    ? new Map<string, ClosingQuote>(snapshot.rows.map((quote: ClosingQuote) => [quote.thscode, quote]))
    : new Map<string, ClosingQuote>()
}

export function adjustedClosingQuote(
  quote: ClosingQuote | undefined,
  prior: Pick<DailyBar, 'adjusted'> | undefined,
) {
  if (
    !quote || !prior || !Number.isFinite(prior.adjusted) || prior.adjusted <= 0 ||
    !Number.isFinite(quote.last_price) || quote.last_price <= 0 ||
    !Number.isFinite(quote.prev_price) || quote.prev_price <= 0 ||
    !Number.isFinite(quote.volume) || quote.volume <= 0
  ) return null
  return prior.adjusted * quote.last_price / quote.prev_price
}

export function monthsBefore(day: string, months: number) {
  const value = new Date(day)
  const originalDay = value.getUTCDate()
  value.setUTCDate(1)
  value.setUTCMonth(value.getUTCMonth() - months)
  const lastDay = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate()
  value.setUTCDate(Math.min(originalDay, lastDay))
  return value.toISOString().slice(0, 10)
}

export async function tailPerformance(
  repository: QuantRepository,
  results: TailResult[],
  end: string,
  calendar: string[] = [],
  closingQuotes: ReadonlyMap<string, ClosingQuote> = new Map(),
  exitRules?: TailExitRules,
) {
  const start = monthsBefore(end, 12)
  const codes = [...new Set(results.flatMap((result) => result.rows.map((row) => row.code)))]
  const [sessions, closes, statuses, noLimitSessions] = codes.length
    ? await Promise.all([
        repository.tailTradingDays(start, end),
        repository.dailyCloses(codes, start, end),
        repository.riskStatuses(results.map((result) => result.date), codes),
        exitRulesEnabled(exitRules) ? repository.initialNoLimitSessions(start, end) : Promise.resolve([]),
      ])
    : [[], [], [], []] as const
  const dates = [...new Set([
    ...sessions.map((row) => row.date),
    ...calendar.filter((day) => day >= start && day <= end),
    ...(closingQuotes.size ? [end] : []),
  ])].sort()
  const indices = new Map(dates.map((day, index) => [day, index]))
  const prices = new Map(closes.map((row) => [row.date + '|' + row.code, row]))
  const risks = new Map(statuses.map((row) => [row.date + '|' + row.code, row]))
  const unrestricted = new Set(noLimitSessions.map((row) => row.code + '|' + row.date))
  const samples = results.flatMap((result) => {
    const index = indices.get(result.date)
    if (index == null) return []
    const seen = new Set<string>()
    return result.rows.flatMap((row, rank) => {
      const key = result.date + '|' + row.code
      const entry = prices.get(key)
      const risk = risks.get(key)
      if (seen.has(row.code) || !usableClose(entry) ||
          riskStatusWithName(risk ? risk.isSt : row.values.isSt, risk?.name ?? row.name) !== false)
        return []
      seen.add(row.code)
      const closingReturns = tailPerformanceHorizons.map((horizon) => {
          const nextDay = dates[index + horizon]
          const next = nextDay ? prices.get(nextDay + '|' + row.code) : undefined
          if (usableClose(next)) return (next.adjusted / entry.adjusted - 1) * 100
          if (next || nextDay !== end) return null
          const prior = prices.get(dates[index + horizon - 1] + '|' + row.code)
          const adjusted = adjustedClosingQuote(closingQuotes.get(row.code), prior)
          return adjusted == null ? null : (adjusted / entry.adjusted - 1) * 100
        })
      const path = dates.slice(index + 1, index + 1 + tailPerformanceHorizons.at(-1)!)
        .map((day) => prices.get(day + '|' + row.code))
      return [{
        date: result.date,
        first: rank === 0,
        returns: exitRules ? tailRiskAdjustedReturns(entry, path, closingReturns, exitRules, unrestricted) : closingReturns,
      }]
    })
  })
  const summarize = (rows: typeof samples) => tailPerformanceMonths.map((months) => {
    const start = monthsBefore(end, months)
    const period = rows.filter((sample) => sample.date >= start)
    return {
      months,
      start,
      metrics: tailPerformanceHorizons.map((days, index) => {
        const returns = period.map((sample) => sample.returns[index]).filter((value) => value != null)
        return {
          days,
          samples: returns.length,
          winRate: returns.length ? returns.filter((value) => value > 0).length / returns.length * 100 : null,
          averageReturn: returns.length ? returns.reduce((sum, value) => sum + value, 0) / returns.length : null,
        }
      }),
    }
  })
  return {
    periods: summarize(samples),
    topOnePeriods: summarize(samples.filter((sample) => sample.first)),
  }
}
