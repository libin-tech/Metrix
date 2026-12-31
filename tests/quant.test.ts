import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { makeApp } from '../server/app.js'
import {
  condition,
  compareFactor,
  builtInStrategies,
  defaultTailConfig,
  defaultStrategy,
  tailStrategy,
  type DailyBar,
  type StockMeta,
  type MinuteBar,
  type BacktestParams,
  type SyncParams,
  type FactorRow,
  type StrategyDefinition,
  type TailResult,
  type TailPerformanceMetric,
} from '../shared/quant.js'
import { matches, select } from '../server/quant/strategy.js'
import {
  dailyPatternFactors,
  dailyFactors,
  restoreTailScoreDetails,
  tailScoreBreakdown,
} from '../server/quant/factors.js'
import { Backtest } from '../server/quant/backtest.js'
import { closingSnapshotQuotes, tailPerformance, tailRiskAdjustedReturns } from '../server/quant/tailPerformance.js'
import { QuantRepository, type TailMinuteCandidate } from '../server/quant/repository.js'
import { TailMinuteSourcePaused } from '../server/quant/sources.js'
import { evaluateTailMarket } from '../server/quant/tailMarket.js'
import { calculateSpread, summarizeSpread } from '../server/quant/priceSpread.js'
import { spreadStatus } from '../shared/priceSpread.js'
import { Problem, remote } from '../server/core.js'
import { SourceCooldown } from '../server/sourceRetry.js'

const makeDate = (day: number) => new Date(Date.UTC(2025, 0, day)).toISOString().slice(0, 10)
function bar(code: string, day: number, close: number, volume = 10000): DailyBar {
  return {
    code,
    date: makeDate(day),
    open: close * 0.98,
    high: close * 1.01,
    low: close * 0.97,
    close,
    adjusted: close,
    prevClose: close / 1.01,
    volume,
    amount: volume * close,
    turnoverRate: 8,
    pe: 10,
    pb: 2,
    ps: 2,
    pcf: 2,
    floatCap: 60,
    marketCap: 90,
    isSt: false,
    tradable: true,
    source: 'fixture',
  }
}
const fixture = async (t: import('node:test').TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-quant-'))
  const context = await makeApp(root, false)
  t.after(async () => {
    await context.app.close()
    rmSync(root, { recursive: true, force: true })
  })
  return context
}
test('watchlist uses the last tradable raw close when a live quote is unavailable', async (t) => {
  const { app, quant } = await fixture(t)
  const stockCode = '000001.SZ'
  await quant.repository.saveDaily([
    { ...bar(stockCode, 2, 10), adjusted: 5 },
    { ...bar(stockCode, 3, 99), tradable: false },
  ])
  const add = (code: string) => app.inject({ method: 'POST', url: '/api/watchlist/stocks',
    payload: { stockCode: code, stockName: code, groupId: null } })
  const entry = (await add(stockCode)).json().data.stock
  assert.equal(entry.addedPrice, 10)
  assert.equal(entry.addedPriceTime, makeDate(2))
  assert.equal((await add('000002.SZ')).json().data.stock.addedPrice, null)
  const rows = (await app.inject('/api/watchlist/quotes')).json().data
  assert.equal(rows[stockCode].source, 'daily')
  assert.equal(rows[stockCode].lastPrice, 10)
  assert.equal(rows['000002.SZ'], undefined)
})

test('price spread aligns tradable dates, normalizes adjusted prices and preserves raw closes', () => {
  const a = [
    { ...bar('600036.SH', 2, 10), adjusted: 100 },
    { ...bar('600036.SH', 3, 11), adjusted: 110, tradable: false },
    { ...bar('600036.SH', 6, 12), adjusted: 240 },
    { ...bar('600036.SH', 7, 13), adjusted: 260 },
  ]
  const b = [
    { ...bar('000001.SZ', 2, 5), adjusted: 25 },
    { ...bar('000001.SZ', 3, 6), adjusted: 30 },
    { ...bar('000001.SZ', 6, 8), adjusted: 40 },
    { ...bar('000001.SZ', 8, 9), adjusted: 45 },
  ]
  const adjusted = calculateSpread(a, b, 'forward')
  assert.deepEqual(adjusted, [
    { date: makeDate(2), priceA: 5, priceB: 5, spread: 0, ratio: 1 },
    { date: makeDate(6), priceA: 12, priceB: 8, spread: 4, ratio: 1.5 },
  ])
  assert.deepEqual(calculateSpread(a, b, 'none').map(({ spread, ratio }) => [spread, ratio]), [[5, 2], [4, 1.5]])
  assert.deepEqual(calculateSpread(b, a, 'none').map(({ spread, ratio }) => [spread, ratio]), [[-5, 0.5], [-4, 2 / 3]])
})

test('price spread statistics use sample deviation and handle flat or insufficient samples', () => {
  assert.deepEqual(summarizeSpread([1, 2, 3]), { current: 3, mean: 2, standardDeviation: 1, zScore: 1 })
  assert.deepEqual(summarizeSpread([0.1, 0.1, 0.1]), { current: 0.1, mean: 0.1, standardDeviation: 0, zScore: null })
  assert.deepEqual(summarizeSpread([5]), { current: 5, mean: 5, standardDeviation: null, zScore: null })
  assert.deepEqual(summarizeSpread([]), { current: null, mean: null, standardDeviation: null, zScore: null })
  assert.deepEqual([-2.1, -2, -1, 1, 2, 2.1, null].map(spreadStatus), ['extremeLow', 'low', 'normal', 'normal', 'high', 'extremeHigh', 'unavailable'])
})

test('price spread endpoints search local stocks, validate input and read covered daily prices', async (t) => {
  const { app, quant } = await fixture(t)
  const codeA = '600036.SH', codeB = '000001.SZ', start = makeDate(2), end = makeDate(6)
  await quant.repository.saveMeta([
    { code: codeA, name: 'Fixture Bank A', market: 'SH' },
    { code: codeB, name: 'Fixture Bank B', market: 'SZ' },
  ], start)
  await quant.repository.saveDaily([bar(codeA, 2, 10), bar(codeA, 3, 13), bar(codeA, 6, 14)])
  await quant.repository.saveDaily([bar(codeB, 2, 5), bar(codeB, 6, 7)])
  await quant.repository.saveCoverage('daily', codeA, start, end)
  await quant.repository.saveCoverage('daily', codeB, start, end)
  const fetch = t.mock.method(quant.sources, 'daily', async () => { throw new Error('unexpected network request') })
  const search = await app.inject('/api/quant/price-diff/stocks?keyword=Fixture%20Bank')
  assert.equal(search.statusCode, 200)
  assert.deepEqual(search.json().data.map((stock: {stockCode: string}) => stock.stockCode).sort(), [codeB, codeA])
  const exact = await app.inject('/api/quant/price-diff/stocks?keyword=sh600036')
  assert.equal(exact.json().data[0].stockCode, codeA)
  const query = `/api/quant/price-diff?codeA=${codeA}&codeB=${codeB}&start=${start}&end=${end}&adjustment=none`
  const response = await app.inject(query)
  assert.equal(response.statusCode, 200)
  const result = response.json().data
  assert.deepEqual(result.points.map((point: {date: string}) => point.date), [start, end])
  assert.deepEqual(result.history.map((item: {source: string}) => item.source), ['warehouse', 'warehouse'])
  assert.equal(result.spread.current, 7)
  assert.equal(result.spread.mean, 6)
  assert.equal(result.ratio.zScore, null)
  assert.equal(fetch.mock.callCount(), 0)
  assert.equal((await app.inject(query.replace(codeB, codeA))).statusCode, 400)
  assert.equal((await app.inject(query.replace(start, makeDate(7)))).statusCode, 400)
})

test('price spread fetches uncovered history on demand and retains available local data if a source fails', async (t) => {
  const { app, quant } = await fixture(t)
  const codeA = '600036.SH', codeB = '000001.SZ', start = makeDate(2), end = makeDate(6)
  await quant.repository.saveDaily([bar(codeA, 3, 10)])
  const fetch = t.mock.method(quant.sources, 'daily', async (stock: StockMeta) => {
    if (stock.code === codeA) throw new Error('source unavailable')
    return [bar(codeB, 2, 7), bar(codeB, 3, 8), bar(codeB, 6, 10)]
  })
  const publicFetch = t.mock.method(quant.sources, 'publicDaily', async () => [])
  const response = await app.inject(`/api/quant/price-diff?codeA=${codeA}&codeB=${codeB}&start=${start}&end=${end}`)
  assert.equal(response.statusCode, 200)
  const result = response.json().data
  assert.equal(result.adjustmentBasis, 'provider')
  assert.deepEqual(result.history.map((item: {source: string}) => item.source), ['partial', 'onDemand'])
  assert.deepEqual(result.points.map((point: {date: string}) => point.date), [makeDate(3)])
  assert.equal(result.spread.current, 2)
  assert.equal(result.spread.zScore, null)
  assert.equal(fetch.mock.callCount(), 2)
  assert.equal(publicFetch.mock.callCount(), 1)
  assert.equal((await quant.repository.daily(codeB, start, end)).length, 0)
})

test('price spread uses verified corporate actions instead of provider-specific adjusted prices', async (t) => {
  const { app, quant } = await fixture(t)
  const codeA = '600036.SH', codeB = '000001.SZ', start = makeDate(2), end = makeDate(6)
  await quant.repository.saveDaily([bar(codeA, 2, 10), bar(codeA, 3, 9.5), bar(codeA, 6, 10)])
  await quant.repository.saveDaily([bar(codeB, 2, 20), bar(codeB, 6, 11)])
  await quant.repository.saveCoverage('daily', codeA, start, end)
  await quant.repository.saveCoverage('daily', codeB, start, end)
  await quant.repository.run('INSERT INTO corporate_actions VALUES (?,?,?,?,?,?)', [codeA, makeDate(3), 1, 0, 0, 0])
  await quant.repository.run('INSERT INTO corporate_actions VALUES (?,?,?,?,?,?)', [codeB, makeDate(3), 0, 1, 0, 0])
  await quant.repository.saveCoverage('corporate-actions', 'all', end, end)
  const query = `/api/quant/price-diff?codeA=${codeA}&codeB=${codeB}&start=${start}&end=${end}`
  const first = (await app.inject(query)).json().data
  assert.equal(first.adjustmentBasis, 'corporateActions')
  assert.deepEqual(first.points.map(({ date }: {date: string}) => date), [start, end])
  assert(Math.abs(first.points[0].priceA - 9) < 1e-10)
  assert(Math.abs(first.points[0].priceB - 10) < 1e-10)
  assert.equal(first.points.at(-1).priceA, 10)
  assert.equal(first.points.at(-1).priceB, 11)
  assert.deepEqual(first.history[0].providers, ['fixture'])
  // Simulate an unrelated upstream adjustment convention while preserving all raw closes.
  await quant.repository.run('UPDATE daily SET adjusted=CASE WHEN date=? THEN close*10 ELSE close*100 END', [start])
  const repeated = (await app.inject(query)).json().data
  assert.deepEqual(repeated.points, first.points)
  assert.deepEqual(repeated.spread, first.spread)
  assert.deepEqual(repeated.ratio, first.ratio)
  const raw = (await app.inject(query + '&adjustment=none')).json().data
  assert.equal(raw.adjustmentBasis, 'raw')
  assert.equal(raw.points[0].priceA, 10)
  assert.equal(raw.points[0].priceB, 20)
})
test('daily sync reuses complete records even when the supplementary source is unavailable', async (t) => {
  const { quant } = await fixture(t)
  const stock = { code: '000001.SZ', name: '平安银行', market: 'SZ' }
  await quant.repository.saveDaily([bar(stock.code, 2, 10)])
  t.mock.getter(quant.sources, 'baoAvailable', () => false)
  const fallback = t.mock.method(quant.sources as any, 'completeHistoricalStatus', async () => [
    { code: stock.code, kind: 'daily', message: 'source unavailable' },
  ])
  const progress: number[] = []
  const errors = await quant.sources.marketHistory(
    'daily', [stock], makeDate(2), makeDate(2), new AbortController().signal, (count) => progress.push(count),
  )
  assert.deepEqual(errors, [])
  assert.equal(fallback.mock.callCount(), 0)
  assert.equal(progress.at(-1), 1)
})
test('historical industry fallback fills valid intervals and terminal trading gaps without replacing official classifications', async (t) => {
  const { quant } = await fixture(t)
  const repo = quant.repository
  const code = '000001.SZ', delisted = '000002.SZ'
  await repo.saveMeta([
    { code, name: 'Fixture A', market: 'SZ' },
    { code: delisted, name: 'Fixture B', market: 'SZ', delisted: makeDate(6) },
  ], makeDate(1))
  await repo.saveDaily([bar(code, 2, 10), bar(code, 3, 11), bar(code, 4, 12)])
  await repo.saveDaily([bar(delisted, 2, 10), bar(delisted, 3, 11), bar(delisted, 4, 12)])
  await repo.saveHistoricalIndustries([
    { code, day: makeDate(3), validUntil: makeDate(3), industry: '银行', source: 'CNIndex historical industry' },
    { code: delisted, day: makeDate(2), validUntil: makeDate(2), industry: '房地产业', source: 'CNIndex historical industry' },
  ])
  await repo.fillHistoricalIndustryGaps([{ code, day: makeDate(3), validUntil: makeDate(4), industry: '货币金融服务', source: 'BaoStock historical CSRC industry' }])
  await repo.fillDelistingIndustryGaps(makeDate(2), makeDate(4))
  const rows = await repo.read<{ code: string; day: string; industry: string }>('SELECT code,day,industry FROM historical_industries ORDER BY code,day')
  assert.deepEqual(rows.map((row) => [row.code, row.day, row.industry]), [
    [code, makeDate(3), '银行'], [code, makeDate(4), '货币金融服务'],
    [delisted, makeDate(2), '房地产业'], [delisted, makeDate(3), '房地产业'], [delisted, makeDate(4), '房地产业'],
  ])
  assert.deepEqual(await repo.historicalIndustryGaps(makeDate(2), makeDate(4)), { sessions: 1, stocks: 1 })
})
test('daily scheduler resumes the partial sync that was waiting for the current session to close', async (t) => {
  const { db, quant } = await fixture(t)
  const params = { start: makeDate(1), end: makeDate(4), codes: [], kinds: ['daily', 'metadata'] }
  const waiting = db.create('quant-sync', { params, status: 'partial', result: { waitingForDailyClose: true } })
  db.create('quant-sync', { params, status: 'partial', result: { waitingForDailyClose: false } })
  const retry = t.mock.method(quant.tasks, 'retry', (_kind: 'sync' | 'backtest', key: unknown) => ({ id: key }))
  assert.equal(quant.tasks.resumeDailyClose(makeDate(3)), null)
  assert.equal(quant.tasks.resumeDailyClose(makeDate(4))?.id, waiting.id)
  assert.equal(retry.mock.callCount(), 1)
})
test('daily automatic sync retries failed and partial runs with persistent backoff and reports the next trading day', async (t) => {
  const { app, db, quant } = await fixture(t)
  const day = '2026-12-18'
  let now = Date.parse(day + 'T18:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.method(Math, 'random', () => 0)
  t.mock.getter(quant.sources, 'configured', () => true)
  const calendar = { day, trading: [day], through: '2026-12-31', futureTrading: ['2026-12-22'] }
  db.save('calendar', calendar)
  db.save('quant-close-day', { day })
  t.mock.method(quant.sources, 'calendar', async () => calendar)
  await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: '2026-12-17' }])
  db.save('quant-daily-sync', { codes: ['000001.SZ'], kinds: ['daily', 'financial'] })
  const attempts: SyncParams[] = []
  t.mock.method(quant.tasks as any, 'sync', async (params: SyncParams) => {
    attempts.push(params)
    if (attempts.length === 1 || attempts.length === 3) throw new Error('temporary source failure')
    return { errors: attempts.length === 2 ? [{ message: 'partial data' }] : [] }
  })
  const tick = async () => {
    await quant['tick']()
    await new Promise<void>((resolve) => setImmediate(resolve))
  }
  const schedule = async () => (await app.inject('/api/quant/status')).json().data.dailySync
  await tick()
  const record = db.read('quant-daily-day')!
  const taskId = record.taskId
  assert.equal(db.get('quant-sync', taskId).status, 'failed')
  assert.deepEqual(await schedule(), { state: 'retry', nextAt: day + ' 18:05:00', estimated: false })
  now += 5 * 60_000 - 1
  await tick()
  assert.equal(attempts.length, 1)
  now++
  await tick()
  assert.equal(db.get('quant-sync', taskId).status, 'partial')
  assert.equal(db.read('quant-daily-day')?.retries, 1)
  assert.equal((await schedule()).nextAt, day + ' 18:20:00')
  now += 15 * 60_000
  await tick()
  assert.equal((await schedule()).nextAt, day + ' 18:50:00')
  now += 30 * 60_000
  await tick()
  assert.equal(db.get('quant-sync', taskId).status, 'completed')
  assert.equal(db.read('quant-daily-day')?.retries, 3)
  assert.equal(attempts.length, 4)
  assert(attempts.every((params) => JSON.stringify(params) === JSON.stringify(attempts[0])))
  assert.equal(db.list('quant-sync').length, 1)
  await tick()
  assert.equal(attempts.length, 4)
  assert.deepEqual(await schedule(), { state: 'scheduled', nextAt: '2026-12-22 18:00:00', estimated: false })
})

test('daily automatic sync carries exhausted partial ranges forward and respects cancelled tasks', async (t) => {
  const { app, db, quant } = await fixture(t)
  const day = '2026-12-21'
  let now = Date.parse(day + 'T18:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.getter(quant.sources, 'configured', () => true)
  const calendar = { day, trading: ['2026-12-18', day] }
  db.save('calendar', calendar)
  db.save('quant-close-day', { day })
  t.mock.method(quant.sources, 'calendar', async () => calendar)
  await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: '2026-12-18' }])
  const params: SyncParams = { start: '2026-12-17', end: '2026-12-18', codes: [], kinds: ['daily'] }
  const prior = db.create('quant-sync', { params, status: 'partial' })
  db.save('quant-daily-day', { day: params.end, taskId: prior.id, retries: 3 })
  const attempts: SyncParams[] = []
  t.mock.method(quant.tasks as any, 'sync', async (requested: SyncParams) => {
    attempts.push(requested)
    return { errors: [{ message: 'partial data' }] }
  })
  await quant['tick']()
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.deepEqual(attempts, [{ ...params, end: day }])
  const taskId = db.read('quant-daily-day')?.taskId
  db.update('quant-sync', taskId, { status: 'cancelled' })
  now += 60 * 60_000
  await quant['tick']()
  assert.equal(attempts.length, 1)
  assert.deepEqual((await app.inject('/api/quant/status')).json().data.dailySync, {
    state: 'scheduled', nextAt: '2026-12-22 18:00:00', estimated: true,
  })
})
test('a long provider cooldown does not stop the next trading day daily sync', async (t) => {
  const { db, quant } = await fixture(t)
  const day = '2026-12-22', priorDay = '2026-12-21'
  const now = Date.parse(day + 'T18:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.getter(quant.sources, 'configured', () => true)
  db.save('calendar', { day, trading: [priorDay, day], through: day })
  db.save('quant-close-day', { day })
  const params: SyncParams = { start: priorDay, end: priorDay, codes: [], kinds: ['daily'] }
  const previous = db.create('quant-sync', { params, status: 'partial', retryAt: now + 86_400_000 })
  db.save('quant-daily-day', { day: priorDay, taskId: previous.id, retries: 1 })
  await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: priorDay }])
  const sync = t.mock.method(quant.tasks as any, 'sync', async () => ({ errors: [] }))
  await quant['tick']()
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(sync.mock.callCount(), 1)
  assert.deepEqual(sync.mock.calls[0].arguments[0], { ...params, end: day })
  assert.equal(db.get('quant-sync', previous.id).retryAt, null)
  assert.equal(db.read('quant-daily-day')?.day, day)
})
test('daily automatic sync restores a pending retry after restart outside trading hours', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-daily-retry-'))
  let context = await makeApp(root, false)
  t.after(async () => {
    await context.app.close()
    rmSync(root, { recursive: true, force: true })
  })
  const day = '2026-12-18'
  let now = Date.parse(day + 'T23:58:00+08:00')
  t.mock.method(Date, 'now', () => now)
  const params: SyncParams = { start: day, end: day, codes: [], kinds: ['daily'] }
  const task = context.db.create('quant-sync', { params, status: 'failed' })
  context.db.save('quant-daily-day', { day, taskId: task.id, retries: 0 })
  await context.app.close()
  context = await makeApp(root, false)
  t.mock.getter(context.quant.sources, 'configured', () => true)
  const sync = t.mock.method(context.quant.tasks as any, 'sync', async () => ({ errors: [] }))
  now += 4 * 60_000
  await context.quant['tick']()
  assert.equal(sync.mock.callCount(), 0)
  now += 60_000
  await context.quant['tick']()
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(sync.mock.callCount(), 1)
  assert.equal(context.db.get('quant-sync', task.id).status, 'completed')
  assert.equal(context.db.read('quant-daily-day')?.retries, 1)
  assert.equal(context.db.list('quant-sync').length, 1)
})
test('source cooldown honors Retry-After and persists a randomized pause without blocking another source', async (t) => {
  const { db } = await fixture(t)
  let now = Date.parse('2026-12-22T16:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.method(Math, 'random', () => 0.5)
  t.mock.method(globalThis, 'fetch', async () => new Response('', { status: 429, headers: { 'Retry-After': '1200' } }))
  const source = new SourceCooldown(db, 'test-source', 'Test')
  const other = new SourceCooldown(db, 'test-other-source', 'Other')
  await assert.rejects(remote('https://example.com'), (error: Problem) => {
    assert.equal(error.retryAt, now + 20 * 60_000)
    assert.equal(source.fail(error).retryAt, error.retryAt! + 6250)
    return true
  })
  assert.throws(() => new SourceCooldown(db, 'test-source', 'Test').check(), /暂停请求/)
  assert.doesNotThrow(() => other.check())
  now += 20 * 60_000 + 6250
  assert.doesNotThrow(() => source.check())
  source.success()
  assert.equal(source.fail(new Error('connection failed')).retryAt, now + 18_750)
})

test('manual minute sync retries after a persistent provider pause and can be cancelled', async (t) => {
  const { db, quant } = await fixture(t)
  const params: SyncParams = { start: '2026-12-21', end: '2026-12-21', codes: [], kinds: ['minutes'] }
  let now = Date.parse('2026-12-22T16:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.method(Math, 'random', () => 0.5)
  const until = now + 60 * 60_000
  db.save('quant-fuyao-paused', { until })
  const sync = t.mock.method(quant.tasks as any, 'sync', async () => ({
    errors: [{ code: 'ALL', kind: 'minutes', message: 'Fuyao 数据源暂不可用，已暂停请求' }],
  }))
  const task = quant.tasks.create('sync', params)
  await new Promise<void>((resolve) => setImmediate(resolve))
  const pending = db.get('quant-sync', task.id)
  assert.equal(pending.status, 'partial')
  assert.equal(pending.retryAt, until + 37_500)
  now = pending.retryAt - 1
  await quant['tick']()
  assert.equal(sync.mock.callCount(), 1)
  now++
  sync.mock.mockImplementation(async () => ({ errors: [] }))
  await quant['tick']()
  await new Promise<void>((resolve) => setImmediate(resolve))
  assert.equal(sync.mock.callCount(), 2)
  assert.equal(db.get('quant-sync', task.id).status, 'completed')
  assert.equal(db.get('quant-sync', task.id).retryAt, null)
  sync.mock.mockImplementation(async () => { throw new Problem('上游服务返回 HTTP 429', 502) })
  const cancelled = quant.tasks.create('sync', params)
  await new Promise<void>((resolve) => setImmediate(resolve))
  const retryAt = db.get('quant-sync', cancelled.id).retryAt
  assert(retryAt > now)
  quant.tasks.cancel('sync', cancelled.id)
  now = retryAt + 1
  await quant['tick']()
  assert.equal(sync.mock.callCount(), 3)
  assert.equal(db.get('quant-sync', cancelled.id).status, 'cancelled')
})

test('startup restores the latest interrupted legacy source sync without replaying superseded tasks', async (t) => {
  const { db, quant } = await fixture(t)
  const now = Date.parse('2026-12-22T16:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.method(Math, 'random', () => 0.5)
  const params: SyncParams = { start: '2026-12-21', end: '2026-12-21', codes: [], kinds: ['minutes'] }
  const interrupted = { params, status: 'partial', result: { errors: [{ message: 'Fuyao 数据源暂不可用，已暂停请求' }] } }
  const obsolete = db.create('quant-sync', interrupted)
  const latest = db.create('quant-sync', interrupted)
  db.save('quant-fuyao-paused', { until: now + 86_400_000 })
  quant.tasks.start()
  const retryAt = db.get('quant-sync', latest.id).retryAt
  assert.equal(retryAt, now + 86_400_000 + 37_500)
  assert.equal(db.get('quant-sync', obsolete.id).retryAt, undefined)
  quant.tasks.start()
  assert.equal(db.get('quant-sync', latest.id).retryAt, retryAt)
})
test('daily sync fills the missing closed sessions on startup during a weekend or holiday', async (t) => {
  for (const restart of ['2026-12-19T20:00:00+08:00', '2026-12-21T11:00:00+08:00']) {
    await t.test(restart, async (t) => {
      const { db, quant } = await fixture(t)
      t.mock.method(Date, 'now', () => Date.parse(restart))
      t.mock.getter(quant.sources, 'configured', () => true)
      const calendar = { day: '2026-12-18', trading: ['2026-12-17', '2026-12-18'] }
      db.save('calendar', calendar)
      const loadCalendar = t.mock.method(quant.sources, 'calendar', async () => calendar)
      await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: '2026-12-17' }])
      db.save('quant-daily-sync', { codes: ['000001.SZ'], kinds: ['daily', 'financial'] })
      const attempts: SyncParams[] = []
      t.mock.method(quant.tasks as any, 'sync', async (params: SyncParams) => {
        attempts.push(params)
        return { errors: [] }
      })
      quant.start()
      for (let i = 0; i < 50 && !attempts.length; i++) await new Promise((resolve) => setTimeout(resolve, 10))
      assert.deepEqual(attempts, [{
        start: '2026-12-18', end: '2026-12-18', codes: ['000001.SZ'], kinds: ['daily', 'financial'],
      }])
      assert.equal(db.read('quant-daily-day')?.day, '2026-12-18')
      if (restart.startsWith('2026-12-19')) assert.equal(loadCalendar.mock.callCount(), 0)
      await quant['tick']()
      assert.equal(attempts.length, 1)
    })
  }
})

test('daily startup sync catches up before 18:00 and syncs the current trading day only at 18:00', async (t) => {
  const { app, db, quant } = await fixture(t)
  let now = Date.parse('2026-12-22T14:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.getter(quant.sources, 'configured', () => true)
  const calendar = { day: '2026-12-22', trading: ['2026-12-17', '2026-12-18', '2026-12-21', '2026-12-22'] }
  // The saved calendar predates the outage, so startup must obtain the missing sessions.
  db.save('calendar', { day: '2026-12-17', trading: ['2026-12-17'] })
  t.mock.method(quant.sources, 'calendar', async () => calendar)
  t.mock.method(quant.tail, 'capture', async () => ({ day: '2026-12-22', time: '14:00', rows: [] }))
  await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: '2026-12-17' }])
  const attempts: SyncParams[] = []
  t.mock.method(quant.tasks as any, 'sync', async (params: SyncParams) => {
    attempts.push(params)
    await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: params.end }])
    return { errors: [] }
  })
  const tick = async () => {
    await quant['tick']()
    for (let i = 0; i < 50 && quant.tasks.list('sync').some((row) => row.status === 'running'); i++)
      await new Promise((resolve) => setTimeout(resolve, 10))
  }
  await tick()
  assert.deepEqual(attempts, [{ start: '2026-12-18', end: '2026-12-21', codes: [], kinds: ['daily'] }])
  assert.equal((await app.inject('/api/quant/status')).json().data.dailySync.nextAt, '2026-12-22 18:00:00')
  await tick()
  assert.equal(attempts.length, 1)
  now = Date.parse('2026-12-22T18:00:00+08:00')
  await tick()
  assert.deepEqual(attempts[1], { start: '2026-12-22', end: '2026-12-22', codes: [], kinds: ['daily'] })
  assert.equal(attempts.length, 2)
})

test('daily startup check waits for a resumed task and skips already covered sessions', async (t) => {
  const { db, quant } = await fixture(t)
  t.mock.method(Date, 'now', () => Date.parse('2026-12-22T08:00:00+08:00'))
  t.mock.getter(quant.sources, 'configured', () => true)
  db.save('calendar', { day: '2026-12-21', trading: ['2026-12-18', '2026-12-21'] })
  await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: '2026-12-18' }])
  const previous = db.create('quant-sync', {
    params: { start: '2026-12-18', end: '2026-12-21', codes: [], kinds: ['daily'] }, status: 'running',
  })
  const create = t.mock.method(quant.tasks, 'create', () => { throw new Error('duplicate sync') })
  await quant['tick']()
  assert.equal(create.mock.callCount(), 0)
  await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: '2026-12-21' }])
  db.update('quant-sync', previous.id, { status: 'completed' })
  await quant['tick']()
  assert.equal(create.mock.callCount(), 0)
})
test('daily startup sync can use verified cached sessions until the trading calendar recovers', async (t) => {
  const { db, quant } = await fixture(t)
  t.mock.method(Date, 'now', () => Date.parse('2026-12-22T08:00:00+08:00'))
  t.mock.getter(quant.sources, 'configured', () => true)
  const cached = { day: '2026-12-18', trading: ['2026-12-18'] }
  db.save('calendar', cached)
  let calendarAvailable = false
  t.mock.method(quant.sources, 'calendar', async () => {
    if (!calendarAvailable) throw new Error('calendar temporarily unavailable')
    const calendar = { day: '2026-12-22', trading: ['2026-12-18', '2026-12-21', '2026-12-22'] }
    db.save('calendar', calendar)
    return calendar
  })
  await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: '2026-12-17' }])
  const attempts: SyncParams[] = []
  t.mock.method(quant.tasks as any, 'sync', async (params: SyncParams) => {
    attempts.push(params)
    await quant.repository.saveDaily([{ ...bar('000001.SZ', 2, 10), date: params.end }])
    return { errors: [] }
  })
  const tick = async () => {
    await quant['tick']()
    for (let i = 0; i < 50 && quant.tasks.list('sync').some((row) => row.status === 'running'); i++)
      await new Promise((resolve) => setTimeout(resolve, 10))
  }
  await tick()
  assert.deepEqual(attempts[0], { start: '2026-12-18', end: '2026-12-18', codes: [], kinds: ['daily'] })
  calendarAvailable = true
  await tick()
  assert.deepEqual(attempts[1], { start: '2026-12-19', end: '2026-12-21', codes: [], kinds: ['daily'] })
  assert.equal(attempts.length, 2)
})
test('adjacent daily dump ranges reuse existing history and missing cashflow valuations use disclosed data', async (t) => {
  const { quant } = await fixture(t)
  const repo = quant.repository
  await repo.saveCoverage('dump', 'all', makeDate(1), makeDate(5))
  await repo.saveCoverage('dump', 'all', makeDate(6), makeDate(9))
  assert.equal(await repo.contiguousCoverage('dump', 'all', makeDate(2), makeDate(9)), true)
  assert.equal(await repo.contiguousCoverage('dump', 'all', makeDate(2), makeDate(10)), false)
  const code = '000001.SZ'
  await repo.saveDaily([{ ...bar(code, 2, 10), pcf: null }, { ...bar(code, 3, 11), pcf: null }])
  await repo.run('INSERT INTO cashflows VALUES (?,?,?,?,?)', [code, '2024-09-30', makeDate(2), 1e9, 1e9])
  await repo.fillCashflowValuations(makeDate(2), makeDate(3))
  assert.deepEqual((await repo.daily(code, makeDate(2), makeDate(3))).map((row) => row.pcf), [null, 9])
})
test('nested strategies, factor comparisons, missing values and weighted ranks', () => {
  const row = (code: string, pe: number | null, ma5: number, ma20: number): FactorRow => ({
    code,
    name: code,
    date: makeDate(1),
    score: null,
    values: { pe, ma5, ma20, amount: 20, isSt: false },
  })
  const a = row('000001.SZ', 10, 12, 10),
    b = row('000002.SZ', null, 12, 10),
    c = row('000003.SZ', 9, 9, 10)
  const strategy = {
    ...defaultStrategy(),
    conditions: {
      logic: 'and' as const,
      conditions: [
        condition('pe', 'gte', 0),
        {
          logic: 'or' as const,
          conditions: [compareFactor('ma5', 'gt', 'ma20'), condition('pe', 'lt', 8)],
        },
      ],
    },
  }
  assert(matches(a, strategy.conditions))
  assert(!matches(b, strategy.conditions))
  assert(!matches(c, strategy.conditions))
  const ranked = select([a, b, c], {
    ...defaultStrategy(),
    weights: [{ factor: 'pe', weight: 100, direction: 'asc' }],
  })
  assert.deepEqual(
    ranked.map((r) => [r.code, r.score]),
    [
      ['000003.SZ', 100],
      ['000001.SZ', 0],
    ],
  )
})
test('risk-warning stocks are excluded independently of condition logic unless explicitly included', () => {
  const rows: FactorRow[] = [false, true, null].map((isSt, index) => ({
    code: `00000${index + 1}.SZ`,
    name: `Fixture ${index}`,
    date: makeDate(1),
    score: null,
    values: { isSt, pe: 10, amount: 20 },
  }))
  const strategy: StrategyDefinition = {
    ...defaultStrategy(),
    conditions: { logic: 'or', conditions: [condition('pe', 'lt', 20), condition('isSt', 'eq', true)] },
  }
  assert.deepEqual(select(rows, strategy).map((row) => row.code), [rows[0].code])
  assert.deepEqual(select(rows, { ...strategy, excludeSt: undefined }).map((row) => row.code), [rows[0].code])
  assert.equal(select(rows, { ...strategy, excludeSt: false }).length, 3)
})
test('daily presets produce a weighted score for every eligible result', () => {
  const row: FactorRow = {
    code: '000001.SZ',
    name: 'Fixture',
    date: makeDate(1),
    score: null,
    values: {
      isSt: false,
      breakout20: true,
      volumeRatio: 2.5,
      changePct: 10,
      kdjCross: true,
      kdjK: 20,
      bullishMa: true,
      close: 12,
      ma20: 10,
      return5: 6,
      return10: 15,
      return60: 20,
      bullishCandleDays: 4,
      bias6: 7,
      volume: 10000,
      volumeMa5: 6000,
      turnoverRate: 4,
      macdCross: true,
      macdBottomDivergence: true,
      dif: -0.2,
      rsi12: 35,
      amount: 20,
      pe: 8,
      pb: 0.8,
      roe: 16,
      profitGrowth: 10,
      dividendYield: 5,
      holderIncreases: 4,
      holderDeclinePeriods: 3,
    },
  }
  const overrides: Record<string, Record<string, number>> = {
    pullbackEngulf: { return5: -5 },
    bottomDivergenceReversal: { return60: -35 },
  }
  const daily = builtInStrategies.filter((strategy) => strategy.mode === 'daily')
  for (const strategy of daily) {
    assert.equal(strategy.weights.length, 2, strategy.name)
    const values = { ...row.values, ...overrides[strategy.name] }
    const selected = select([{ ...row, values }], strategy)[0]
    assert.equal(selected?.score, 100, strategy.name)
    assert.equal(select([{ ...row, values: { ...values, isSt: true } }], strategy).length, 0, strategy.name)
    assert.equal(select([{ ...row, values: { ...values, isSt: null } }], strategy).length, 0, strategy.name)
    assert.deepEqual(
      selected.scoreDetails,
      strategy.weights.map(({ factor, direction }) => ({
        factor,
        value: values[factor],
        direction,
        score: 100,
        weightPercent: 50,
        contribution: 50,
      })),
      strategy.name,
    )
  }
  const value = daily.find((strategy) => strategy.name === 'value')!
  const ranked = select(
    [{ ...row, code: '000002.SZ', values: { ...row.values, pe: 12, pb: 1.5 } }, row],
    value,
  )
  assert.deepEqual(
    ranked.map(({ code, score }) => [code, score]),
    [
      [row.code, 100],
      ['000002.SZ', 0],
    ],
  )
})
test('default closing selection excludes both ST and unverified risk status', () => {
  const values = {
    floatCap: 75,
    changePct: 3,
    openPct: 1,
    intradayRatio: 1.5,
    bullishMa: true,
    volumeTrend: true,
  }
  const strategy = tailStrategy()
  const row: FactorRow = { code: '000001.SZ', name: 'Fixture', date: makeDate(1), score: null, values }
  assert.equal(select([{ ...row, values: { ...values, isSt: false } }], strategy).length, 1)
  assert.equal(select([{ ...row, values: { ...values, isSt: true } }], strategy).length, 0)
  assert.equal(select([{ ...row, values: { ...values, isSt: null } }], strategy).length, 0)
})
test('MACD bullish divergence requires two confirmed price troughs without future bars', () => {
  const closes = [
    ...Array<number>(40).fill(100),
    96,
    90,
    84,
    78,
    72,
    70,
    73,
    78,
    84,
    88,
    ...Array.from({ length: 24 }, (_, i) => 87 - i),
    65,
    66,
  ]
  const unconfirmed = closes.slice(0, -1)
  assert.equal(
    dailyPatternFactors(
      unconfirmed,
      unconfirmed.map(() => false),
    ).macdBottomDivergence,
    false,
  )
  assert.equal(
    dailyPatternFactors(
      closes,
      closes.map(() => false),
    ).macdBottomDivergence,
    true,
  )
  assert.equal(dailyPatternFactors([10, 9, 8], [false, false, false]).macdBottomDivergence, null)
})
test('new daily pattern factors upgrade existing cached rows and shareholder streaks respect disclosures', async (t) => {
  const { quant } = await fixture(t)
  const repo = quant.repository
  const code = '000001.SZ'
  const closes = [10, 10.2, 10.3, 10.2, 10.1, 10.4, 10.5, 10.6, 10.7, 10.8, 10.8]
  const opens = [10.1, 10.4, 10.4, 10.1, 10, 10, 10.4, 10.5, 10.6, 10.7, 10.8]
  const bars = closes.map((close, i) => ({ ...bar(code, i + 1, close), open: opens[i] }))
  await repo.saveDaily(bars)
  const third = dailyFactors(bars.slice(0, 6)).values
  assert.equal(third.bullishCandleDays, 3)
  assert.equal(third.positiveDays, 1)
  assert.equal(dailyFactors(bars.slice(0, 5)).values.bias6, null)
  assert.equal(dailyFactors(bars).values.bullishCandleDays, 0)
  const seventh = dailyFactors(bars.slice(0, 10)).values
  assert.equal(seventh.bullishCandleDays, 7)
  const [cached] = await repo.read<{ factors: string }>('SELECT factors FROM daily WHERE code=? AND date=?', [
    code,
    makeDate(10),
  ])
  const legacy = JSON.parse(cached.factors)
  delete legacy.bullishCandleDays
  delete legacy.bias6
  delete legacy.macdBottomDivergence
  await repo.run('UPDATE daily SET factors=? WHERE code=? AND date=?', [
    JSON.stringify(legacy),
    code,
    makeDate(10),
  ])
  await repo.saveCounts(code, [
    { period: '2024-03-31', disclosed: '2024-04-15', holderCount: 10000, holderCountChange: null },
    { period: '2024-06-30', disclosed: '2024-07-15', holderCount: 9000, holderCountChange: -10 },
    { period: '2024-09-30', disclosed: makeDate(5), holderCount: 8000, holderCountChange: -11.11 },
    { period: '2024-12-31', disclosed: makeDate(10), holderCount: 9500, holderCountChange: 18.75 },
  ])
  const values = async (day: number) => (await repo.factorRows(makeDate(day), [code]))[0].values
  assert.equal((await values(5)).holderDeclinePeriods, 1)
  assert.equal((await values(6)).holderDeclinePeriods, 2)
  const upgraded = await values(10)
  assert.equal(upgraded.holderDeclinePeriods, 2)
  assert.equal((await values(11)).holderDeclinePeriods, 0)
  assert.equal(upgraded.bullishCandleDays, seventh.bullishCandleDays)
  assert.equal(upgraded.bias6, seventh.bias6)
  assert.equal(upgraded.macdBottomDivergence, seventh.macdBottomDivergence)
  assert.equal(upgraded.positiveDays, legacy.positiveDays)
})
test('score details explain normalized weights and the full eligible population ranking', () => {
  const rows: FactorRow[] = [
    { code: '000001.SZ', name: 'A', date: makeDate(1), values: { pe: 5, pb: 1, isSt: false }, score: null },
    {
      code: '000002.SZ',
      name: 'B',
      date: makeDate(1),
      values: { pe: 10, pb: 0.5, isSt: false },
      score: null,
    },
    { code: '000003.SZ', name: 'C', date: makeDate(1), values: { pe: 15, pb: 2, isSt: false }, score: null },
  ]
  const value = builtInStrategies.find((strategy) => strategy.name === 'value')!
  const ranked = select(rows, {
    ...value,
    weights: [
      { factor: 'pe', weight: 2, direction: 'asc' },
      { factor: 'pb', weight: 1, direction: 'asc' },
    ],
    limit: 1,
  })
  const first = ranked[0]
  assert.equal(first.code, rows[0].code)
  assert.equal(first.score, 83.33)
  assert.deepEqual(
    first.scoreDetails?.map(({ factor, value, score }) => [factor, value, score]),
    [
      ['pe', 5, 100],
      ['pb', 1, 50],
    ],
  )
  const details = first.scoreDetails!
  assert.equal(
    Math.round(details.reduce((total, item) => total + (item.contribution ?? 0), 0) * 100) / 100,
    first.score,
  )
  assert.ok(Math.abs(details.reduce((total, item) => total + (item.weightPercent ?? 0), 0) - 100) < 1e-8)
})
test('tail score details retain the weights actually used and verify legacy scores', () => {
  const values = { volumePriceScore: 80, trendScore: 50, closingTrendScore: 100, volumeScore: 60 }
  const weights = { volumePrice: 10, trend: 20, intraday: 30, volume: 10 }
  const original = tailScoreBreakdown(values, defaultTailConfig.weights)
  assert.equal(original.score, 73.5)
  assert.deepEqual(
    original.details.map((detail) => detail.weightPercent),
    [30, 25, 25, 20],
  )
  assert.deepEqual(
    original.details.map((detail) => detail.contribution),
    [24, 12.5, 25, 12],
  )
  const changed = tailScoreBreakdown(values, weights)
  assert.equal(changed.score, 77.14)
  const stored: TailResult = {
    date: makeDate(1),
    time: '14:30',
    final: false,
    universe: 1,
    candidates: 1,
    evaluated: 1,
    coverage: 1,
    source: 'fixture',
    rows: [{ code: '000001.SZ', name: 'Fixture', date: makeDate(1), values, score: original.score }],
  }
  const recovered = restoreTailScoreDetails(stored, weights).rows[0]
  assert.equal(recovered.scoreWeightSource, 'matched-config')
  assert.deepEqual(recovered.scoreDetails, original.details)
  assert.equal(stored.rows[0].scoreDetails, undefined)
  const archived = restoreTailScoreDetails(
    {
      ...stored,
      scoreWeights: weights,
      rows: [{ ...stored.rows[0], score: changed.score }],
    },
    defaultTailConfig.weights,
  ).rows[0]
  assert.deepEqual(archived.scoreDetails, changed.details)
  assert.equal(archived.scoreWeightSource, undefined)
  const unmatched = restoreTailScoreDetails(
    {
      ...stored,
      rows: [{ ...stored.rows[0], score: 1 }],
    },
    weights,
  ).rows[0]
  assert.equal(unmatched.score, 1)
  assert.equal(unmatched.scoreWeightSource, 'unavailable')
  assert.deepEqual(
    unmatched.scoreDetails?.map(({ score, weightPercent, contribution }) => [
      score,
      weightPercent,
      contribution,
    ]),
    [
      [80, null, null],
      [50, null, null],
      [100, null, null],
      [60, null, null],
    ],
  )
})
test('quant warehouse, strategy persistence, dated fundamentals and T+1 backtest', async (t) => {
  const { app, quant } = await fixture(t),
    code = '000001.SZ'
  await quant.repository.saveMeta(
    [
      {
        code,
        name: 'Fixture',
        market: 'SZ',
        industry: 'Bank',
        listed: '2000-01-01',
      },
    ],
    makeDate(1),
  )
  await quant.repository.saveDaily(Array.from({ length: 35 }, (_, i) => bar(code, i + 1, 10 + i * 0.02)))
  await quant.repository.saveFundamentals(code, [
    { period: '2024-12-31', disclosed: makeDate(30), values: { roe: 15 } },
  ])
  assert.equal((await quant.repository.factorRows(makeDate(30)))[0].values.roe, undefined)
  assert.equal((await quant.repository.factorRows(makeDate(31)))[0].values.roe, 15)
  const fields = ['roe', 'isSt', 'pe', 'marketCap', 'changePct', 'amount', 'close', 'industry']
  const valuesFor = async (day: number, fields: string[], selectedOnly: boolean) =>
    (await quant.repository.factorRows(makeDate(day), [code], fields, selectedOnly))[0].values
  for (const day of [30, 31]) {
    const full = await valuesFor(day, fields, false)
    const selected = await valuesFor(day, fields, true)
    for (const key of fields) assert.equal(selected[key], full[key], key)
    assert.equal(selected.ma20, undefined)
    const rolling = await valuesFor(day, [...fields, 'ma20'], true)
    assert.equal(rolling.ma20, full.ma20)
  }
  const strategy = {
    ...defaultStrategy(),
    name: 'Quality',
    conditions: {
      logic: 'and' as const,
      conditions: [condition('roe', 'gte', 12)],
    },
    codes: [code],
  }
  const result = await app.inject({
    method: 'POST',
    url: '/api/quant/strategies',
    payload: strategy,
  })
  assert.equal(result.statusCode, 200)
  assert.equal((await app.inject('/api/quant/strategies')).json().data.saved.length, 1)
  const screen = await app.inject({
    method: 'POST',
    url: '/api/quant/screen',
    payload: { strategy, date: makeDate(31) },
  })
  assert.equal(screen.statusCode, 200)
  assert.equal(screen.json().data.rows[0].code, code)
  const params: BacktestParams = {
    strategy,
    start: makeDate(29),
    end: makeDate(35),
    initialCash: 100000,
    benchmark: '000300.SH',
    rebalanceDays: 1,
    holdingDays: 2,
    maxPositions: 1,
    allocation: 'equal',
    commission: 0.03,
    stampDuty: 0.05,
    slippage: 0,
    stopLoss: 0,
    takeProfit: 0,
    maxWeight: 100,
  }
  const backtest = await new Backtest(quant.repository, quant.tail).run(
    params,
    new AbortController().signal,
    () => {},
  )
  assert.equal(backtest.trades[0].side, 'buy')
  assert.equal(backtest.trades[0].date, makeDate(32))
  assert(backtest.trades.every((trade) => trade.shares > 0 && trade.fee > 0))
  const firstSell = backtest.trades.find((trade) => trade.side === 'sell')
  assert(firstSell && firstSell.date > backtest.trades[0].date)
  assert.equal(backtest.equity.length, 7)
})
test('missing valuations use only financial statements available on the evaluation date', async (t) => {
  const { quant } = await fixture(t)
  const code = '000001.SZ'
  await quant.repository.saveDaily(
    [1, 2, 3].map((day) => ({
      ...bar(code, day, 10),
      marketCap: 10,
      pe: null,
      pb: null,
      ps: null,
      pcf: null,
    })),
  )
  await quant.repository.saveFundamentals(code, [
    {
      period: '2024-12-31',
      disclosed: makeDate(2),
      values: { ttmProfit: 1e8, equity: 5e8, ttmRevenue: 2e8 },
    },
  ])
  await quant.repository.saveCashflows([
    { code, period: '2024-12-31', disclosed: makeDate(2), netCash: -1e8 },
  ])
  await quant.repository.recalculateCashflows()
  const before = (await quant.repository.factorRows(makeDate(2)))[0].values
  const after = (await quant.repository.factorRows(makeDate(3)))[0].values
  assert.deepEqual([before.pe, before.pb, before.ps, before.pcf], [null, null, null, null])
  assert.deepEqual([after.pe, after.pb, after.ps, after.pcf], [10, 2, 5, -10])
})
test('backtest credits cash dividends without creating fractional stock holdings', async (t) => {
  const { quant } = await fixture(t)
  const code = '000001.SZ'
  const bars = [
    bar(code, 1, 10),
    bar(code, 2, 10),
    { ...bar(code, 3, 9), adjusted: 10, prevClose: 9 },
    { ...bar(code, 4, 9), adjusted: 10, prevClose: 9 },
  ]
  await quant.repository.saveDaily(bars)
  await quant.repository.saveDividends(code, [{ day: makeDate(3), dividend: 1 }])
  const result = await new Backtest(quant.repository, quant.tail).run(
    {
      strategy: { ...defaultStrategy(), name: 'dividend', codes: [code] },
      start: makeDate(1),
      end: makeDate(4),
      initialCash: 10000,
      benchmark: '000300.SH',
      rebalanceDays: 2,
      holdingDays: 2,
      maxPositions: 1,
      allocation: 'equal',
      commission: 0,
      stampDuty: 0,
      slippage: 0,
      stopLoss: 0,
      takeProfit: 0,
      maxWeight: 100,
    },
    new AbortController().signal,
    () => {},
  )
  const buy = result.trades.find((trade) => trade.side === 'buy')!
  const sell = result.trades.find((trade) => trade.side === 'sell')!
  assert(buy.date < sell.date)
  assert.equal(sell.shares, buy.shares)
  assert(Number.isInteger(sell.shares))
  assert(result.equity[2].value > result.equity[1].value - 20)
  // A new lot opens on the sale date. Include its marked P&L, as well as the dividend on the original lot.
  const reopened=result.trades.at(-1)!
  assert.equal(reopened.side,'buy')
  assert.equal(result.attribution!.stocks[0].profit,Number((sell.profit! + result.holdings[0].value-reopened.price*reopened.shares-reopened.fee).toFixed(2)))
  assert.equal(result.attribution!.stocks[0].profit,Number((result.equity.at(-1)!.value-10000).toFixed(2)))
  assert.equal(result.attribution!.timing,null)
  assert.equal(result.attribution!.fees,buy.fee+sell.fee+reopened.fee)
})
test('backtest uses the revised main-board risk warning limit on its effective date', async (t) => {
  const { quant } = await fixture(t),
    code = '600001.SH'
  const days = ['2026-07-02', '2026-07-03', '2026-07-06', '2026-07-07']
  await quant.repository.saveDaily(
    days.map((date, index) => ({
      ...bar(code, index + 1, 10.6),
      date,
      prevClose: 10,
      open: 10.6,
      high: 10.7,
      low: 10.5,
      isSt: true,
    })),
  )
  const result = await new Backtest(quant.repository, quant.tail).run(
    {
      strategy: { ...defaultStrategy(), codes: [code], excludeSt: false },
      start: days[0],
      end: days.at(-1)!,
      initialCash: 10000,
      benchmark: '000300.SH',
      rebalanceDays: 1,
      holdingDays: 3,
      maxPositions: 1,
      allocation: 'equal',
      commission: 0.03,
      stampDuty: 0.05,
      slippage: 0,
      stopLoss: 0,
      takeProfit: 0,
      maxWeight: 100,
    },
    new AbortController().signal,
    () => {},
  )
  assert.equal(result.trades.find((trade) => trade.side === 'buy')?.date, '2026-07-06')
})
test('backtest fills STAR market orders in single shares and reconciles displayed cash and prices', async (t) => {
  const { quant } = await fixture(t),
    code = '688001.SH'
  const bars = Array.from({ length: 4 }, (_, i) => bar(code, i + 1, 10 + i * 0.1))
  await quant.repository.saveDaily(bars)
  const initialCash = 10000
  const result = await new Backtest(quant.repository, quant.tail).run(
    {
      strategy: { ...defaultStrategy(), codes: [code] },
      start: makeDate(1),
      end: makeDate(4),
      initialCash,
      benchmark: '000300.SH',
      rebalanceDays: 2,
      holdingDays: 2,
      maxPositions: 1,
      allocation: 'equal',
      commission: 0.03,
      stampDuty: 0.05,
      slippage: 0.13,
      stopLoss: 0,
      takeProfit: 0,
      maxWeight: 100,
    },
    new AbortController().signal,
    () => {},
  )
  const buy = result.trades.find((row) => row.side === 'buy')!
  assert(buy.shares >= 200 && buy.shares % 200 !== 0)
  let cash = initialCash,
    shares = 0
  for (const day of result.equity) {
    for (const trade of result.trades.filter((row) => row.date === day.date)) {
      cash +=
        trade.side === 'buy'
          ? -trade.price * trade.shares - trade.fee
          : trade.price * trade.shares - trade.fee
      shares += trade.side === 'buy' ? trade.shares : -trade.shares
    }
    const close = bars.find((row) => row.date === day.date)!.close
    assert.equal(Math.round((cash + shares * close) * 100) / 100, day.value)
  }
})
function minutes(code: string, day: string, base: number, volume: number): MinuteBar[] {
  const times: number[] = []
  for (let minute = 9 * 60 + 35; minute <= 11 * 60 + 30; minute += 5) times.push(minute)
  for (let minute = 13 * 60 + 5; minute <= 15 * 60; minute += 5) times.push(minute)
  return times.map((minute, index) => ({
    code,
    date: day,
    time: String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0'),
    price: base * (1 + index * 0.0005),
    volume,
    amount: base * volume,
  }))
}
test('14:30 selection uses only the completed minute window and returns at most five stocks', async (t) => {
  const { app, quant } = await fixture(t)
  const day = makeDate(36)
  for (let i = 1; i <= 7; i++) {
    const code = String(i).padStart(6, '0') + '.SZ'
    await quant.repository.saveMeta(
      [{ code, name: 'Stock ' + i, market: 'SZ', industry: 'Test' }],
      makeDate(1),
    )
    const history = Array.from({ length: 35 }, (_, index) => bar(code, index + 1, 10 + index * 0.02))
    const prior = history.at(-1)!
    await quant.repository.saveDaily([
      ...history,
      {
        ...bar(code, 36, prior.close * 1.09, 18000),
        isSt: i === 1 ? true : i === 2 ? null : false,
        open: prior.close * 1.01,
        prevClose: prior.close,
      },
    ])
    for (let n = 31; n <= 35; n++) await quant.repository.saveMinutes(minutes(code, makeDate(n), 10, 100))
    const bars = minutes(code, day, prior.close * 1.009, 150)
    const cutoff = bars.findIndex((r) => r.time === '14:30')
    bars[cutoff].price = prior.close * 1.03
    for (let n = cutoff + 1; n < bars.length; n++) bars[n].price = prior.close * 1.09
    await quant.repository.saveMinutes(bars)
  }
  const result = await app.inject({
    method: 'POST',
    url: '/api/quant/tail/run',
    payload: { date: day },
  })
  assert.equal(result.statusCode, 200, result.body)
  const body = result.json().data
  assert.equal(body.time, '14:30')
  assert.equal(body.rows.length, 5)
  assert(body.rows.every((row: FactorRow) => row.values.isSt === false))
  assert(!body.rows.some((row: FactorRow) => ['000001.SZ', '000002.SZ'].includes(row.code)))
  assert(
    body.rows.every(
      (row: FactorRow) => Number(row.values.changePct) >= 2 && Number(row.values.changePct) <= 5,
    ),
  )
  await quant.repository.saveTail({
    ...body,
    rows: [
      ...body.rows,
      {
        ...body.rows[0],
        code: '000001.SZ',
        name: '*ST Fixture',
        values: { ...body.rows[0].values, isSt: false },
      },
    ],
  })
  const history = await app.inject('/api/quant/tail?date=' + day)
  assert.equal(history.json().data.latest.rows.length, 5)
  assert(!history.json().data.latest.rows.some((row: FactorRow) => row.code === '000001.SZ'))
  const selected = body.rows[0] as FactorRow
  const price = Number(selected.values.close)
  const other = body.rows[1].code
  await quant.repository.saveDaily([
    ...[37, 38, 39, 40, 41].map((n) => bar(other, n, 10)),
    bar(selected.code, 37, price * 1.02),
    bar(selected.code, 39, price * 1.07),
    bar(selected.code, 41, price * 1.11),
  ])
  const followup = (await app.inject('/api/quant/tail?date=' + day)).json().data
  const performance = followup.returns.find((row: { code: string }) => row.code === selected.code)
  assert.equal(performance.name, selected.name)
  assert.deepEqual(
    [performance.return1, performance.return3, performance.return5].map(Math.round),
    [2, 7, 11],
  )
  assert.equal(followup.previousDate, makeDate(35))
  assert.equal(followup.nextDate, makeDate(37))
})
test('holder aggregation and short-term trading plan workflow use persisted records', async (t) => {
  const { app, quant } = await fixture(t),
    code = '000001.SZ',
    period = '2024-12-31'
  await quant.repository.saveMeta([{ code, name: 'Fixture', market: 'SZ', industry: 'Bank' }], makeDate(1))
  await quant.repository.saveDaily(
    Array.from({ length: 30 }, (_, i) => bar(code, i + 1, 10 + i * 0.02, i === 29 ? 20000 : 10000)),
  )
  await quant.repository.saveOwners(code, period, makeDate(2), [
    {
      code,
      name: 'Fixture',
      holder: 'Fund A',
      type: 'fund',
      period,
      disclosed: makeDate(2),
      shares: 100000,
      ratio: 2,
      marketValue: 0.01,
      change: 100,
      rank: 1,
      status: 'increase',
    },
  ])
  const response = await app.inject('/api/quant/holders?type=fund')
  assert.equal(response.statusCode, 200)
  assert.equal(response.json().data.holders[0].name, 'Fund A')
  const detail = await app.inject('/api/quant/holders/detail?name=Fund%20A')
  assert.equal(detail.json().data.records.length, 1)
  await quant.repository.saveMeta(
    [{ code: '000004.SZ', name: 'Risk Fixture', market: 'SZ', industry: 'Bank' }],
    makeDate(1),
  )
  await quant.repository.saveDaily([{ ...bar('000004.SZ', 30, 10), isSt: true }])
  t.mock.method(quant.sources, 'insights', async () => ({
    limitPools: {
      limitUp: [
        { code: '000001', name: 'Fixture', industry: 'Bank', detail: '1' },
        { code: '000002', name: 'B', industry: 'Bank', detail: '1' },
        { code: '000003', name: 'C', industry: 'Bank', detail: '2' },
        { code: '000004', name: 'Risk Fixture', industry: 'Bank', detail: '1' },
        { code: '000005', name: '*ST Fixture', industry: 'Bank', detail: '1' },
      ],
      limitDown: [],
      broken: [],
    },
    popularityRank: [
      { code: 'SZ000001', name: 'Fixture' },
      { code: 'SZ000005', name: '*ST Fixture' },
    ],
    dragonTiger: [
      { code: '000001', name: 'Fixture' },
      { code: '000004', name: 'Risk Fixture' },
    ],
    industrySectors: [],
    stale: false,
  }))
  const short = await app.inject('/api/quant/short')
  assert.equal(short.statusCode, 200, short.body)
  assert.equal(short.json().data.emotion.limitUp, 3)
  assert.deepEqual(
    short.json().data.ladder.map((row: { code: string }) => row.code),
    ['000001', '000002', '000003'],
  )
  assert.equal(short.json().data.popularity.length, 1)
  assert.equal(short.json().data.dragonTiger.length, 1)
  t.mock.method(quant.sources, 'auction', async (codes: string[]) =>
    codes.map((thscode) => ({
      thscode,
      name: thscode === '000005.SZ' ? '*ST Fixture' : 'Fixture',
    })),
  )
  const auction = await app.inject({
    method: 'POST',
    url: '/api/quant/short/auction',
    payload: { codes: [code, '000004.SZ', '000005.SZ'] },
  })
  assert.equal(auction.statusCode, 200)
  assert.deepEqual(
    auction.json().data.map((row: { thscode: string }) => row.thscode),
    [code],
  )
  const plan = await app.inject({
    method: 'POST',
    url: '/api/quant/short/plans',
    payload: {
      code,
      name: 'Fixture',
      entry: 10,
      stopLoss: 9,
      takeProfit: 11,
      weight: 20,
      holdingDays: 3,
      notes: '',
      status: 'planned',
    },
  })
  assert.equal(plan.statusCode, 200)
  assert.equal((await app.inject('/api/quant/short/plans')).json().data.length, 1)
})
test('Parquet import uses split-adjusted daily data and caches factors without erasing price rows', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-dump-')),
    repo = new QuantRepository(root)
  t.after(async () => {
    await repo.close()
    rmSync(root, { recursive: true, force: true })
  })
  const raw = join(root, 'prices.parquet'),
    actions = join(root, 'actions.parquet')
  await repo.run(`COPY(SELECT '000001.SZ' thscode,'CNY' currency,'1d' AS "interval",'none' adjusted,epoch_ms(TIMESTAMP '2025-01-02') date_ms,10 open_price,11 high_price,10 low_price,10 close_price,100 volume,1000 turnover
  UNION ALL SELECT '000001.SZ','CNY','1d','none',epoch_ms(TIMESTAMP '2025-01-03'),5,5,5,5,200,1000) TO '${raw}' (FORMAT PARQUET)`)
  await repo.run(
    `COPY(SELECT '000001.SZ' thscode,'CNY' currency,epoch_ms(TIMESTAMP '2025-01-03') ex_date_ms,0 dividend_per_share,1 per_share_bonus,0 allotment_ratio,0 allotment_price) TO '${actions}' (FORMAT PARQUET)`,
  )
  assert.equal(await repo.importMarketDump(raw, actions, makeDate(1), makeDate(4)), 2)
  assert.equal((await repo.daily('000001.SZ', makeDate(1), makeDate(4)))[1].adjusted, 10)
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.close, 5)
  assert.equal((await repo.daily('000001.SZ', makeDate(1), makeDate(4)))[1].close, 5)
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.changePct, 0)
  await repo.saveValuations(
    [
      {
        code: '000001.SZ',
        date: makeDate(3),
        close: 5,
        prevClose: null,
        turnoverRate: null,
        pe: 9,
        pb: 1,
        ps: 2,
        pcf: null,
        floatCap: 60,
        marketCap: 90,
        isSt: null,
        tradable: null,
      },
    ],
    'Eastmoney',
  )
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.floatCap, 60)
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.marketCap, 90)
  await repo.saveCashflows([
    {
      code: '000001.SZ',
      period: '2024-12-31',
      disclosed: makeDate(2),
      netCash: 1e9,
    },
  ])
  await repo.recalculateCashflows()
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.pcf, 9)
  await repo.saveHistoricalIndustries([
    {
      code: '000001.SZ',
      day: makeDate(1),
      industry: '银行',
      validUntil: makeDate(2),
      source: 'official snapshot',
    },
  ])
  assert.equal((await repo.factorRows(makeDate(2)))[0].values.csrcIndustry, '银行')
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.csrcIndustry, null)
  await repo.saveMarketFundamentals([
    {
      code: '000001.SZ',
      period: '2023-12-31',
      disclosed: '2024-04-30',
      values: { cumulativeProfit: -5, equity: -10 },
    },
    {
      code: '000001.SZ',
      period: '2024-12-31',
      disclosed: makeDate(2),
      values: { cumulativeProfit: -20, equity: -10, roe: 200 },
    },
  ])
  await repo.recalculateFinancials()
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.roe, null)
  await repo.saveCoverage('corporate-actions', 'all', makeDate(3), makeDate(3))
  assert.equal((await repo.factorRows(makeDate(3)))[0].values.dividendYield, 0)
  assert.equal((await repo.daily('000001.SZ', makeDate(1), makeDate(4)))[1].adjusted, 10)
  const minute = {
    code: '000001.SZ',
    date: makeDate(3),
    price: 5,
    amount: 500,
    volume: 100,
  }
  await repo.saveMinutes([
    { ...minute, time: '09:36' },
    { ...minute, time: '09:40' },
  ])
  await repo.saveHistoricalMinutes([
    { ...minute, time: '09:35' },
    { ...minute, time: '09:40' },
  ])
  const historical = await repo.minuteBars(makeDate(3), '10:00', minute.code)
  assert.deepEqual(
    historical.map((row) => row.time),
    ['09:35', '09:40'],
  )
  assert.equal((await repo.minuteTotals(makeDate(3)))[0].volume, 200)
  assert.equal((await repo.historicalMinuteCoverage(makeDate(3), makeDate(3))).get(minute.code)?.complete, 1)
  await repo.saveTailMinutes('14:30', [
    { ...minute, time: '09:35' },
    { ...minute, time: '09:40' },
  ])
  assert.deepEqual(
    (await repo.tailMinuteBars(makeDate(3), '14:30', minute.code)).map((row) => row.time),
    ['09:35', '09:40'],
  )
})

test('historical capital valuations use the effective date and prior public disclosures', async (t) => {
  const { quant } = await fixture(t)
  const repo = quant.repository,
    code = '600001.SH'
  await repo.saveDaily(
    Array.from({ length: 4 }, (_, i) => ({
      ...bar(code, i + 1, 10),
      pe: null,
      pb: null,
      ps: null,
      pcf: null,
      floatCap: null,
      marketCap: null,
      turnoverRate: null,
    })),
  )
  await repo.saveCapitalHistory([
    {
      code,
      day: '2024-12-20',
      disclosed: '2024-12-21',
      totalShares: 1e8,
      floatShares: 5e7,
    },
    {
      code,
      day: makeDate(2),
      disclosed: makeDate(3),
      totalShares: 2e8,
      floatShares: 1e8,
    },
    {
      code,
      day: makeDate(3),
      disclosed: makeDate(1),
      totalShares: 3e8,
      floatShares: 1.5e8,
    },
  ])
  await repo.saveFundamentals(code, [
    {
      period: '2024-09-30',
      disclosed: '2024-10-25',
      values: { ttmProfit: 1e8, equity: 5e8, ttmRevenue: 2e8 },
    },
  ])
  const coverage = await repo.reconstructCapitalValuations([code], makeDate(1), makeDate(4))
  assert.equal(coverage.get(code)?.complete, 4)
  const bars = await repo.daily(code, makeDate(1), makeDate(4))
  assert.deepEqual(
    bars.map((row) => row.marketCap),
    [10, 10, 30, 30],
  )
  assert.deepEqual(
    bars.map((row) => row.floatCap),
    [5, 5, 15, 15],
  )
  assert.deepEqual(
    bars.map((row) => row.pe),
    [10, 10, 30, 30],
  )
  assert.equal(bars[0].pb, 2)
  assert.equal(bars[0].turnoverRate, 0.02)
})

test('asynchronous backtests persist report details outside the business record', async (t) => {
  const { app, quant, db } = await fixture(t)
  const code = '000001.SZ'
  await quant.repository.saveDaily(Array.from({ length: 5 }, (_, i) => bar(code, i + 1, 10 + i * 0.02)))
  quant.tasks.start()
  const params: BacktestParams = {
    strategy: {
      ...defaultStrategy(),
      name: 'test',
      conditions: { logic: 'and', conditions: [condition('pe', 'gt', 0)] },
    },
    start: makeDate(1),
    end: makeDate(5),
    initialCash: 100000,
    benchmark: '000300.SH',
    rebalanceDays: 1,
    holdingDays: 2,
    maxPositions: 1,
    allocation: 'equal',
    commission: 0.03,
    stampDuty: 0.05,
    slippage: 0,
    stopLoss: 0,
    takeProfit: 0,
    maxWeight: 100,
  }
  const created = await app.inject({
    method: 'POST',
    url: '/api/quant/backtest',
    payload: params,
  })
  assert.equal(created.statusCode, 200, created.body)
  const id = created.json().data.id
  let row
  for (let i = 0; i < 50; i++) {
    row = (await app.inject('/api/quant/backtest/' + id)).json().data
    if (row.status === 'completed' || row.status === 'failed') break
    await new Promise((resolve) => setTimeout(resolve, 20))
  }
  assert.equal(row.status, 'completed')
  assert(row.result.equity.length)
  assert.equal(row.incompleteDays, row.result.missingDates.length)
  assert.equal(db.get('quant-backtest', id).result, undefined)
  assert.equal((await app.inject({ method: 'DELETE', url: '/api/quant/backtest/' + id })).statusCode, 200)
  assert.equal(await quant.repository.backtestResult(id), null)
})

test('scheduler starts closing selection at 14:30 without a page request', async (t) => {
  const { quant } = await fixture(t)
  const now = '2026-12-17T14:30:00+08:00'
  t.mock.method(Date, 'now', () => Date.parse(now))
  t.mock.getter(quant.sources, 'configured', () => true)
  t.mock.method(quant.sources, 'calendar', async () => ({
    day: '2026-12-17',
    trading: ['2026-12-17'],
  }))
  t.mock.method(quant.tail, 'capture', async () => ({
    day: '2026-12-17',
    time: '14:30',
    rows: [],
  }))
  let called = false
  t.mock.method(
    quant.tail,
    'run',
    async (final: boolean, snapshot?: { day: string; time: string; rows: unknown[] }) => {
      assert.equal(final, false)
      assert.equal(snapshot?.time, '14:30')
      called = true
      return {
        date: '2026-12-17',
        time: '14:30',
        final: false,
        universe: 0,
        candidates: 0,
        evaluated: 0,
        rows: [],
        coverage: 0,
        source: 'fixture',
      }
    },
  )
  quant.start()
  for (let i = 0; i < 50 && !called; i++) await new Promise((resolve) => setTimeout(resolve, 10))
  assert(called)
})

test('scheduler recovers a delayed close and retries incomplete selections using the saved closing snapshot', async (t) => {
  const { quant, db } = await fixture(t)
  const day = '2026-12-22'
  let now = Date.parse(day + 'T15:00:00+08:00')
  t.mock.method(Date, 'now', () => now)
  t.mock.method(Math, 'random', () => 0.5)
  t.mock.getter(quant.sources, 'configured', () => true)
  db.save('calendar', { day: '2026-12-21', trading: ['2026-12-21'], futureTrading: [day], through: day })
  const calendar = t.mock.method(quant.sources, 'calendar', async () => { throw new Error('calendar source unavailable') })
  const capture = t.mock.method(quant.tail, 'capture', async () => {
    if (now < Date.parse(day + 'T15:20:00+08:00')) throw new Problem('HTTP 429', 502, Date.parse(day + 'T15:20:00+08:00'))
    const snapshot = { day, time: '15:00', rows: [{ thscode: '000001.SZ' }] }
    db.save('quant-quote-snapshot', { date: day, time: snapshot.time, rows: snapshot.rows })
    return snapshot
  })
  let evaluated = 0
  const run = t.mock.method(quant.tail, 'run', async () => ({
    date: day, time: '15:00', final: true, universe: 1, candidates: 1, evaluated,
    rows: [], coverage: 1, source: 'fixture',
  }))
  await assert.rejects(quant['tick'](), /HTTP 429/)
  now += 19 * 60_000
  await quant['tick']()
  assert.equal(capture.mock.callCount(), 1)
  now += 60_000
  await quant['tick']()
  assert.equal(run.mock.callCount(), 1)
  assert.equal(db.read('quant-close-day'), undefined)
  now = db.read('quant-market-retry')!.retryAt
  evaluated = 1
  await quant['tick']()
  assert.equal(capture.mock.callCount(), 2)
  assert.equal(run.mock.callCount(), 2)
  assert.equal(db.read('quant-close-day')?.day, day)
  assert.equal(calendar.mock.callCount(), 0)
})

test('natural-language strategies are validated and only persisted after explicit save', async (t) => {
  const { app, models } = await fixture(t)
  const strategy = {
    ...defaultStrategy(),
    name: 'Quality stocks',
    description: 'Select stocks with ROE above 15% and price above MA20.',
    conditions: { logic: 'and' as const, conditions: [condition('roe', 'gt', 15), compareFactor('close', 'gt', 'ma20')] },
  }
  const generate = t.mock.method(models, 'run', async () => ({
    content: '```json\n' + JSON.stringify(strategy) + '\n```',
    tokens: 50,
  }))
  const parse = () => app.inject({ method: 'POST', url: '/api/quant/strategies/parse', payload: { text: 'ROE > 15%, price above MA20' } })
  const preview = await parse()
  assert.equal(preview.statusCode, 200, preview.body)
  assert.deepEqual(preview.json().data, strategy)
  assert.equal((await app.inject('/api/quant/strategies')).json().data.saved.length, 0)
  const saved = await app.inject({ method: 'POST', url: '/api/quant/strategies', payload: preview.json().data })
  assert.equal(saved.statusCode, 200)
  assert.equal((await app.inject('/api/quant/strategies')).json().data.saved[0].strategy.description, strategy.description)
  generate.mock.mockImplementation(async () => ({
    content: JSON.stringify({ ...strategy, conditions: { logic: 'and', conditions: [condition('invented', 'gt', 1)] } }),
    tokens: 50,
  }))
  assert.equal((await parse()).statusCode, 422)
  generate.mock.mockImplementation(async () => ({ content: '{"error":"Unavailable factor"}', tokens: 10 }))
  assert.equal((await parse()).statusCode, 422)
  generate.mock.mockImplementation(async () => ({
    content: JSON.stringify({ ...strategy, conditions: { logic: 'and', conditions: [{ logic: 'and', conditions: [] }] } }),
    tokens: 50,
  }))
  assert.equal((await parse()).statusCode, 422)
  let attempts = 0
  generate.mock.mockImplementation(async () => ({
    content: ++attempts === 1
      ? JSON.stringify({ ...strategy, conditions: { logic: 'and', conditions: [condition('roe', 'between', 15)] } })
      : JSON.stringify(strategy),
    tokens: 50,
  }))
  const corrected = await parse()
  assert.equal(corrected.statusCode, 200, corrected.body)
  assert.deepEqual(corrected.json().data, strategy)
  assert.equal(attempts, 2)
  assert.equal((await app.inject('/api/quant/strategies')).json().data.saved.length, 1)
})

test('tail replay confirms risk exits at close and uses the next sellable adjusted open', () => {
  const code = '000001.SZ'
  const entry = { ...bar(code, 1, 10), adjusted: 100 }
  const daily = (day: number, close: number, open: number, prevClose: number) =>
    ({ ...bar(code, day, close), adjusted: close * 10, open, prevClose })
  const loss = [
    daily(2, 9.8, 10, 10),
    daily(3, 9.9, 9.7, 9.8),
    daily(4, 10.1, 10, 9.9),
    daily(5, 10.2, 10.1, 10.1),
    daily(6, 10.3, 10.2, 10.2),
  ]
  const rules = { exitStopLoss: 1, exitTakeProfit: 7 }
  const rounded = (values: (number|null)[]) => values.map((value) => value == null ? null : Math.round(value * 100) / 100)
  assert.deepEqual(rounded(tailRiskAdjustedReturns(entry, loss, [-2, 1, 3], rules)), [-2, -3, -3])
  const profit = [daily(2, 10.8, 10.1, 10), daily(3, 10.9, 10.5, 10.8),
    daily(4, 11, 10.9, 10.9), daily(5, 11.1, 11, 11), daily(6, 11.2, 11.1, 11.1)]
  assert.deepEqual(rounded(tailRiskAdjustedReturns(entry, profit, [8, 10, 12], rules)), [8, 5, 5])
  const locked = [daily(2, 9.5, 9.8, 10), daily(3, 8.55, 8.55, 9.5),
    daily(4, 9, 8.8, 8.55), daily(5, 9.1, 9, 9), daily(6, 9.2, 9.1, 9.1)]
  assert.deepEqual(rounded(tailRiskAdjustedReturns(entry, locked, [-5, -10, -8], rules)), [-5, -12, -12])
  assert.deepEqual(rounded(tailRiskAdjustedReturns(entry, [loss[0], undefined, ...loss.slice(2)], [-2, 1, 3], rules)),
    [-2, null, null])
  assert.deepEqual(tailRiskAdjustedReturns(entry, loss, [-2, 1, 3], { exitStopLoss: null, exitTakeProfit: null }), [-2, 1, 3])
})

test('tail performance uses archived daily selections, adjusted closes, independent horizons and rolling windows', async (t) => {
  const { app, quant, db } = await fixture(t)
  t.mock.method(Date, 'now', () => Date.parse('2025-05-31T08:00:00Z'))
  const { periods: empty } = await tailPerformance(quant.repository, [], '2025-05-31')
  assert(empty.every((period: { metrics: unknown[] }) =>
    period.metrics.every((metric) => {
      const value = metric as { samples: number; winRate: number | null; averageReturn: number | null }
      return value.samples === 0 && value.winRate === null && value.averageReturn === null
    }),
  ))
  const codeA = '000001.SZ', codeB = '000002.SZ'
  const current = 130, old = 10
  const row = (code: string, day: number): FactorRow => ({
    code, name: code, date: makeDate(day), score: null, values: { isSt: false, close: 1 },
  })
  const archive = (day: number, rows: FactorRow[], final = true): TailResult => ({
    date: makeDate(day), time: final ? '15:00' : '14:30', final,
    universe: 2, candidates: 2, evaluated: 2, rows, coverage: 1, source: 'fixture',
  })
  await quant.repository.saveDaily([
    ...[old, old + 1, old + 2, old + 3, old + 4, old + 5].map((day) => bar(codeA, day, day === old ? 10 : 12)),
    { ...bar(codeA, current, 10), adjusted: 100 },
    { ...bar(codeA, current + 1, 5.5), adjusted: 110 },
    { ...bar(codeA, current + 3, 4.5), adjusted: 90 },
    { ...bar(codeA, current + 5, 5), adjusted: 100, tradable: false },
  ])
  await quant.repository.saveDaily([100, 100, 100, 120, 100, 90].flatMap((close, offset) =>
    offset === 2 ? [] : [bar(codeB, current + offset, close)],
  ))
  db.save('calendar', { trading: [makeDate(current + 2)] })
  await quant.repository.saveTail(archive(old, [row(codeA, old)]))
  await quant.repository.saveTail(archive(current, [row('000003.SZ', current)], false))
  await quant.repository.saveTail(archive(current, [row(codeA, current), row(codeA, current), row(codeB, current)]))
  await quant.repository.saveTail(archive(current + 5, [row(codeB, current + 5)]))
  const { periods, topOnePeriods } = await tailPerformance(
    quant.repository, await quant.repository.tailResultsBetween('2024-05-31', '2025-05-31'),
    '2025-05-31', db.read('calendar')?.trading,
  )
  const rounded = (metrics: TailPerformanceMetric[]) =>
    metrics.map(({ samples, winRate, averageReturn }) => [samples, Math.round(winRate!), Math.round(averageReturn!)])
  assert.deepEqual(periods.map((period: { months: number }) => period.months), [1, 3, 6, 12])
  assert.equal(periods[0].start, '2025-04-30')
  assert.deepEqual(rounded(periods[0].metrics), [[2, 50, 5], [2, 50, 5], [1, 0, -10]])
  assert.equal(periods[1].start, '2025-02-28')
  assert.deepEqual(rounded(periods[1].metrics), [[2, 50, 5], [2, 50, 5], [1, 0, -10]])
  assert.deepEqual(rounded(periods[2].metrics), [[3, 67, 10], [3, 67, 10], [2, 50, 5]])
  assert.deepEqual(periods[3].metrics, periods[2].metrics)
  assert.deepEqual(topOnePeriods[0].metrics.map((metric) => metric.samples), [1, 1, 0])
  assert.deepEqual(topOnePeriods[0].metrics.map((metric) => metric.winRate), [100, 0, null])
  assert(Math.abs(topOnePeriods[0].metrics[0].averageReturn! - 10) < 1e-8)
  assert(Math.abs(topOnePeriods[0].metrics[1].averageReturn! + 10) < 1e-8)
})

test('tail performance includes verified closing snapshots until the daily close is synced', async (t) => {
  const { app, quant, db } = await fixture(t)
  const code = '000001.SZ', end = makeDate(132)
  t.mock.method(Date, 'now', () => Date.parse(end + 'T08:00:00Z'))
  const sessions = [125, 126, 127, 128, 131]
  await quant.repository.saveDaily(sessions.map((day, index) => ({
    ...bar(code, day, 10 + index),
    adjusted: 100 + index * 10,
  })))
  for (const day of [125, 127, 131]) {
    const date = makeDate(day)
    await quant.repository.saveTail({
      date, time: '15:00', final: true, universe: 1, candidates: 1, evaluated: 1,
      rows: [{ code, name: 'Fixture', date, score: null, values: { isSt: false } }],
      coverage: 1, source: 'fixture',
    })
  }
  db.save('calendar', { trading: [end] })
  const performance = async () => (await tailPerformance(
    quant.repository,
    await quant.repository.tailResultsBetween('2024-05-12', end),
    end, db.read('calendar')?.trading, closingSnapshotQuotes(db.read('quant-quote-snapshot'), end),
  )).periods[0].metrics
  const snapshot = { date: end, time: '15:00', rows: [{ thscode: code, last_price: 7.5, prev_price: 7, volume: 10000 }] }
  const baseline = await performance()
  assert.deepEqual(baseline.map((metric: { samples: number }) => metric.samples), [2, 1, 0])
  const selections = await quant.repository.tailResultsBetween('2024-05-12', end)
  const { enabled, ...settings } = quant.tail.settings()
  db.save('quant-tail-performance-history', {
    key: JSON.stringify({ version: 4, end, signalEnd: makeDate(131), settings }), selections,
    report: { status: 'completed', ...await tailPerformance(quant.repository, selections, end, [end]) },
  })
  db.save('quant-quote-snapshot', { ...snapshot, time: '14:59' })
  assert.deepEqual(await performance(), baseline)
  db.save('quant-quote-snapshot', { ...snapshot, date: makeDate(131) })
  assert.deepEqual(await performance(), baseline)
  db.save('quant-quote-snapshot', snapshot)
  const withSnapshot = await performance()
  assert.deepEqual(withSnapshot.map((metric: { samples: number }) => metric.samples), [3, 2, 1])
  const refreshed = (await app.inject('/api/quant/tail/performance')).json().data
  assert.equal(refreshed.status, 'completed')
  assert.deepEqual(refreshed.periods[0].metrics, withSnapshot)
  assert.deepEqual(refreshed.topOnePeriods[0].metrics, withSnapshot)
  assert.equal(withSnapshot[2].winRate, 100)
  assert(Math.abs(withSnapshot[2].averageReturn! - 50) < 1e-8)
  await quant.repository.saveDaily([{ ...bar(code, 132, 7.25), adjusted: 145 }])
  const synced = await performance()
  assert.deepEqual(synced.map((metric: { samples: number }) => metric.samples), [3, 2, 1])
  assert(Math.abs(synced[2].averageReturn! - 45) < 1e-8)
})

test('historical tail minute fill uses the available Sina range for Beijing stocks', async (t) => {
  const { quant } = await fixture(t)
  const code = '920015.BJ'
  t.mock.method(Date, 'now', () => Date.parse('2025-03-10T08:00:00Z'))
  const days = [makeDate(14), makeDate(45)]
  const points = days.flatMap((day) => minutes(code, day, 10, 100))
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(new URL(url).hostname, 'quotes.sina.cn')
    assert.equal(new URL(url).searchParams.get('datalen'), '1970')
    return new Response('=(' + JSON.stringify(points.map((point) => ({
      day: point.date + ' ' + point.time + ':00',
      close: point.price,
      volume: point.volume,
      amount: point.amount,
    }))) + ');')
  })
  const candidates = days.map((day) => ({
    code, date: day, close: points.findLast((point) => point.date === day)!.price, volume: 4800,
  }))
  await quant.sources.fillTailMinutes(candidates, new AbortController().signal, (attempted, filled) => {
    assert.equal(attempted, 2)
    assert.equal(filled, 2)
  })
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal((await quant.repository.historicalTailMinutes(candidates)).length, 96)
})

test('tail performance and closing selections use the saved Shanghai and Shenzhen universe', async (t) => {
  const { app, quant } = await fixture(t)
  const codes = ['000001.SZ', '300001.SZ', '600001.SH', '688001.SH', '920001.BJ']
  const day = makeDate(30), end = makeDate(36)
  t.mock.method(Date, 'now', () => Date.parse(end + 'T08:00:00Z'))
  for (const code of codes) {
    let previous = 9
    const bars = Array.from({ length: 36 }, (_, index) => {
      const n = index + 1
      const close = previous * (n === 30 ? 1.03 : 1.01)
      const row = { ...bar(code, n, close, n === 30 ? 15000 : 10000), prevClose: previous, open: previous * 1.01 }
      previous = close
      return row
    })
    await quant.repository.saveDaily(bars)
    if (!code.endsWith('.BJ')) {
      await quant.repository.saveHistoricalMinutes(bars.slice(24, 30).flatMap((row) =>
        minutes(code, row.date, row.close / (1 + 47 * 0.0005), row.volume / 48),
      ))
    }
  }
  const all = await quant.repository.historicalTailCandidates(day, day, defaultTailConfig)
  assert.deepEqual(all.map((row) => row.code), codes)
  const supplement = t.mock.method(quant.sources, 'fillTailMinutes', async () => {
    assert.fail('Beijing minute data is outside the saved universe')
  })
  const response = await app.inject({
    method: 'PUT', url: '/api/quant/tail/settings',
    payload: { ...defaultTailConfig, marketScope: 'shsz' },
  })
  assert.equal(response.statusCode, 200, response.body)
  const selected = await quant.tail.historical(day, '15:00')
  assert.equal(selected.universe, 4)
  assert.deepEqual(selected.rows.map((row) => row.code).sort(), codes.slice(0, 4))
  for (let attempt = 0; attempt < 100; attempt++) {
    const report = (await app.inject('/api/quant/tail/performance')).json().data
    if (report.status === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 10))
      continue
    }
    assert.equal(report.status, 'completed', report.error)
    assert.equal(report.marketScope, 'shsz')
    assert.equal(report.completedDays, report.totalDays)
    assert.equal(report.totalCandidates, 4)
    assert.equal(report.missingCandidates, 0)
    assert.deepEqual(report.periods[3].metrics.map((metric: {samples: number}) => metric.samples), [4, 4, 4])
    assert.deepEqual(report.topOnePeriods[3].metrics.map((metric: {samples: number}) => metric.samples), [1, 1, 1])
    assert.equal(supplement.mock.callCount(), 0)
    return
  }
  assert.fail('Shanghai and Shenzhen replay did not finish')
})

test('tail market filters require the prior benchmark return and non-declining market breadth', async (t) => {
  const { app, quant } = await fixture(t)
  const settings = { ...defaultTailConfig, marketScope: 'shsz' as const,
    marketReturn5Min: -4, marketReturn5Max: 2, marketBreadthChangeMin: 0 }
  assert.equal(evaluateTailMarket(settings, 2, 50, 50).status, 'passed')
  assert.equal(evaluateTailMarket(settings, 2.01, 50, 50).status, 'filtered')
  assert.equal(evaluateTailMarket(settings, 0, 49, 50).status, 'filtered')
  assert.equal(evaluateTailMarket(settings, 0, null, 50).status, 'unavailable')
  const end = makeDate(400), code = '000001.SZ', other = '600001.SH'
  t.mock.method(Date, 'now', () => Date.parse(end + 'T08:00:00Z'))
  const makeBars = (symbol: string) => {
    let previous = 9
    return Array.from({ length: 400 }, (_, index) => {
      const n = index + 1
      const candidate = symbol === code && [387, 390, 395].includes(n)
      const down = symbol === other && [389, 395].includes(n)
      const close = previous * (candidate ? 1.03 : down ? 0.99 : 1.01)
      const row = { ...bar(symbol, n, close, candidate ? 15000 : 10000), prevClose: previous, open: previous * 1.001 }
      previous = close
      return row
    })
  }
  const bars = makeBars(code)
  await quant.repository.saveDaily(bars)
  await quant.repository.saveDaily(makeBars(other))
  await quant.repository.saveBenchmark('000300.SH', bars.map((row, index) => ({
    date: row.date, close: index === 385 ? 106 : 100,
  })))
  await quant.repository.saveHistoricalMinutes(bars.slice(384, 390).flatMap((row) =>
    minutes(code, row.date, row.close / (1 + 47 * 0.0005), row.volume / 48),
  ))
  const supplement = t.mock.method(quant.sources, 'fillTailMinutes', async () => {
    assert.fail('Filtered trading days do not require candidate minutes')
  })
  const saved = await app.inject({ method: 'PUT', url: '/api/quant/tail/settings', payload: settings })
  assert.equal(saved.statusCode, 200, saved.body)
  const trendFiltered = await quant.tail.historical(makeDate(387), '15:00')
  assert.equal(trendFiltered.marketFilter?.status, 'filtered')
  assert(Math.abs(trendFiltered.marketFilter!.fiveDayReturn! - 6) < 1e-8)
  const selected = await quant.tail.historical(makeDate(390), '15:00')
  assert.equal(selected.marketFilter?.status, 'passed')
  assert.equal(selected.marketFilter?.breadthChange, 50)
  assert.deepEqual(selected.rows.map((row) => row.code), [code])
  const sentimentFiltered = await quant.tail.historical(makeDate(395), '15:00')
  assert.equal(sentimentFiltered.marketFilter?.status, 'filtered')
  assert.equal(sentimentFiltered.marketFilter?.breadthChange, -50)
  const intraday = await quant.tail.historical(makeDate(390), '14:30')
  assert.equal(intraday.marketFilter?.status, 'unavailable')
  assert.equal(intraday.coverage, 0)
  const live = await quant.tail.calculate(makeDate(390), '14:30', settings, [
    { thscode: code, last_price: 9, prev_price: 10, open_price: 10, volume: 10000 },
    { thscode: other, last_price: 8, prev_price: 10, open_price: 10, volume: 10000 },
  ])
  assert.equal(live.marketFilter?.status, 'filtered')
  assert.equal(live.marketFilter?.breadth, 0)
  for (let attempt = 0; attempt < 100; attempt++) {
    const report = (await app.inject('/api/quant/tail/performance')).json().data
    if (report.status === 'running') {
      await new Promise((resolve) => setTimeout(resolve, 10))
      continue
    }
    assert.equal(report.status, 'completed', report.error)
    assert.equal(report.completedDays, report.totalDays)
    assert(report.marketFilteredDays > 0)
    assert.equal(report.marketMissingDays, 0)
    assert.equal(report.totalCandidates, 1)
    assert.deepEqual(report.periods[3].metrics.map((metric: { samples: number }) => metric.samples), [1, 1, 1])
    assert.equal(supplement.mock.callCount(), 0)
    return
  }
  assert.fail('Market-filtered replay did not finish')
})

test('historical tail performance replays closing selections, fills missing minutes, and invalidates changed settings', async (t) => {
  const { app, quant } = await fixture(t)
  const code = '000001.SZ', day = 30, end = makeDate(36)
  let now = Date.parse(end + 'T08:00:00Z')
  t.mock.method(Date, 'now', () => now)
  t.mock.method(Math, 'random', () => 0)
  let previous = 9
  const bars = Array.from({ length: 36 }, (_, index) => {
    const n = index + 1
    const close = previous * (n === day ? 1.03 : 1.01)
    const result = { ...bar(code, n, close, n === day ? 15000 : 10000), prevClose: previous, open: previous * 1.01 }
    previous = close
    return result
  })
  await quant.repository.saveDaily(bars)
  await quant.repository.saveTail({
    date: makeDate(day), time: '15:00', final: true, universe: 1, candidates: 1, evaluated: 1,
    rows: [{ code: '000002.SZ', name: 'Archived', date: makeDate(day), score: 100, values: { isSt: false } }],
    coverage: 1, source: 'fixture',
  })
  const fill = async (
    candidates: TailMinuteCandidate[], _signal: AbortSignal, progress: (attempted: number, filled: number) => void,
  ) => {
    assert.equal(candidates.length, 6)
    assert(candidates.every((candidate) => candidate.code === code))
    const points = candidates.flatMap((candidate) =>
      minutes(candidate.code, candidate.date, candidate.close / (1 + 47 * 0.0005),
        (candidate.date === makeDate(day) ? 14000 : candidate.volume) / 48),
    )
    await quant.repository.saveHistoricalMinutes(points)
    progress(6, 6)
  }
  const supplement = t.mock.method(quant.sources, 'fillTailMinutes', async () => {
    throw new TailMinuteSourcePaused(now + 60000)
  })
  const waitForReport = async () => {
    for (let attempt = 0; attempt < 100; attempt++) {
      const response = await app.inject('/api/quant/tail/performance')
      assert.equal(response.statusCode, 200, response.body)
      const report = response.json().data
      if (report.status !== 'running') return report
      await new Promise((resolve) => setTimeout(resolve, 10))
    }
    assert.fail('historical performance did not finish')
  }
  const waiting = await waitForReport()
  assert.equal(waiting.status, 'waiting')
  assert.equal(waiting.retryAt, now + 60000)
  assert.equal(waiting.completedDays, 35)
  assert.equal((await waitForReport()).status, 'waiting')
  assert.equal(supplement.mock.callCount(), 1)
  supplement.mock.mockImplementation(async () => {})
  now += 60001
  const missing = await waitForReport()
  assert.equal(missing.status, 'waiting')
  assert.equal(missing.retryAt, now + 15 * 60000)
  assert.equal(missing.completedDays, 35)
  assert.equal((await waitForReport()).status, 'waiting')
  assert.equal(supplement.mock.callCount(), 2)
  supplement.mock.mockImplementation(fill)
  now += 15 * 60000 + 1
  const report = await waitForReport()
  assert.equal(report.status, 'completed', report.error)
  assert.equal(report.totalCandidates, 1)
  assert.equal(report.minutesFilled, 6)
  assert.equal(report.completedDays, 36)
  assert.deepEqual(report.periods[3].metrics.map((metric: { samples: number }) => metric.samples), [1, 1, 1])
  assert.equal(report.periods[3].metrics[0].winRate, 100)
  assert(Math.abs(report.periods[3].metrics[0].averageReturn - 1) < 1e-8)
  assert.equal(supplement.mock.callCount(), 3)
  assert.equal((await waitForReport()).status, 'completed')
  assert.equal(supplement.mock.callCount(), 3)
  const updated = await app.inject({ method: 'PUT', url: '/api/quant/tail/settings', payload: { ...defaultTailConfig, volumeMin: 1.45 } })
  assert.equal(updated.statusCode, 200, updated.body)
  const recalculated = await waitForReport()
  assert.equal(recalculated.status, 'completed')
  assert.equal(recalculated.totalCandidates, 1)
  assert.equal(supplement.mock.callCount(), 3)
  assert.deepEqual(recalculated.periods[3].metrics.map((metric: { samples: number }) => metric.samples), [0, 0, 0])
  for (const caps of [{ intradayTrendMax: 0.1 }, { vwapPremiumMax: 1 }]) {
    const update = await app.inject({
      method: 'PUT', url: '/api/quant/tail/settings', payload: { ...defaultTailConfig, ...caps },
    })
    assert.equal(update.statusCode, 200, update.body)
    const filtered = await waitForReport()
    assert.equal(filtered.status, 'completed')
    assert.deepEqual(filtered.periods[3].metrics.map((metric: { samples: number }) => metric.samples), [0, 0, 0])
    assert.equal((await quant.tail.historical(makeDate(day), '15:00')).rows.length, 0)
  }
  const capped = await app.inject({
    method: 'PUT', url: '/api/quant/tail/settings',
    payload: { ...defaultTailConfig, intradayTrendMax: 0.5, vwapPremiumMax: 3 },
  })
  assert.equal(capped.statusCode, 200, capped.body)
  const recovered = await waitForReport()
  assert.equal(recovered.status, 'completed')
  assert.deepEqual(recovered.periods[3].metrics.map((metric: { samples: number }) => metric.samples), [1, 1, 1])
  const closing = await quant.tail.historical(makeDate(day), '15:00')
  assert.equal(closing.rows.length, 1)
  assert(Math.abs(Number(closing.rows[0].values.vwapPremium) - 2.35) < 1e-8)
  const { intradayTrendMax, vwapPremiumMax, ...legacy } = defaultTailConfig
  const retained = await app.inject({ method: 'PUT', url: '/api/quant/tail/settings', payload: legacy })
  assert.equal(retained.statusCode, 200, retained.body)
  assert.equal(retained.json().data.intradayTrendMax, 0.5)
  assert.equal(retained.json().data.vwapPremiumMax, 3)
  assert.equal(supplement.mock.callCount(), 3)
})

test('daily attribution reconciles unsold losses and signal coverage without using future classifications', async t=>{
  const {quant}=await fixture(t)
  const code='600519.SH'
  const bars=[10,10,11,10,9].map((close,i)=>({...bar(code,i+1,close),pe:i===3?null:12}))
  await quant.repository.saveDaily(bars)
  await quant.repository.saveBenchmark('000300.SH',bars.map((b,i)=>({date:b.date,close:100+i})))
  const result=await new Backtest(quant.repository,quant.tail).run({
    strategy:{...defaultStrategy(),name:'Open',sort:{factor:'pe',direction:'asc'},codes:[code]},
    start:makeDate(1),end:makeDate(5),initialCash:100000,benchmark:'000300.SH',rebalanceDays:1,holdingDays:10,
    maxPositions:1,allocation:'equal',commission:0.03,stampDuty:0.05,slippage:0.1,stopLoss:0,takeProfit:0,maxWeight:100,
  },new AbortController().signal,()=>{})
  const a=result.attribution!
  assert.equal(result.holdings.length,1)
  assert.equal(a.stocks[0].profit, Number((result.equity.at(-1)!.value-100000).toFixed(2)))
  assert.equal(a.industries[0].code,'')
  assert.equal(a.industries[0].profit,a.stocks[0].profit)
  assert.equal(a.losses[0].profit, Number((result.equity[4].value-result.equity[2].value).toFixed(2)))
  assert.ok(a.fees>0 && a.slippage>0 && a.timing!<0)
  assert.equal(a.quality[0].execution,makeDate(2))
  assert.equal(a.quality[3].missing.pe,1)
  assert.equal(a.quality[3].evaluated,0)
  assert.equal(a.quality.at(-1)!.execution,null)
})

test('batch requires explicit confirmation, exact count and valid distinct parameters before any enqueue',async t=>{
  const {app,quant}=await fixture(t)
  const bars=Array.from({length:6},(_,i)=>bar('600519.SH',i+1,10))
  await quant.repository.saveDaily(bars)
  await quant.repository.saveBenchmark('000300.SH',bars.map(b=>({date:b.date,close:100})))
  const run={strategy:{...defaultStrategy(),name:'validated'},start:makeDate(1),end:makeDate(6),initialCash:100000,benchmark:'000300.SH',rebalanceDays:1,holdingDays:2,maxPositions:1,allocation:'equal',commission:0.03,stampDuty:0.05,slippage:0,stopLoss:0,takeProfit:0,maxWeight:100}
  const submit=(payload:object)=>app.inject({method:'POST',url:'/api/quant/backtest/batch',payload})
  const request={confirmed:true,count:2,runs:[run,{...run,holdingDays:3}]}
  for(const edits of [{confirmed:false},{count:3},{runs:[run,{...run,variant:'alias'}]},{runs:[run,{...run,holdingDays:0}]}]){
    const res=await submit({...request,...edits})
    assert.equal(res.json().code,400)
    assert.equal(quant.tasks.list('backtest').length,0)
  }
  const response=await submit(request)
  assert.equal(response.statusCode,200,response.body)
  assert.equal(response.json().data.length,2)
  for(let i=0;i<150 && quant.tasks.list('backtest').some(r=>['running','queued'].includes(r.status));i++)await new Promise(resolve=>setTimeout(resolve,20))
  assert.ok(quant.tasks.list('backtest').every(r=>r.status==='completed'))
})

test('a previous cashflow cannot hide a newer quarter with missing net cash; fallback preserves primary values', async t => {
  const { quant } = await fixture(t)
  const repo = quant.repository
  const code = '600000.SH'
  await repo.saveDaily([bar(code, 9, 10)])
  const current = { code, period: '2024-12-31', disclosed: makeDate(7) }
  const old = { code, period: '2024-09-30', disclosed: '2024-10-30' }
  await repo.saveMarketFundamentals([{ ...current, values: { cumulativeProfit: 12, equity: 100 } }])
  await repo.saveMarketFundamentals([{ ...current, values: { cumulativeProfit: 14, equity: null } }], 'preferIncoming')
  const [saved] = await repo.read('SELECT values FROM fundamentals WHERE code=?', [code])
  assert.deepEqual(JSON.parse(saved.values), { equity: 100, cumulativeProfit: 14 })
  await repo.saveCashflows([{ ...old, netCash: 40 }, { ...current, netCash: null }])
  assert((await repo.financialHistoryGaps(makeDate(1), makeDate(9))).has(code))
  await repo.saveCashflows([{ ...old, netCash: 999 }, { ...current, netCash: 0 }], true)
  assert(!(await repo.financialHistoryGaps(makeDate(1), makeDate(9))).has(code))
  await repo.saveCashflows([{ ...old, netCash: null }])
  assert.deepEqual((await repo.read('SELECT netCash FROM cashflows ORDER BY period')).map(row => row.netCash), [40, 0])
})

test('a failed quarterly balance sheet preserves the available income data and leaves the quarter eligible for retry', async t => {
  const { quant } = await fixture(t)
  const repo = quant.repository
  const target = '2024-12-31'
  t.mock.method(repo, 'coverage', async (kind: string, _code: string, period: string) =>
    kind === 'financial-quarter' && period === target ? [] : [{ present: 1 }])
  t.mock.method(quant.sources as any, 'marketReport', async (name: string) => {
    if (name === 'RPT_DMSK_FN_BALANCE') throw Error('balance timeout')
    return [{ SECUCODE:'600000.SH', NOTICE_DATE:'2025-03-10', PARENT_NETPROFIT:8, TOTAL_OPERATE_INCOME:100 }]
  })
  const errors = await quant.sources.marketFinancial([{code:'600000.SH',name:'Test',market:'SH'}],
    target, target, new AbortController().signal, () => {})
  assert(errors.some(error => error.code === target && error.message.includes('timeout')))
  const [stored] = await repo.read('SELECT values FROM fundamentals WHERE period=?', [target])
  assert.equal(JSON.parse(stored.values).cumulativeProfit, 8)
  assert.equal((await repo.read("SELECT * FROM sync_coverage WHERE kind='financial-quarter' AND start=?", [target])).length, 0)
})
