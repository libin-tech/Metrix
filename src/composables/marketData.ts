export const MARKET_TURNOVER_THRESHOLD = 2_000_000_000_000

type DailyTurnover = {date: string, amount: number}
type Turnover = {history?: DailyTurnover[], data?: {history: DailyTurnover[]}} | null
type Insights = {dragonTiger?: unknown[], fundFlow?: unknown[], popularityRank?: unknown[], industrySectors?: unknown[], limitPools?: Record<string,unknown[]>}
const exchangeByCode: [RegExp,string][] = [[/^6/, 'SH'], [/^[03]/, 'SZ'], [/^(?:[48]|92)/, 'BJ']]

export function normalizeAStockCode(value: unknown) {
  const code = String(value ?? '').trim().toUpperCase()
  if (/^\d{6}\.(SH|SZ|BJ)$/.test(code)) return code
  const prefixed = /^(SH|SZ|BJ)\.?([0-9]{6})$/.exec(code)
  if (prefixed) return `${prefixed[2]}.${prefixed[1]}`
  if (!/^\d{6}$/.test(code)) return null

  const exchange = exchangeByCode.find(([pattern]) => pattern.test(code))?.[1]
  return exchange ? `${code}.${exchange}` : null
}

export function groupLimitUpStreaks<T extends {code:string,detail:string}>(items: T[]) {
  const tiers = new Map<number,T[]>()
  const codes = new Set()
  for (const item of items) {
    const streak = Number(item.detail)
    if (!Number.isInteger(streak) || streak < 1 || !item.code || codes.has(item.code)) continue
    codes.add(item.code)
    const stocks = tiers.get(streak) ?? []
    stocks.push(item)
    tiers.set(streak, stocks)
  }
  return [...tiers.entries()].sort(([left], [right]) => right - left)
}

export const unwrapMarketTurnover = (turnover: Turnover) => {
  if (!turnover || typeof turnover !== 'object') return null
  return Array.isArray(turnover.history) ? turnover : turnover.data
}

export const getLatestTurnoverItem = (turnover: Turnover) => {
  const history = unwrapMarketTurnover(turnover)?.history
  return Array.isArray(history) && history.length ? history[history.length - 1] : null
}

export const getUpdatedMarketTurnover = (current:Turnover, incoming:Turnover) => {
  const latestIncoming = getLatestTurnoverItem(incoming)
  const latestCurrent = getLatestTurnoverItem(current)
  if (!latestIncoming?.date || latestCurrent?.date && latestIncoming.date < latestCurrent.date) return current
  return unwrapMarketTurnover(incoming)
}

export const hasMarketInsightsData = (insights: Insights | null) => {
  if (!insights || typeof insights !== 'object') return false

  const sections = [
    insights.dragonTiger,
    insights.fundFlow,
    insights.popularityRank,
    insights.industrySectors,
    insights.limitPools?.limitUp,
    insights.limitPools?.limitDown,
    insights.limitPools?.strong,
    insights.limitPools?.broken
  ]
  return sections.some(section => Array.isArray(section) && section.length > 0)
}

export const calculateMarketTurnoverAverage = (history: {amount: number | null}[], period = 60) => {
  if (!Array.isArray(history) || period <= 0) return null

  const amounts = history
    .slice(-period)
    .map(item => Number(item?.amount))
    .filter(amount => Number.isFinite(amount) && amount > 0)
  if (!amounts.length) return null

  return amounts.reduce((total, amount) => total + amount, 0) / amounts.length
}
