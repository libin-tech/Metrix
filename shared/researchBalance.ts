import type { Values } from './financialDiagnosis.js'
import type { IndustryAnalysis } from './researchModels.js'
import { financialTypes } from './researchModels.js'

type Value = number | null | undefined
export const above = (a: Value, b: Value) => a != null && b != null && a > b
export const below = (a: Value, b: Value) => above(b, a)

function spendingBridge(v: Values, p: Values) {
  const revenue = v.revenue,
    previousRevenue = p.revenue
  if (revenue == null || previousRevenue == null || revenue <= 0 || previousRevenue <= 0) return []
  return (['researchFee', 'capitalExpenditure'] as const).flatMap((key) => {
    const current = v[key],
      previous = p[key]
    if (current == null || previous == null || current < 0 || previous < 0 || current + previous === 0)
      return []
    const rate = (100 * current) / revenue,
      priorRate = (100 * previous) / previousRevenue
    const amountEffect = (100 * (current - previous)) / previousRevenue
    return [
      { key, current, previous, rate, priorRate, amountEffect, revenueEffect: rate - priorRate - amountEffect },
    ]
  })
}

export const workingCapital = ['receivables', 'inventory', 'prepayments']
export function outpacesRevenue(v: Values, p: Values, key: string) {
  const current = v[key],
    prior = p[key]
  if (
    current == null ||
    prior == null ||
    prior < 0 ||
    !v.revenue ||
    !p.revenue ||
    Math.min(v.revenue, p.revenue) <= 0
  )
    return
  return current > prior && current * p.revenue > prior * v.revenue
}

// Evaluate the persistence and transmission of a warning separately from its existence.
export function researchBalance(
  v: Values,
  p: Values,
  q: Values,
  industry: IndustryAnalysis,
  rolling: Values = {},
  priorRolling: Values = {},
) {
  const { current: s, prior: t, type } = industry
  const industrial = !financialTypes.includes(type)
  const growth = above(v.revenue, p.revenue) && above(v.profit, p.profit) && above(v.profit, 0)
  const core = above(v.adjustedProfit, p.adjustedProfit) && above(v.adjustedProfit, 0)
  const returns = above(v.roe, p.roe) && above(v.roe, 0)
  const cash =
    industrial &&
    above(v.cashFlow, p.cashFlow) &&
    above(v.cashFlow, 0) &&
    above(v.freeCash, 0) &&
    above(v.cashRatio, 0.8)
  const quarterBreak = below(q.profitGrowth, -10) && below(q.adjustedGrowth, -10)
  const conversionBreak =
    industrial &&
    below(v.cashFlow, p.cashFlow) &&
    (below(v.cashRatio, 0.8) || below(v.freeCash, 0) || (below(q.cashFlow, 0) && below(q.freeCash, 0)))
  const creditBreak =
    type === 'bank' &&
    below(s.provisionCoverage, t.provisionCoverage) &&
    (above(s.badLoans, t.badLoans) || below(s.netInterestMargin, t.netInterestMargin))
  const capitalBreak =
    type === 'broker' &&
    below(s.riskCoverage, t.riskCoverage) &&
    below(s.liquidityCoverage, t.liquidityCoverage)
  const underwritingBreak =
    type === 'insurance' &&
    below(s.newBusinessValue, t.newBusinessValue) &&
    below(s.newBusinessMargin, t.newBusinessMargin)
  const barriers = Object.entries({
    returnBreak:
      industrial &&
      growth &&
      below(v.roe, p.roe) &&
      below(v.grossMargin, p.grossMargin) &&
      below(rolling.roe, priorRolling.roe) &&
      below(rolling.grossMargin, priorRolling.grossMargin),
    workingCapitalBreak:
      industrial &&
      growth &&
      below(v.cashFlow, p.cashFlow) &&
      workingCapital.some((k) => outpacesRevenue(v, p, k)),
    rollingBreak:
      industrial &&
      below(rolling.freeCash, 0) &&
      below(rolling.freeCash, priorRolling.freeCash) &&
      below(v.coverage, 1),
    quarterBreak,
    conversionBreak,
    creditBreak,
    capitalBreak,
    underwritingBreak,
    coreBreak: above(v.profit, p.profit) && below(v.adjustedProfit, p.adjustedProfit),
    interestBreak: industrial && below(v.interestCover, 1),
    cashBreak: industrial && (below(v.cashFlow, 0) || below(v.cashRatio, 0.5)),
  })
    .filter(([, active]) => active)
    .map(([key]) => key)
  const spending = industrial ? spendingBridge(v, p) : []
  return { growth, core, returns, cash, barriers, spending }
}
