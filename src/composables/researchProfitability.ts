import type { ResearchSeriesPoint } from '../../shared/research'
import { difference, ratio } from './researchCharts'

export const profitabilityGroups = {
  reportingMargins: ['grossMargin', 'netMargin', 'operatingMargin'],
  coreProfitMargin: ['coreProfitMargin'],
  adjustedProfitMargin: ['adjustedProfitMargin'],
  parentProfitMargin: ['parentProfitMargin'],
} as const

const coreExpenseKeys = ['operatingCost', 'taxesAndSurcharges', 'salesFee', 'managementFee', 'interestExpense', 'researchFee'] as const

export function operatingMargins(point: ResearchSeriesPoint) {
  const value = (key: string) => point.values[key] ?? null
  const revenue = value('revenue')
  const coreExpenses = coreExpenseKeys.map((key) => ({ key, amount: value(key) }))
  const core = coreExpenses.reduce((profit, { amount }) => difference(profit, amount), revenue)
  const detail = (profitLabel: string, profit: number | null) => ({ profitLabel, profit, margin: ratio(profit, revenue) })
  return {
    date: point.date,
    revenue,
    coreExpenses,
    metrics: {
      grossMargin: detail('grossProfit', difference(revenue, value('operatingCost'))),
      netMargin: detail('netProfit', value('netProfit')),
      parentProfitMargin: detail('profit', value('profit')),
      operatingMargin: detail('operatingProfit', value('operatingProfit')),
      coreProfitMargin: detail('coreProfit', core),
      adjustedProfitMargin: detail('adjustedProfit', value('adjustedProfit')),
    },
  }
}
