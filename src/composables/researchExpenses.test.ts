import assert from 'node:assert/strict'
import test from 'node:test'
import type { ResearchSeriesPoint } from '../../shared/research.ts'
import { expenseAnalysis } from './researchExpenses.ts'

test('expense growth uses the same prior-year period and excludes finance expenses', () => {
  const points: ResearchSeriesPoint[] = [
    { date: '2025-09-30', values: { revenue: 100, salesFee: 10, managementFee: 10, researchFee: 5, financeFee: -80 } },
    { date: '2026-06-30', values: { revenue: 60, salesFee: 6, managementFee: 6, researchFee: null } },
    { date: '2026-09-30', values: { revenue: 120, salesFee: 12, managementFee: 12, researchFee: 6, financeFee: 80,
      interestExpense: 3, shortBorrowing: 20, longBorrowing: 40 } },
  ]
  const selected = points.slice(1)
  const [incomplete, current] = expenseAnalysis(points, selected, 'expenseGrowthComparison')
  assert.equal(incomplete.series[0].value, null)
  assert.equal(current.comparisonDate, '2025-09-30')
  assert.deepEqual(current.series.map(({ value }) => value), [20, 20])
  const [interest] = expenseAnalysis(points, selected.slice(-1), 'interestExpense')
  assert.deepEqual(interest.series.map(({ value }) => value), [3, 2.5, 5])
})
