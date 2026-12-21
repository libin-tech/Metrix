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
  type MinuteBar,
  type BacktestParams,
  type FactorRow,
  type TailResult,
} from '../shared/quant.js'
import { matches, select } from '../server/quant/strategy.js'
import {
  dailyPatternFactors,
  dailyFactors,
  restoreTailScoreDetails,
  tailScoreBreakdown,
} from '../server/quant/factors.js'
import { Backtest } from '../server/quant/backtest.js'
import { QuantRepository } from '../server/quant/repository.js'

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
    values: { pe, ma5, ma20, amount: 20 },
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
      strategy: { ...defaultStrategy(), codes: [code] },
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
