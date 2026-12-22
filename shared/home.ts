export type ClosingSession = { day: string; resumeAt: number; calendarPending?: boolean }
export const homeIndexHistoryRefreshMs = 10 * 60 * 1000
export type DashboardSection = 'overview' | 'insights'
type HomeData = Record<string, any>
type DailyTurnover = {date: string; amount: number}
type Turnover = {history?: DailyTurnover[]; data?: {history: DailyTurnover[]}} | null

const insightFields = ['dragonTiger', 'fundFlow', 'popularityRank', 'industrySectors']
const poolFields = ['limitUp', 'limitDown', 'strong', 'broken']

// Empty arrays are valid results. Missing or failed feeds retain the previous module's data.
function mergeLists(fields: string[], previous: HomeData, incoming: HomeData, preview: boolean) {
  return Object.fromEntries(fields.flatMap((field) => {
    const value = incoming[field]
    const old = previous[field]
    const usable = Array.isArray(value) && (!preview || !Array.isArray(old))
    const selected = usable ? value : old
    return Array.isArray(selected) ? [[field, selected]] : []
  }))
}

function mergeOverview(previous: HomeData, incoming: HomeData, preview: boolean) {
  const result = { ...previous }
  const activity = incoming.marketActivity
  if (activity && Object.keys(activity).length && (!preview || !previous.marketActivity) &&
      (!previous.marketActivity?.asOf || activity.asOf >= previous.marketActivity.asOf)) {
    const fields = Object.fromEntries(Object.entries(activity).filter(([, value]) => value != null))
    const cachedCounts = ['limitUp', 'limitDown'].some((field) =>
      activity[field] == null && previous.marketActivity?.[field] != null,
    )
    result.marketActivity = { ...previous.marketActivity, ...fields, stale: activity.stale || cachedCounts }
  }

  const index = { ...previous.marketIndex }
  for (const [symbol, quote] of Object.entries<HomeData>(incoming.marketIndex ?? {})) {
    if (quote && (!preview || !index[symbol]) &&
        (!index[symbol]?.asOf || quote.asOf >= index[symbol].asOf)) index[symbol] = quote
  }
  if (Object.keys(index).length) result.marketIndex = index

  const turnover = previous.marketTurnover ?? null
  if (!preview || !getLatestTurnoverItem(turnover)) {
    const latest = getUpdatedMarketTurnover(turnover, incoming.marketTurnover)
    if (latest) result.marketTurnover = latest
  }
  return result
}

function mergeInsights(previous: HomeData, incoming: HomeData, preview: boolean) {
  const available = { ...incoming }
  const pools = { ...incoming.limitPools }
  for (const field of incoming.unavailable ?? []) {
    delete available[field]
    delete pools[field]
  }
  if (previous.asOf && incoming.asOf && incoming.asOf < previous.asOf)
    delete available.industrySectors
  const lists = mergeLists(insightFields, previous, available, preview)
  const limitPools = mergeLists(poolFields, previous.limitPools ?? {}, pools, preview)
  const result: HomeData = { ...lists }
  if (Object.keys(limitPools).length) result.limitPools = limitPools
  if (lists.industrySectors === available.industrySectors && Array.isArray(available.industrySectors)) {
    result.asOf = incoming.asOf
    result.stale = incoming.stale
  } else if (lists.industrySectors) {
    result.asOf = previous.asOf
    result.stale = previous.stale
  }
  return result
}

const mergeSections = { overview: mergeOverview, insights: mergeInsights }
export function mergeHomeSection(section: DashboardSection, previous: HomeData, incoming: HomeData, preview = false) {
  return mergeSections[section](previous, incoming, preview)
}

export function unwrapMarketTurnover(turnover: Turnover) {
  if (!turnover || typeof turnover !== 'object') return null
  return Array.isArray(turnover.history) ? turnover : turnover.data
}

export function getLatestTurnoverItem(turnover: Turnover) {
  const history = unwrapMarketTurnover(turnover)?.history
  return Array.isArray(history) && history.length ? history[history.length - 1] : null
}

export function getUpdatedMarketTurnover(current: Turnover, incoming: Turnover) {
  const latestIncoming = getLatestTurnoverItem(incoming)
  const latestCurrent = getLatestTurnoverItem(current)
  if (!latestIncoming?.date || latestCurrent?.date && latestIncoming.date < latestCurrent.date) return current
  return unwrapMarketTurnover(incoming)
}

export function hasClosingHistory(
  day: string,
  data: Record<string, { date: string }[]>,
  symbols = Object.keys(data),
) {
  return !!day && symbols.length > 0 && symbols.every((symbol) => data[symbol]?.at(-1)?.date === day)
}

type Insights = {
  dragonTiger?: unknown[]
  fundFlow?: unknown[]
  popularityRank?: unknown[]
  industrySectors?: unknown[]
  limitPools?: Record<string, unknown[]>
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
    insights.limitPools?.broken,
  ]
  return sections.some((section) => Array.isArray(section) && section.length > 0)
}
