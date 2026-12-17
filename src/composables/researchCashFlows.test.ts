import assert from 'node:assert/strict'
import test from 'node:test'
import type { ResearchSeriesPoint } from '../../shared/research.ts'
import { cashBreakdown } from './researchBreakdowns.ts'
import { singleQuarterStatements } from './researchCharts.ts'

test('cash-flow shares and free cash flow use quarterly amounts before applying their formulas', () => {
  const periods: ResearchSeriesPoint[] = [
    { date: '2026-03-31', values: { operatingCashIn: 100, investingCashIn: 20, financingCashIn: 30, operatingCashNet: 40, capitalExpenditure: 10, cashPurchases: 30, cashSales: 80 } },
    { date: '2026-06-30', values: { operatingCashIn: 200, investingCashIn: 50, financingCashIn: 100, operatingCashNet: 90, capitalExpenditure: 30, cashPurchases: 60, cashSales: 180 } },
    { date: '2026-12-31', values: { operatingCashIn: 480, investingCashIn: 100, financingCashIn: 170, operatingCashNet: 230, capitalExpenditure: 60, cashPurchases: 150, cashSales: 410 } },
  ]
  const quarters = singleQuarterStatements(periods)
  const shares = cashBreakdown(quarters, 'cashIn').series.map(({ values }) => values[1])
  assert.deepEqual(shares, [50, 15, 35])
  assert.deepEqual(cashBreakdown(quarters, 'freeCash').series[0].values, [30, 30, null])
  assert.deepEqual(cashBreakdown(quarters, 'cashPurchaseSales').series[0].values, [37.5, 30, null])
  assert.equal(cashBreakdown(periods, 'freeCash').series[0].values[1], 60)
})
