import assert from 'node:assert/strict'
import test from 'node:test'
import { annualPricePerformance, pricePerformance, strengthWeights, technicalStrength, yearsBefore } from '../../shared/technical.ts'

test('price strength preserves the requested weights and bounded component scores', () => {
  const bars = Array.from({ length: 130 }, (_, index) => ({ close: 10 + index / 10, volume: 100 + index }))
  const rising = technicalStrength(bars)
  assert.equal(rising.scores.movingAverage! > 50, true)
  assert.equal(rising.rsi, 100)
  const falling = technicalStrength(bars.slice().reverse())
  assert.equal(falling.scores.movingAverage! < 50, true)
  assert.equal(falling.rsi, 0)
  assert.equal(technicalStrength(bars.map((bar) => ({ ...bar, close: 10, volume: 100 }))).total, 50)
  for (const result of [rising, falling]) {
    const parts = result.scores
    const total = Object.entries(strengthWeights).reduce((sum, [key, weight]) => {
      const part = parts[key as keyof typeof strengthWeights]
      assert.ok(part != null && part >= 0 && part <= 100)
      return sum + part * weight
    }, 0)
    assert.equal(result.total, Number(total.toFixed(2)))
  }
  assert.equal(technicalStrength(bars.slice(0, 124)).total, null)
  assert.equal(technicalStrength(bars.map((bar) => ({ ...bar, volume: null }))).total, null)
})

test('period performance uses the starting close and the greatest peak-to-trough loss', () => {
  const history = [
    { date: '2026-12-10', close: 200 },
    { date: '2026-12-11', close: 100 },
    { date: '2026-12-14', close: 120 },
    { date: '2026-12-15', close: 90 },
    { date: '2026-12-16', close: 110 },
  ]
  const result = pricePerformance(history, 3)
  assert.equal(result?.change.toFixed(2), '10.00')
  assert.equal(result?.drawdown, 25)
  assert.deepEqual(result?.start, { date: '2026-12-11', close: 100 })
  assert.deepEqual(result?.end, { date: '2026-12-16', close: 110 })
  assert.deepEqual(result?.drawdownPeriod, { peak: history[2], trough: history[3], tradingDays: 1 })
  const crossWeekend = pricePerformance([history[1], { ...history[2], close: 95 }, { ...history[3], close: 85 }], 2)
  assert.equal(crossWeekend?.drawdownPeriod?.tradingDays, 2)
  const rising = pricePerformance(history.slice(-2), 1)
  assert.equal(rising?.drawdown, 0)
  assert.equal(rising?.drawdownPeriod, null)
  const laterHigh = pricePerformance([...history, { date: '2026-12-17', close: 150 }], 4)
  assert.deepEqual(laterHigh?.drawdownPeriod, { peak: history[2], trough: history[3], tradingDays: 1 })
  assert.equal(pricePerformance(history, 5), null)
})

test('yearly performance uses calendar anniversaries and the preceding available close', () => {
  const bars = [
    { date: '2020-02-27', close: 80 },
    { date: '2023-02-27', close: 100 },
    { date: '2023-03-01', close: 120 },
    { date: '2023-11-03', close: 90 },
    { date: '2024-02-29', close: 110 },
  ]
  assert.equal(yearsBefore('2024-02-29', 1), '2023-02-28')
  const oneYear = annualPricePerformance(bars, 1)
  assert.equal(oneYear?.change.toFixed(2), '10.00')
  assert.equal(oneYear?.drawdown, 25)
  assert.deepEqual(oneYear?.start, { date: '2023-02-27', close: 100 })
  assert.deepEqual(oneYear?.end, { date: '2024-02-29', close: 110 })
  assert.deepEqual(oneYear?.drawdownPeriod, { peak: bars[2], trough: bars[3], tradingDays: 1 })
  assert.equal(annualPricePerformance(bars, 3)?.change.toFixed(2), '37.50')
  assert.equal(annualPricePerformance(bars, 5), null)
  const tenYears = annualPricePerformance([{ date: '2013-10-30', close: 55 }, ...bars], 10)
  assert.equal(tenYears?.change, 100)
  assert.deepEqual(tenYears?.start, { date: '2013-10-30', close: 55 })
})
