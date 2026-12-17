import type { EarningsAmounts, QuarterlyEarnings } from '../../shared/research.js'
import { offsetFinancialPeriod } from '../../shared/financialPeriods.js'

const difference = (current: number | null, previous?: number | null) =>
  current == null || previous == null ? null : current - previous

function periodGrowth(current: number | null, previous?: number | null) {
  const change = difference(current, previous)
  return change == null || !previous ? null : change / Math.abs(previous) * 100
}

function profitAtMargin(revenue: number | null, margin: number | null) {
  return revenue == null || margin == null ? null : revenue * margin / 100
}

function quarterAmounts(current: EarningsAmounts, previous?: EarningsAmounts): EarningsAmounts {
  const revenue = difference(current.revenue, previous?.revenue)
  const quarterMargin = (field: 'grossMargin' | 'netMargin') => {
    if (revenue == null || revenue <= 0 || !previous) return null
    const profit = difference(profitAtMargin(current.revenue, current[field]), profitAtMargin(previous.revenue, previous[field]))
    return profit == null ? null : profit / revenue * 100
  }
  return {
    revenue,
    parentProfit: difference(current.parentProfit, previous?.parentProfit),
    adjustedProfit: difference(current.adjustedProfit, previous?.adjustedProfit),
    grossMargin: quarterMargin('grossMargin'),
    netMargin: quarterMargin('netMargin'),
  }
}

export function singleQuarterEarnings(byPeriod: Map<string, EarningsAmounts>) {
  const quarters = new Map<string, EarningsAmounts>()
  for (const [period, cumulative] of byPeriod) {
    const amounts = period.endsWith('-03-31') ? cumulative : quarterAmounts(cumulative, byPeriod.get(offsetFinancialPeriod(period, -1)))
    quarters.set(period, amounts)
  }
  return new Map([...quarters].map(([period, amounts]): [string, QuarterlyEarnings] => {
    const lastYear = quarters.get(offsetFinancialPeriod(period, -4))
    const lastQuarter = quarters.get(offsetFinancialPeriod(period, -1))
    return [period, {
      ...amounts,
      revenueGrowth: periodGrowth(amounts.revenue, lastYear?.revenue),
      profitGrowth: periodGrowth(amounts.parentProfit, lastYear?.parentProfit),
      adjustedProfitGrowth: periodGrowth(amounts.adjustedProfit, lastYear?.adjustedProfit),
      revenueQuarterGrowth: periodGrowth(amounts.revenue, lastQuarter?.revenue),
      profitQuarterGrowth: periodGrowth(amounts.parentProfit, lastQuarter?.parentProfit),
      adjustedProfitQuarterGrowth: periodGrowth(amounts.adjustedProfit, lastQuarter?.adjustedProfit),
    }]
  }))
}
