import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dailyFactors } from '../server/quant/factors.js'
import { makeApp } from '../server/app.js'
import { Store } from '../server/store.js'
import { QuantRepository } from '../server/quant/repository.js'
import { strategySchema, select } from '../server/quant/strategy.js'
import { Holders } from '../server/quant/holders.js'
import { connectFlows, marginFlows } from '../server/quant/capitalFlows.js'
import { analyzeWyckoff } from '../server/quant/wyckoff.js'
import { sinaFundamentalValues } from '../server/quant/financialHistory.js'
import { longTermHolderCategory } from '../server/quant/sources.js'
import { researchStrategies, analysisStrategies } from '../shared/researchStrategies.js'
import {
  condition,
  defaultStrategy,
  factorByKey,
  type DailyBar,
  type HolderRecord,
  type FactorRow,
  type FactorValues,
  type StrategyDefinition,
} from '../shared/quant.js'

const code = '600036.SH'
function dates(start: string, end: string) {
  const result: string[] = []
  for (let stamp = Date.parse(start); stamp <= Date.parse(end); stamp += 86400000) {
    const date = new Date(stamp)
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) result.push(date.toISOString().slice(0, 10))
  }
  return result
}
function bar(date: string, close: number, volume = 10000): DailyBar {
  return {
    code,
    date,
    close,
    open: close * 0.99,
    high: close * 1.01,
    low: close * 0.98,
    adjusted: close,
    prevClose: close,
    volume,
    amount: volume * close,
    turnoverRate: 2,
    pe: 10,
    pb: 2,
    ps: 3,
    pcf: 4,
    marketCap: 90,
    floatCap: 60,
    isSt: false,
    tradable: true,
    source: 'fixture',
  }
}
function holder(
  holder: string,
  period: string,
  disclosed: string,
  shares: number,
  status: HolderRecord['status'],
  category?: string,
): HolderRecord {
  return {
    code,
    name: 'Test stock',
    holder,
    period,
    disclosed,
    shares,
    status,
    ratio: 10,
    marketValue: (shares * 10) / 1e8,
    change: status === 'increase' ? 100 : null,
    rank: 1,
    type: 'institution',
    longTermCategory: category,
  }
}

test('expanded technical factors use rolling windows, adjusted price momentum and volume streaks', () => {
  const days = dates('2024-01-01', '2025-01-10').slice(0, 260)
  const bars = days.map((day, i) => bar(day, 10 + i / 10, i < 256 ? 10000 : 12000 - (i - 256) * 1000))
  const v = dailyFactors(bars).values
  assert.equal(v.ma90, 31.45)
  assert.equal(v.expma12, v.ema12)
  assert.equal(v.turnoverMa20, 2)
  assert.equal(v.volumeDecreaseDays, 3)
  assert.equal(v.priorVolumeDecreaseDays, 2)
  assert.equal(v.upDays20, 20)
  assert.equal(v.downDays20, 0)
  assert(Math.abs(Number(v.mtm) - 1.2) < 1e-10)
  assert(Math.abs(Number(v.mtmMa) - 1.2) < 1e-10)
  assert(Math.abs(Number(v.bias24) - (35.9 / 34.75 - 1) * 100) < 1e-9)
  assert.equal(v.rsi6, 100)
  assert.equal(v.highDays, 201)
  assert.equal(v.lowDays, 0)
  for (const key of [
    'rsiCross',
    'rsiDeadCross',
    'kdjTopDivergence60',
    'macdTopDivergence60',
    'bollUpperBreakout',
    'bollLowerTouch',
  ])
    assert.equal(typeof v[key], 'boolean', key)
  const short = dailyFactors(bars.slice(0, 10)).values
  assert.equal(short.ema30, null)
  assert.equal(short.turnoverMa20, null)
  assert.equal(short.lowDays, null)
})

test('all research templates are executable and size-stratified scores rank within each band', () => {
  assert.equal(researchStrategies.length, 20)
  for (const template of [...researchStrategies, ...analysisStrategies])
    assert(strategySchema.safeParse(template).success, template.name)
  const keys = new Set(factorByKey.keys())
  for (const key of [
    'pricePercentile10',
    'pePercentile8',
    'pbPercentile5',
    'holderCountPercentile3',
    'holderCountChange10',
    'peAnnual',
    'roeMin5',
    'ownershipNature',
    'mtm',
    'longTermIncreaseTypes',
  ])
    assert(keys.has(key), key)
  const rows: FactorRow[] = [8, 20, 4, 5].map((pe, i) => ({
    code: '00000' + (i + 1) + '.SZ',
    name: String(i),
    date: '2025-01-02',
    score: null,
    values: { pe, marketCap: i < 2 ? 100 : 500, amount: 10, isSt: false },
  }))
  const strategy = {
    ...defaultStrategy(),
    sizeNeutral: true,
    weights: [{ factor: 'pe', direction: 'asc' as const, weight: 100 }],
  }
  assert.deepEqual(
    select(rows, strategy).map((r) => r.score),
    [100, 100, 0, 0],
  )
})

const researchCandidate: FactorValues = {
  isSt: false,
  pe: 10,
  pb: 0.7,
  dividendYield: 5,
  marketCap: 350,
  pePercentile3: 0.2,
  pePercentile5: 0.2,
  peAnnual: 9,
  pricePercentile3: 0.1,
  bias24: -16,
  turnoverRate: 4,
  holderCountPercentile3: 0.2,
  return60: 10,
  close: 20,
  ma20: 18,
  ma60: 16,
  ma250: 14,
  bullishMa: true,
  return20: 12,
  return5: 10,
  expma12: 19,
  expma50: 17,
  volume: 12000,
  volumeMa20: 8000,
  volumeMa10: 10000,
  volumeMa5: 8000,
  dif: 1,
  dea: 0.5,
  volumeRatio: 2.5,
  ema12: 19,
  bullishCandleDays: 4,
  bias6: -13,
  bias12: -16,
  volumeDecreaseDays: 4,
  macdCross: true,
  kdjCross: true,
  rsiCross: true,
  kdjJ: 30,
  macdBottomDivergence: true,
  pricePercentile1: 0.1,
  bollUpperBreakout: true,
  rsi6: 20,
  rsi12: 25,
  bollLowerTouch: true,
  lowDays: 10,
  holderCountChange1: -8,
  holderCountChange2: -7,
  holderCountChange3: -4,
  mtm: 0.5,
  volumeIncreaseDays: 3,
  upDays20: 18,
  downDays20: 2,
  return10: 12,
  topTenHolderRatio: 50,
  longTermIncreaseTypes: 3,
  holderDeclinePeriods: 4,
  roeAnnual: 20,
  roeMin3: 16,
  roeMin5: 11,
  debtRatio: 50,
  amount: 50,
}

test('every new research and analysis template scores eligible stocks with detailed ranked contributions', () => {
  const overrides: Record<string, FactorValues> = {
    researchBook: { marketCap: 50 },
    researchMa: { bias24: 0 },
    researchPullback: { return5: -2, bias12: -5, volume: 8000 },
    researchBollBreakout: { bias6: 4 },
    researchOversold: { return20: -20 },
    researchBollBottom: { return20: -12 },
    researchDryVolume: { volume: 7000, return20: -15 },
    researchAnnualBreakout: { marketCap: 250 },
  }
  for (const template of [...researchStrategies, ...analysisStrategies]) {
    const row: FactorRow = {
      code,
      name: 'Test',
      date: '2025-01-02',
      score: null,
      values: { ...researchCandidate, ...overrides[template.name] },
    }
    assert(template.weights.length >= 2, template.name)
    const required = new Set(
      template.conditions.conditions.flatMap((rule) => ('logic' in rule ? [] : [rule.factor])),
    )
    // Every scoring value is already a required condition, so default scoring does not remove matching stocks.
    assert(
      template.weights.every((weight) => required.has(weight.factor)),
      template.name,
    )
    const unscored = select([row], { ...template, weights: [] })
    assert.equal(unscored.length, 1, template.name)
    const [selected] = select([row], template)
    assert.equal(selected?.score, 100, template.name)
    for (const isSt of [true, null])
      assert.equal(select([{ ...row, values: { ...row.values, isSt } }], template).length, 0, template.name)
    assert.equal(selected.scoreDetails?.length, template.weights.length, template.name)
    assert.equal(
      selected.scoreDetails?.reduce((sum, detail) => sum + (detail.contribution ?? 0), 0),
      100,
      template.name,
    )
  }
  const strategy = researchStrategies.find((item) => item.name === 'researchValue')!
  const rows: FactorRow[] = [
    {
      code,
      name: 'Test A',
      date: '2025-01-02',
      score: null,
      values: { ...researchCandidate, pe: 11, dividendYield: 4 },
    },
    {
      code: '000001.SZ',
      name: 'Test B',
      date: '2025-01-02',
      score: null,
      values: { ...researchCandidate, pe: 7, dividendYield: 6 },
    },
  ]
  assert.deepEqual(
    select(rows, strategy).map((row) => [row.code, row.score]),
    [
      ['000001.SZ', 100],
      [code, 0],
    ],
  )
})

test('saved unweighted research template copies are upgraded once and the screen API returns inline scores', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-template-scores-'))
  const template = researchStrategies.find((item) => item.name === 'researchValue')!
  const old = new Store(root)
  const legacy = old.create('quant-strategy', {
    strategy: {
      ...template,
      name: '低估值防御副本',
      description: '来自帮助中心的完整研究条件，可调整参数并回测验证。',
      weights: [],
      excludeSt: undefined,
    },
  })
  const custom = old.create('quant-strategy', {
    strategy: { ...template, name: 'Custom', description: 'My own screen', weights: [], excludeSt: undefined },
  })
  const riskOnly = old.create('quant-strategy', {
    strategy: {
      ...defaultStrategy(),
      name: 'ST stocks',
      description: 'Explicitly include risk-warning stocks',
      conditions: { logic: 'and', conditions: [condition('isSt', 'eq', true)] },
      excludeSt: undefined,
    },
  })
  old.sql.close()
  let context = await makeApp(root, false)
  t.after(async () => {
    await context.app.close()
    rmSync(root, { recursive: true, force: true })
  })
  const response = (await context.app.inject('/api/quant/strategies')).json().data
  const saved = response.saved.find((record: { id: number }) => record.id === legacy.id)
    .strategy as StrategyDefinition
  assert.deepEqual(saved.weights, template.weights)
  assert.equal(saved.excludeSt, true)
  assert.equal(response.saved.find((record: { id: number }) => record.id === custom.id).strategy.excludeSt, true)
  assert.equal(response.saved.find((record: { id: number }) => record.id === riskOnly.id).strategy.excludeSt, false)
  assert.equal(
    response.saved.find((record: { id: number }) => record.id === custom.id).strategy.weights.length,
    0,
  )
  const candidate: FactorRow = {
    code,
    name: 'Test stock',
    date: '2025-01-02',
    score: null,
    values: researchCandidate,
  }
  t.mock.method(context.quant.repository, 'factorRows', async () => [
    candidate,
    { ...candidate, code: '000002.SZ', values: { ...candidate.values, isSt: true } },
  ])
  const screened = await context.app.inject({
    method: 'POST',
    url: '/api/quant/screen',
    payload: { strategy: { ...saved, excludeSt: undefined }, date: candidate.date },
  })
  assert.equal(screened.statusCode, 200)
  assert.equal(screened.json().data.total, 1)
  assert.equal(screened.json().data.rows[0].score, 100)
  assert.equal(screened.json().data.rows[0].scoreDetails.length, 2)
  t.mock.method(context.quant.repository, 'latestDay', async () => candidate.date)
  t.mock.method(context.quant.repository, 'meta', async () => [{ code, name: '*ST Test' }])
  const currentScreen = await context.app.inject({
    method: 'POST',
    url: '/api/quant/screen',
    payload: { strategy: saved },
  })
  assert.equal(currentScreen.statusCode, 200)
  assert.equal(currentScreen.json().data.total, 0)
  // A later explicit change to the user's own saved strategy remains intact on restart.
  await context.app.inject({
    method: 'PUT',
    url: '/api/quant/strategies/' + legacy.id,
    payload: { ...saved, weights: [], excludeSt: false },
  })
  await context.app.close()
  context = await makeApp(root, false)
  assert.deepEqual(context.db.get('quant-strategy', legacy.id).strategy.weights, [])
  assert.equal(context.db.get('quant-strategy', legacy.id).strategy.excludeSt, false)
})

test('historical percentile, annual financial and holder factors respect available samples and disclosure dates', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-expanded-factor-'))
  const repo = new QuantRepository(root)
  t.after(async () => {
    await repo.close()
    rmSync(root, { recursive: true, force: true })
  })
  const evaluation = '2025-01-02'
  const days = dates('2023-12-28', '2025-01-03')
  const priceBars = days.map((day, i) => ({
    ...bar(day, day === evaluation ? 1 : 10 + i / 10),
    pe: day === evaluation ? 1 : 10 + i / 10,
    pb: 2,
  }))
  await repo.saveDaily(priceBars, false)
  await repo.saveMeta([{ code, name: 'Test', market: 'SH', ownershipNature: '地方国有企业' }], '2024-11-01')
  await repo.saveMeta([{ code, name: 'Test', market: 'SH', ownershipNature: '民企' }], '2025-01-03')
  await repo.saveMarketFundamentals(
    Array.from({ length: 6 }, (_, i) => ({
      code,
      period: 2019 + i + '-12-31',
      disclosed: 2020 + i + '-01-03',
      values: { roe: 8 + i * 2, cumulativeProfit: 1e9, ttmProfit: 1e9, equity: 5e9 },
    })),
  )
  await repo.saveCounts(code, [
    { period: '2023-09-30', disclosed: '2023-10-20', holderCount: 14000, holderCountChange: null },
    { period: '2023-12-31', disclosed: '2024-03-31', holderCount: 12000, holderCountChange: null },
    { period: '2024-03-31', disclosed: '2024-04-30', holderCount: 10000, holderCountChange: null },
    { period: '2024-06-30', disclosed: '2024-08-30', holderCount: 8000, holderCountChange: null },
    { period: '2024-09-30', disclosed: '2024-10-31', holderCount: 6000, holderCountChange: null },
    { period: '2024-12-31', disclosed: '2025-01-03', holderCount: 2000, holderCountChange: -66 },
  ])
  await repo.saveOwners(code, '2024-09-30', '2024-10-31', [
    holder('社保基金', '2024-09-30', '2024-10-31', 1000, 'increase', 'socialSecurity'),
    holder('养老基金', '2024-09-30', '2024-10-31', 1000, 'new', 'pension'),
    holder('社保基金二', '2024-09-30', '2024-10-31', 1000, 'increase', 'socialSecurity'),
  ])
  const values = (await repo.factorRows(evaluation, [code]))[0].values
  const sample = days.filter((day) => day >= '2024-01-02' && day <= evaluation).length
  assert.equal(values.pricePercentile1, 1 / sample)
  assert.equal(values.pePercentile1, 1 / sample)
  assert.equal(values.pbPercentile1, 1)
  assert.equal(values.pricePercentile3, null)
  assert.equal(values.peAnnual, 9)
  assert.equal(values.roeAnnual, 16)
  assert.equal(values.roeMin3, 12)
  assert.equal(values.roeMin5, 8)
  assert.equal(values.ownershipNature, '地方国有企业')
  assert.equal(values.holderCount, 6000)
  assert.equal(values.holderCountPercentile1, 0.25)
  assert.equal(values.holderCountChange1, -25)
  assert(Math.abs(Number(values.holderCountChange2) + 20) < 1e-9)
  assert.equal(values.topTenHolderRatio, 30)
  assert.equal(values.longTermIncreaseTypes, 2)
  assert.equal(longTermHolderCategory('香港中央结算有限公司'), undefined)
  assert.equal(longTermHolderCategory('基本养老保险基金'), 'pension')
})

test('holder screen and event analytics provide period filters, estimated costs and independent horizons', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-expanded-holders-'))
  const repo = new QuantRepository(root)
  t.after(async () => {
    await repo.close()
    rmSync(root, { recursive: true, force: true })
  })
  const days = dates('2024-01-01', '2025-09-30')
  await repo.saveDaily(
    days.map((day, i) => bar(day, 10 + i * 0.05)),
    false,
  )
  await repo.saveMeta([{ code, name: 'Test', market: 'SH', industry: '银行' }], '2024-01-01')
  await repo.saveOwners(code, '2024-03-31', '2024-04-20', [
    holder('Investor', '2024-03-31', '2024-04-20', 1000, 'new'),
  ])
  await repo.saveOwners(code, '2024-06-30', '2024-07-20', [
    holder('Investor', '2024-06-30', '2024-07-20', 1100, 'increase'),
  ])
  await repo.saveCounts(code, [
    { period: '2024-03-31', disclosed: '2024-04-20', holderCount: 10000, holderCountChange: null },
    { period: '2024-06-30', disclosed: '2024-07-20', holderCount: 9000, holderCountChange: -10 },
  ])
  const holders = new Holders(repo)
  const result = await holders.query({
    period: '2024-06-30',
    types: ['institution'],
    statuses: ['increase'],
    minMarketCap: 80,
    minDeclinePeriods: 1,
    performance: true,
  })
  assert.equal(result.stocks.length, 1)
  assert.equal(result.stocks[0].marketCap, 90)
  assert.equal(result.stocks[0].holderDeclinePeriods, 1)
  assert(result.stocks[0].changeValue! > 0)
  assert.equal(result.holders[0].winRate, 100)
  const detail = await holders.detail('Investor')
  assert.equal(detail.summary.count, 1)
  assert.equal(detail.summary.costCoverage, 1)
  assert(detail.summary.estimatedReturn! > 0)
  assert(Math.abs(detail.records[0].changePct! - 10) < 1e-9)
  assert.equal(detail.returns.length, 2)
  assert(
    detail.returns.every((row) => row.entryDate! > row.disclosed && row.return1M! > 0 && row.return12M! > 0),
  )
  assert.equal(detail.eventStats.find((row) => row.horizon === '12M')?.samples, 2)
})

test('northbound uses disclosed historic buy and sell amounts; financing aggregation preserves units', () => {
  const query = { start: '2024-08-16', end: '2024-08-20' }
  const raw = [
    {
      TRADE_DATE: '2024-08-16 00:00:00',
      MUTUAL_TYPE: '005',
      DEAL_AMT: 10000,
      BUY_AMT: 6000,
      SELL_AMT: 4000,
      NET_DEAL_AMT: 2000,
    },
    {
      TRADE_DATE: '2024-08-19 00:00:00',
      MUTUAL_TYPE: '005',
      DEAL_AMT: 11000,
      BUY_AMT: 7000,
      SELL_AMT: 4000,
      NET_DEAL_AMT: 3000,
    },
  ]
  const connect = connectFlows(raw, query)
  assert.equal(connect[0].netBuyValue, 20)
  assert.equal(connect[1].tradedValue, 110)
  assert.equal(connect[1].netBuyValue, null)
  const margin = marginFlows(
    ['007', '001'].map((SCDM) => ({
      DIM_DATE: '2024-08-16',
      SCDM,
      RZYE: 1e8,
      RQYE: 2e7,
      RZRQYE: 12e7,
      RZMRE: 3e7,
      RZCHE: 2e7,
      RZJME: 1e7,
      RQYL: 100,
    })),
    query,
  )
  assert.equal(margin.find((row) => row.market === 'total')?.financingBalance, 2)
  assert.equal(margin.find((row) => row.market === 'total')?.securitiesBalance, 0.4)
  assert.equal(margin.find((row) => row.market === 'total')?.securitiesShares, 200)
})

test('Wyckoff signals use preceding ranges and keep insufficient samples explicit', () => {
  const points = dates('2024-01-01', '2024-06-30')
    .slice(0, 101)
    .map((date, i) => {
      const close = i < 41 ? 15 - i * 0.1 : 11 + (i - 40) * 0.015
      return { date, close, open: close, high: close + 0.1, low: close - 0.1, volume: 10000 }
    })
  const prior = points.slice(0, 40)
  const low = Math.min(...prior.map((p) => p.low))
  const signal = analyzeWyckoff([
    ...prior,
    {
      date: points[40].date,
      open: low + 0.2,
      close: low + 0.4,
      low: low - 0.2,
      high: low + 0.5,
      volume: 15000,
    },
  ])
  assert.equal(signal.stage, 'insufficient')
  assert.equal(signal.signals.at(-1)?.event, 'spring')
  const complete = analyzeWyckoff(points)
  assert.equal(complete.stage, 'accumulation')
  assert(complete.support! < complete.resistance!)
  assert(complete.priorReturn! < 0)
})

test('Sina bank financial aliases resolve parent earnings and equity and fill legacy null fields', async (t) => {
  const statement = (fields: Record<string, number>) => ({
    disclosed: '2025-04-01',
    fields: new Map(Object.entries(fields).map(([key, value]) => [key, { item_value: value }])),
  })
  const values = sinaFundamentalValues(
    statement({ BIZINCO: 100, NETPARECOMPPROF: 25 }),
    statement({ PARECOMPSHARRIGHT: 200, TOTASSET: 1000, TOTLIAB: 790 }),
  )
  assert.equal(values.cumulativeProfit, 25)
  assert.equal(values.equity, 200)
  const root = mkdtempSync(join(tmpdir(), 'metrix-bank-financial-')),
    repo = new QuantRepository(root)
  t.after(async () => {
    await repo.close()
    rmSync(root, { recursive: true, force: true })
  })
  const row = {
    code,
    period: '2024-12-31',
    disclosed: '2025-04-01',
    values: { cumulativeProfit: null, equity: null, roe: 10 },
  }
  await repo.saveMarketFundamentals([row])
  await repo.saveMarketFundamentals([{ ...row, values: { ...values, roe: null } }], true)
  const [stored] = await repo.read<{ values: string }>('SELECT values FROM fundamentals')
  const record = JSON.parse(stored.values)
  assert.equal(record.cumulativeProfit, 25)
  assert.equal(record.equity, 200)
  assert.equal(record.roe, 10)
})
