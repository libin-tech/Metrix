import assert from 'node:assert/strict'
import { test } from 'node:test'
import { financialFlow, growth, percentiles } from './researchCharts'

test('valuation percentiles interpolate including negative values without mutating history', () => {
  const values = [10, -10, 0]
  assert.deepEqual(percentiles(values).map(({ value }) => Number(value.toFixed(8))), [-4, 0, 4])
  assert.deepEqual(values, [10, -10, 0])
  assert.deepEqual(percentiles([]), [])
})

test('financial flow presents reported profit, balancing adjustments and missing data faithfully', () => {
  const report = { name: '', disclosed: '', periodEnd: '2025-12-31', values: {
    营业收入: 100e8, 营业成本: 50e8, 营业利润: 35e8, 利润总额: 40e8, 净利润: 30e8, 归母净利润: 31e8,
  } }
  const links = financialFlow(report, false)
  assert.equal(links.find((link) => link.target === 'operatingCost')?.value, 50)
  assert.equal(links.find((link) => link.source === 'nonOperatingAdjustmentsIn')?.value, 5)
  assert.equal(links.find((link) => link.source === 'minorityInterestIn')?.value, 1)
  assert.ok(links.every((link) => link.value > 0))
  assert.deepEqual(financialFlow({ ...report, values: { ...report.values, 净利润: -50 } }, false), [])
  assert.equal(growth(16, 8), 100)
  assert.equal(growth(16, -8), null)
})
