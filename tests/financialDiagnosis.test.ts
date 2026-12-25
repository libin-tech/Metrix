import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  diagnose,
  financialSeries,
  mergeStatements,
  type Statement,
  type Values,
} from '../shared/financialDiagnosis.js'
import { comparisons, valuationBands } from '../shared/researchBrief.js'
import { parseBrief } from '../server/ai/researchBrief.js'

const row = (date: string, values: Values): Statement => ({
  date,
  disclosed: '',
  values,
  conflicts: {},
  notices: {},
  secondary: [],
})
test('financial diagnosis aligns reported quarters by date and never differences closing balances', () => {
  const rows = [
    row('2025-06-30', { revenue: 140, assets: 400, profit: 15, netProfit: 18, cashFlow: 12, capitalExpenditure: 8 }),
    row('2025-03-31', { revenue: 60, assets: 300, profit: 7, netProfit: 8, cashFlow: 5, capitalExpenditure: 2 }),
    row('2024-12-31', { revenue: 230, assets: 250, profit: 23 }),
    row('2024-06-30', { revenue: 100, assets: 200, profit: 10 }),
  ]
  const [q, first, annual] = financialSeries(rows, 'quarter')
  assert.equal(q.values.revenue, 80)
  assert.equal(q.values.assets, 400)
  assert.equal(q.values.netMargin, 12.5)
  assert.equal(q.values.freeCash, 1)
  assert.equal(q.values.turnover, 80 / 350)
  assert.equal(q.values.revenueGrowth, null)
  assert.equal(first.values.revenue, 60)
  assert.equal(annual.values.revenue, null)
  const [ttm, , year] = financialSeries(rows, 'ttm')
  assert.equal(ttm.values.revenue, 270)
  assert.equal(ttm.values.profit, 28)
  assert.equal(ttm.values.netProfit, null)
  assert.equal(ttm.values.turnover, 0.9)
  assert.equal(year.values.revenue, 230)
  assert.equal(financialSeries(rows, 'cumulative')[0].values.revenueGrowth, 40)
})
test('source precedence preserves real zero, records discrepancies and marks supplements', () => {
  const date = '2025-12-31'
  const [p] = mergeStatements({
    financials: [
      {
        name: 'test',
        periodEnd: date,
        disclosed: '2026-03-10',
        values: { 营业收入: 100, 经营现金流净额: 0, 归母净利润: null },
      },
    ],
    profitabilityHistory: [{ date, disclosed: '2026-03-11', values: { revenue: 90, profit: 15 } }],
    cashFlows: [{ date, values: { operatingCashNet: 5 } }],
  })
  assert.deepEqual(p.values, { revenue: 100, cashFlow: 0, profit: 15 })
  assert.deepEqual(p.conflicts, { revenue: 90, cashFlow: 5 })
  assert.deepEqual(p.secondary, ['profit'])
  assert.equal(p.notices.profit, '2026-03-11')
})
test('DuPont, cash conversion, missing periods, and sector-specific screening', () => {
  const rows = [2025, 2024, 2023].map((year, index) =>
    row(year + '-12-31', {
      assets: 500,
      equity: 250,
      revenue: 200,
      receivables: index ? 10 : 20,
      operatingCost: 100,
      netProfit: 20,
      cashFlow: 10,
      capitalExpenditure: 12,
      inventory: 20,
      payables: 10,
      profit: 20,
      adjustedProfit: 10,
    }),
  )
  const series = financialSeries(rows, 'cumulative')
  const v = series[0].values
  assert.equal(v.roe, v.multiplier! * v.turnover! * v.netMargin!)
  assert.equal(v.cashCycle, (15 * 365) / 200 + (20 * 365) / 100 - (10 * 365) / 100)
  const find = (sector: 'general' | 'financial') =>
    diagnose(series, rows[0].date, 'cumulative', sector).flags.map((f) => f.id)
  assert.deepEqual(find('general'), ['divergence', 'collection', 'oneOff', 'investment'])
  assert.deepEqual(find('financial'), ['oneOff'])
  assert.ok(
    !diagnose(series.slice(0, 2), rows[0].date, 'cumulative', 'general').flags.some((f) => f.id === 'investment'),
  )
  const [loss] = financialSeries(
    [row('2025-12-31', { profit: -1, netProfit: 0, adjustedProfit: -2, cashFlow: 4 })],
    'quarter',
  )
  assert.equal(loss.values.cashRatio, null)
  assert.equal(loss.values.coreRatio, null)
})
test('industry comparison keeps tied ranks and excludes nulls, valuation uses positive sample and latest date', () => {
  const peers = [10, null, 15, 10, 5].map((roe, i) => ({
    code: String(i),
    name: 'company',
    values: {
      roe,
      revenue: null,
      assets: null,
      netProfit: null,
      grossMargin: null,
      netMargin: null,
      marketCap: null,
    },
  }))
  assert.deepEqual(comparisons({ classification: [], reportPeriod: '2025-12-31', quoteDate: null, peers }, '0'), [
    { key: 'roe', count: 4, value: 10, rank: 2, median: 10 },
  ])
  const bands = valuationBands(
    [10, 20, -5].map((peTtm, i) => ({
      date: '2026-01-0' + (3 - i),
      peTtm,
      pb: -1,
      pe: null,
      pcf: null,
      marketCap: null,
    })),
  )
  assert.equal(bands[0].percentile, 50)
  assert.equal(bands[1].percentile, null)
})
test('AI briefs reject unknown IDs, duplicate sections, invalid output and incomplete coverage', () => {
  const evidence = [{ id: 'e1', source: 'quarter', date: '2026-03-31' }]
  const sections = ['summary', 'financial', 'risks', 'tracking'].map((chapter) => ({
    chapter,
    text: 'test',
    refs: ['e1'],
  }))
  const parse = () => parseBrief(JSON.stringify({ sections, conclusion: 'study' }), 'statements', evidence)
  assert.deepEqual(parse().sections, sections)
  sections[2].refs = ['unknown']
  assert.throws(parse)
  sections[2] = sections[1]
  assert.throws(parse)
  assert.throws(() => parseBrief('', 'value', evidence))
})

test('earnings near zero do not drive cash or recurring profit flags and missing quarters stay blank', () => {
  const series = financialSeries(
    [
      row('2025-12-31', { profit: 1, adjustedProfit: 0, netProfit: 1, revenue: 10000, cashFlow: 15 }),
      row('2024-12-31', { profit: 1, revenue: 10000 }),
    ],
    'cumulative',
  )
  assert.equal(series[0].values.cashRatio, null)
  assert.equal(series[0].values.coreRatio, null)
  assert.equal(series[0].values.profitGrowth, null)
  assert.equal(series[0].values.profit, 1)
})

test('AI cannot cite an unrelated available source instead of financial evidence', () => {
  const evidence = [
    { id: 'company', source: 'profile', date: '' },
    { id: 'income', source: 'cumulative', date: '2025-12-31' },
  ]
  const sections = ['summary', 'financial', 'risks', 'tracking'].map((chapter) => ({
    chapter,
    text: 'test',
    refs: ['company'],
  }))
  const read = () => parseBrief(JSON.stringify({ conclusion: 'monitor', sections }), 'statements', evidence)
  assert.throws(read)
  sections[1].refs = ['income']
  assert.equal(read().sections[1].refs[0], 'income')
})
