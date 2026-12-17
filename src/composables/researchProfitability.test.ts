import assert from 'node:assert/strict'
import test from 'node:test'
import type { ResearchSeriesPoint } from '../../shared/research.ts'
import { operatingMargins } from './researchProfitability.ts'
import { singleQuarterStatements } from './researchCharts.ts'

test('all six margins use revenue and core profit deducts each specified operating cost', () => {
  const values = {
    revenue: 200, operatingCost: 80, taxesAndSurcharges: 4, salesFee: 10, managementFee: 11,
    interestExpense: 2, researchFee: 8, netProfit: 40, profit: 36, operatingProfit: 60, adjustedProfit: -12,
  }
  const result = operatingMargins({ date: '2026-09-30', values })
  const margins = Object.fromEntries(Object.entries(result.metrics).map(([key, { margin }]) => [key, margin]))
  assert.deepEqual(margins, {
    grossMargin: 60, netMargin: 20, parentProfitMargin: 18, operatingMargin: 30, coreProfitMargin: 42.5, adjustedProfitMargin: -6,
  })
  assert.equal(result.date, '2026-09-30')
  assert.equal(result.revenue, 200)
  assert.deepEqual(result.metrics.grossMargin, { profitLabel: 'grossProfit', profit: 120, margin: 60 })
  assert.deepEqual(result.metrics.coreProfitMargin, { profitLabel: 'coreProfit', profit: 85, margin: 42.5 })
  assert.deepEqual(result.coreExpenses, [
    { key: 'operatingCost', amount: 80 }, { key: 'taxesAndSurcharges', amount: 4 }, { key: 'salesFee', amount: 10 },
    { key: 'managementFee', amount: 11 }, { key: 'interestExpense', amount: 2 }, { key: 'researchFee', amount: 8 },
  ])
  const missingInterest = operatingMargins({ date: '2026-09-30', values: { ...values, interestExpense: null } })
  assert.equal(missingInterest.metrics.coreProfitMargin.profit, null)
  assert.equal(missingInterest.metrics.coreProfitMargin.margin, null)
  assert.equal(missingInterest.metrics.operatingMargin.margin, 30)
  const zeroRevenue = operatingMargins({ date: '2026-09-30', values: { ...values, revenue: 0 } })
  assert.ok(Object.values(zeroRevenue.metrics).every(({ margin }) => margin == null))
})

test('single-quarter margins use adjacent cumulative amounts before calculating ratios', () => {
  const reports: ResearchSeriesPoint[] = [
    { date: '2026-03-31', values: { revenue: 100, operatingCost: 80, taxesAndSurcharges: 1, salesFee: 2, managementFee: 3, interestExpense: 1, researchFee: 4 } },
    { date: '2026-06-30', values: { revenue: 300, operatingCost: 200, taxesAndSurcharges: 4, salesFee: 5, managementFee: 7, interestExpense: 2, researchFee: 8 } },
    { date: '2026-09-30', values: { revenue: 450, operatingCost: 350, taxesAndSurcharges: 6, salesFee: 8, managementFee: 12, interestExpense: 3, researchFee: 14 } },
    { date: '2026-12-31', values: { revenue: 700, operatingCost: 500 } },
    { date: '2027-03-31', values: { revenue: 150, operatingCost: 60 } },
  ]
  const quarters = singleQuarterStatements(reports)
  assert.deepEqual(quarters[0], reports[0])
  assert.deepEqual(quarters[4], reports[4])
  const second = operatingMargins(quarters[1])
  assert.equal(second.revenue, 200)
  assert.equal(second.metrics.grossMargin.margin, 40)
  assert.equal(second.metrics.coreProfitMargin.profit, 65)
  assert.equal(second.metrics.coreProfitMargin.margin, 32.5)
  assert.equal(operatingMargins(quarters[2]).metrics.coreProfitMargin.profit, -17)
  assert.deepEqual(quarters[3].values, { revenue: 250, operatingCost: 150 })
  assert.equal(operatingMargins(quarters[3]).metrics.coreProfitMargin.margin, null)
  assert.equal(reports[1].values.revenue, 300)

  const [missingPrior] = singleQuarterStatements([reports[2]])
  assert.equal(missingPrior.values.revenue, null)
  assert.equal(operatingMargins(missingPrior).metrics.grossMargin.margin, null)
})
