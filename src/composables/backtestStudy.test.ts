import assert from 'node:assert/strict'
import { test } from 'node:test'
import { condition, type BacktestResult } from '../../shared/quant.ts'
import { segments, drawdownWindow } from '../../shared/backtestDiagnosis.ts'
import { defaultBacktest } from '../views/quant/format.ts'
import { variants, thresholds } from './backtestStudy.ts'

test('parameter variants isolate nested thresholds and reject invalid splits and overlapping bounds', () => {
  const base = defaultBacktest()
  base.start = '2024-01-01'
  base.end = '2025-12-31'
  base.strategy.conditions.conditions = [{ logic: 'or', conditions: [condition('roe', 'between', 5, 20)] }]
  const list = variants(base, 'threshold', '10,15,18', 1, '')
  assert.deepEqual(
    list.map((row) => thresholds(row.params.strategy.conditions)[1].value),
    [10, 15, 18],
  )
  assert.equal(thresholds(base.strategy.conditions)[1].value, 20)
  assert.equal(variants(base, 'threshold', '2,3', 1, '').length, 0)
  assert.equal(variants(base, 'holdingDays', '3,5', 0, '').length, 0)
  assert.equal(variants(base, 'rebalanceDays', '1,1', 0, '').length, 0)
  const split = variants(base, 'split', '', 0, '2025-01-01')
  assert.equal(split[0].params.end, '2024-12-31')
  assert.equal(split[1].params.start, '2025-01-01')
  assert.deepEqual(split[0].params.strategy, split[1].params.strategy)
})

test('annual returns bridge year boundaries and regimes use only the prior benchmark trend', () => {
  const equity = Array.from({ length: 23 }, (_, i) => ({
    date: new Date(Date.UTC(2024, 11, 11 + i)).toISOString().slice(0, 10),
    value: i === 21 ? 110 : 100,
    benchmark: i < 21 ? 100 + i : 70,
    drawdown: 0,
    invested: 100,
  }))
  const { years, markets } = segments({ equity } as BacktestResult, 100)
  assert.equal(years.length, 2)
  assert.equal(years[1].strategy, 0)
  assert.equal(markets.find((r) => r.name === 'rising')?.days, 1)
  assert.ok(markets.find((r) => r.name === 'rising')!.strategy > 9)
  assert.equal(drawdownWindow(equity)?.trough, 22)
  assert.equal(drawdownWindow(equity, 120)?.start, -1)
})
