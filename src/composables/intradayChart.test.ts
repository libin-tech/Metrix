import test from 'node:test'
import assert from 'node:assert/strict'
import { buildIntradaySeries, intradayPriceScale, intradayPriceSegments, tradingMinutes } from './intradayChart.ts'
import { changeClass } from './dailyCandles.ts'

test('trading axis excludes lunch and covers both sessions', () => {
  const minutes = tradingMinutes()
  assert.equal(minutes.length, 242)
  assert.equal(minutes[0], '09:30')
  assert.equal(minutes[120], '11:30')
  assert.equal(minutes[121], '13:00')
  assert.equal(minutes.at(-1), '15:00')
  assert.ok(!minutes.includes('12:00'))
})

test('missing minutes remain gaps and volume stays per minute', () => {
  const rows = buildIntradaySeries([
    { time: '09:31', price: 10, volume: 1000, averagePrice: 10.01 },
    { time: '09:33', price: 9, volume: 0 },
    { time: '13:00', price: 11, volume: null },
  ], 10)
  assert.equal(rows[0].price, null)
  assert.equal(rows[0].averagePrice, null)
  assert.equal(rows[0].changePct, null)
  assert.equal(rows[1].volume, 1000)
  assert.equal(rows[1].averagePrice, 10.01)
  assert.equal(rows[1].changePct, 0)
  assert.equal(rows[2].volume, null)
  assert.equal(rows[2].averagePrice, null)
  assert.equal(rows[3].volume, 0)
  assert.equal(changeClass(rows[3].changePct ?? 0), 'negative')
  assert.equal(changeClass(rows[121].changePct ?? 0), 'positive')
  assert.equal(rows.at(-1)?.price, null)
})

test('minute price direction uses the same previous close throughout the session', () => {
  const points = [11, 10.5, 10, 9, 9.5].map((price, index) => ({
    time: `09:${31 + index}`, price, volume: 100,
  }))
  const directions = (prevClose: number | null) => buildIntradaySeries(points, prevClose)
    .slice(1, 6).map((row) => changeClass(row.changePct ?? 0))
  assert.deepEqual(directions(10), ['positive', 'positive', '', 'negative', 'negative'])
  for (const invalid of [null, 0, -1, NaN, Infinity]) {
    assert.deepEqual(directions(invalid), ['', '', '', '', ''])
  }
})

test('minute volume direction compares with the last available price, starting at the previous close', () => {
  const points = [11, 10.5, 10, 9, 9.5, 9.5].map((price, index) => ({
    time: `09:${31 + index * 2}`, price, volume: 100,
  }))
  const directions = (prevClose: number | null) => buildIntradaySeries(points, prevClose)
    .filter((row) => row.price != null).map((row) => changeClass(row.volumeChangePct ?? 0))
  assert.deepEqual(directions(10), ['positive', 'negative', 'negative', 'negative', 'positive', ''])
  assert.deepEqual(directions(null), ['', 'negative', 'negative', 'negative', 'positive', ''])
})

test('intraday price scale keeps the previous close in view for one-sided and flat sessions', () => {
  for (const prices of [[10.5, 11], [9, 9.5], [9, 11, null]]) {
    assert.deepEqual(intradayPriceScale(prices, 10), { min: 9, max: 11, interval: 0.5 })
  }
  assert.deepEqual(intradayPriceScale([10, 10], 10), { min: 9.98, max: 10.02, interval: 0.01 })
  const extreme = intradayPriceScale([0.5, 4], 1)!
  assert(extreme.min >= 0 && extreme.min <= 0.5 && extreme.max >= 4)
  for (const invalid of [null, 0, -1, NaN, Infinity]) {
    assert.equal(intradayPriceScale([10, 11], invalid), null)
  }
})

test('intraday price segments change color exactly at a previous-close crossing', () => {
  assert.deepEqual(intradayPriceSegments(2, -1), [
    { start: 0, end: 2 / 3, direction: 'positive' },
    { start: 2 / 3, end: 1, direction: 'negative' },
  ])
  assert.deepEqual(intradayPriceSegments(-1, 1), [
    { start: 0, end: 0.5, direction: 'negative' },
    { start: 0.5, end: 1, direction: 'positive' },
  ])
  assert.deepEqual(intradayPriceSegments(0, 2), [{ start: 0, end: 1, direction: 'positive' }])
  assert.deepEqual(intradayPriceSegments(-1, 0), [{ start: 0, end: 1, direction: 'negative' }])
  assert.deepEqual(intradayPriceSegments(0, 0), [{ start: 0, end: 1, direction: '' }])
  assert.deepEqual(intradayPriceSegments(null, null), [{ start: 0, end: 1, direction: '' }])
})
