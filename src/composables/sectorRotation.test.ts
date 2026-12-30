import assert from 'node:assert/strict'
import test from 'node:test'
import { chartPoints, completeSnapshot, isTradingTime, mergeSnapshot, sectorSignals, stylePairs } from './sectorRotation.ts'

const sector = (i: number) => ({
  code: String(i),
  name: 'Sector ' + i,
  price: 100,
  leader: 'Leader',
  leaderCode: '000001.SZ',
  count: 1,
  active: 1,
  leaderChange: 1,
  net: i,
  change: 1,
  five: 2,
})
const north = (date: string) => ({ date, sh: 1, sz: 1, total: 2 })

test('orders signed flows and keeps three distinct notes without inventing a buyer', () => {
  const sectors = [-3, -1, 0, -4].map((net, i) => ({ ...sector(i), net, change: i === 1 ? 1 : -1, five: 1 }))
  const { ranking, signals, inflows } = sectorSignals(sectors)
  assert.deepEqual(
    ranking.map((item) => item.net),
    [0, -1, -3, -4],
  )
  assert.deepEqual(
    signals.map((signal) => signal.key),
    ['weak', 'divergence', 'risk'],
  )
  assert.equal(new Set(signals.map((signal) => signal.item)).size, 3)
  assert.equal(inflows.length, 0)
  assert.equal(sectors[0].net, -3)
})

test('returns right minus left style spreads in percentage points for each window', () => {
  const styles = ['399373', '399376', '399371', '399370', '000300', '000852'].map((code, i) => ({
    name: code,
    price: 100,
    code,
    change: i / 10,
    five: -i,
  }))
  const data = { indices: [], styles }
  assert.deepEqual(
    stylePairs(data, 'change').map((pair) => pair.spread),
    [0.1, 0.1, 0.1],
  )
  assert.deepEqual(
    stylePairs(data, 'five').map((pair) => pair.spread),
    [-1, -1, -1],
  )
})

test('flat or single-point series have finite centered coordinates', () => {
  assert.deepEqual(chartPoints([1], 100, 100), [{ x: 0, y: 50 }])
  assert.deepEqual(chartPoints([3, 3], 100, 100).at(-1), { x: 100, y: 50 })
})

test('refresh uses China trading hours even in a different browser time zone', () => {
  assert.ok(isTradingTime(new Date('2026-12-15T02:45:00Z')))
  assert.ok(!isTradingTime(new Date('2026-12-15T04:01:00Z')))
  assert.ok(!isTradingTime(new Date('2026-12-13T02:45:00Z')))
})

test('northbound and intraday data update independently without rolling either date back', () => {
  const sectors = Array.from({ length: 90 }, (_, i) => sector(i))
  const previous = {
    tradeDate: '2026-12-14',
    fundsFetchedAt: '2026-12-14 15:00:00',
    turnover: 100,
    asOf: '2026-12-14 15:00:00',
    codes: sectors.map((r) => r.code),
    version: 'a',
    indices: [],
    styles: [],
    sectors,
    north: [north('2026-12-11')],
  }
  const history = [north('2026-12-14')]
  const partial = mergeSnapshot(previous, { north: history })
  assert.ok(partial.data)
  assert.equal(partial.failed, true)
  assert.equal(partial.data.asOf, previous.asOf)
  assert.deepEqual(partial.data.north, history)
  const current = mergeSnapshot(partial.data, { ...previous, asOf: '2026-12-15 09:35:00' })
  assert.ok(current.data)
  assert.equal(current.failed, false)
  assert.equal(current.data.sectors.length, 90)
  assert.ok(mergeSnapshot(previous, { ...previous, sectors: sectors.slice(1) }).failed)
  assert.ok(mergeSnapshot(previous, { ...previous, sectors: [...sectors.slice(1), sectors[1]] }).failed)
  assert.equal(mergeSnapshot(null, { state: 'loading' }).data, null)
  assert.deepEqual(current.data.north, history)
  assert.equal(mergeSnapshot(current.data, previous).data?.asOf, current.data.asOf)
})

test('partial flows keep the heatmap and never enter rankings or investment signals as zero', () => {
  const sectors = [sector(1), { ...sector(2), net: null }, sector(-1)]
  assert.ok(completeSnapshot({ sectors, codes: sectors.map(s => s.code), version: '1', asOf: '2026-12-30',
    indices: [], styles: [], north: [] }))
  const { signals, ranking } = sectorSignals(sectors)
  assert.deepEqual(ranking.map(row => row.net), [1, -1])
  assert.deepEqual(signals.map(signal => signal.item.net), [1, -1])
  assert.deepEqual(sectorSignals([sectors[1]]).signals, [])
  const indices = [{ ...sector(1), code: '000300', five: null }, { ...sector(2), code: '000852' }]
  assert.equal(stylePairs({ indices, styles: [] }, 'five').length, 0)
  assert.equal(stylePairs({ indices, styles: [] }, 'change').length, 1)
})
