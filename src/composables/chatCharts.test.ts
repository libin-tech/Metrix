import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { ChatDataset, ChatSource } from '../../shared/chat.ts'
import { alignCharts, candleBars, chartGroups, chartKeys } from './chatCharts.ts'

function sample(name: string, dates: string[], close: (number | null)[]): ChatDataset {
  return { name, code: name, dates, series: { close }, metrics: {}, asOf: dates.at(-1)! }
}

test('chart returns use a common base and retain gaps and the selected window', () => {
  const first = sample('A', ['01', '02', '03', '05'], [20, 40, 50, 60])
  first.from = '02'
  const second = sample('B', ['01', '03', '04', '05'], [100, 80, null, 100])
  const result = alignCharts([first, second], 'priceReturn')
  assert.deepEqual(result.dates, ['03', '04', '05'])
  assert.deepEqual(
    result.series[0].data.map((n) => (n == null ? n : Math.round(n))),
    [0, null, 20],
  )
  assert.deepEqual(result.series[1].data, [0, null, 25])
  assert.deepEqual(alignCharts([first, second], 'close').series[0].data, [null, 40, 50, null, 60])
  assert.deepEqual(alignCharts([first, sample('C', ['04'], [3])], 'priceReturn').dates, [])
})

test('only complete OHLC series enable candles and warm-up sessions remain available', () => {
  const chart = sample('A', ['01', '02'], [10, 15])
  assert.deepEqual(candleBars(chart), [])
  Object.assign(chart.series, {
    open: [9, 11],
    high: [11, 16],
    low: [8, 10],
    volume: [100, 150],
    absent: [null, null],
  })
  chart.from = '02'
  assert.deepEqual(chartKeys([chart]), ['close'])
  assert.equal(candleBars(chart)[1].changePct, 50)
  chart.series.open[0] = null
  assert.deepEqual(candleBars(chart), [])
})

test('old turns require no visual, partial failures are labeled per tool', () => {
  const legacy: ChatSource = { id: 1, tool: 'quote', facts: ['example'], asOf: '2025-01-01' }
  assert.deepEqual(chartGroups([legacy]), [])
  const data = sample('A', ['01'], [20])
  const groups = chartGroups([
    { ...legacy, datasets: [data] },
    { ...legacy, id: 2, stock: { name: 'B', code: '000002.SZ' }, facts: [] },
    { ...legacy, id: 3, tool: 'valuation', datasets: [data] },
  ])
  assert.deepEqual(
    groups.map((group) => group.tool),
    ['quote', 'valuation'],
  )
  assert.deepEqual(
    groups.map((group) => group.missing),
    [['B'], []],
  )
})
