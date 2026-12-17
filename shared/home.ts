export type ClosingSession = { day: string; resumeAt: number }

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
