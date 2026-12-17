import type { ResearchSeriesPoint } from '../../shared/research'
import { offsetFinancialPeriod } from '../../shared/financialPeriods'
import { growth, operatingFees, ratio } from './researchCharts'

export const expenseViews = ['expenseShares', 'expenseGrowthComparison', 'expenseComposition',
  'researchFee', 'salesFee', 'managementFee', 'financeFee', 'interestExpense'] as const
export type ExpenseView = typeof expenseViews[number]

const expenseFields = [...operatingFees, 'financeFee'] as const
const debtFields = ['shortBorrowing', 'longBorrowing', 'bondsPayable', 'shortBondsPayable', 'leaseLiabilities', 'currentNoncurrentDebt'] as const
type Datum = { key: string; value: number | null; unit: 'money' | 'pct'; color: string; style?: 'bar' | 'line' }
const colors = ['#5d9ed2', '#c28a44', '#4d9f86', '#a97fb8', '#db7968', '#64789d']
const money = (key: string, value: number | null, index = 0): Datum => ({ key, value, unit: 'money', color: colors[index] })
const pct = (key: string, value: number | null, index = 0): Datum => ({ key, value, unit: 'pct', color: colors[index], style: 'line' })
const valueAt = (point: ResearchSeriesPoint | undefined, key: string) => point?.values[key] ?? null

function operatingExpense(point?: ResearchSeriesPoint) {
  const values = operatingFees.map((key) => valueAt(point, key))
  return values.every((value) => value != null) ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null
}

export function expenseAnalysis(points: ResearchSeriesPoint[], selected: ResearchSeriesPoint[], view: ExpenseView) {
  const byDate = new Map(points.map((point) => [point.date, point]))
  return selected.map((point) => {
    const amount = (key: string) => valueAt(point, key)
    const revenue = amount('revenue')
    const revenueDatum = money('revenue', revenue, 5)
    const expenses = expenseFields.map((key, index) => money(key, amount(key), index))
    const shares = (key: string, index = 0) => pct(key + 'Share', ratio(amount(key), revenue), index)
    const details = (series: Datum[], inputs: Datum[], comparisonDate?: string) => ({ date: point.date, series, inputs, comparisonDate })
    switch (view) {
    case 'expenseShares':
      return details(expenseFields.map((key, index) => ({ ...shares(key, index), style: 'bar' })), [revenueDatum, ...expenses])
    case 'expenseGrowthComparison': {
      const priorDate = offsetFinancialPeriod(point.date, -4)
      const prior = byDate.get(priorDate)
      const priorRevenue = valueAt(prior, 'revenue')
      const operating = operatingExpense(point)
      const priorOperating = operatingExpense(prior)
      return details([
        pct('operatingExpenseGrowth', growth(operating, priorOperating), 1),
        pct('revenueGrowth', growth(revenue, priorRevenue), 0),
      ], [revenueDatum, money('priorRevenue', priorRevenue), money('operatingExpenseTotal', operating),
        money('priorOperatingExpenseTotal', priorOperating)], prior?.date)
    }
    case 'expenseComposition':
      return details([{ ...revenueDatum, style: 'line' }, money('operatingCost', amount('operatingCost'), 3),
        ...expenses.map(({ key, value }, index) => money(key, value, [0, 1, 2, 4][index]))], [])
    case 'interestExpense': {
      const interest = amount('interestExpense')
      const debt = debtFields.map((key) => money(key, amount(key)))
      const total = debt.some(({ value }) => value != null) ? debt.reduce((sum, { value }) => sum + (value ?? 0), 0) : null
      return details([
        money('interestExpense', interest, 0),
        pct('interestExpenseShare', ratio(interest, revenue), 1),
        pct('expenseInterestRate', ratio(interest, total), 2),
      ], [revenueDatum, money('estimatedInterestBearingDebt', total), ...debt])
    }
    default:
      return details([money(view, amount(view)), shares(view, 1)], [revenueDatum])
    }
  })
}
