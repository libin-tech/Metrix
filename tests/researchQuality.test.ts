import { test } from 'node:test'
import assert from 'node:assert/strict'
import { financialSeries, mergeStatements, diagnose } from '../shared/financialDiagnosis.js'
import { parseBrief } from '../server/ai/researchBrief.js'
import { trackingList } from '../shared/briefReview.js'
import { noteExcerpts } from '../server/market/filings.js'
import { chapters } from '../shared/researchBrief.js'

const period = '2026-09-30'
const series = financialSeries(
  mergeStatements({
    profitabilityHistory: [
      {
        date: period,
        values: {
          revenue: 442137424,
          profit: 64530063,
          netProfit: 69498453,
          operatingCost: 341695013,
          receivables: 3,
          assets: 1000,
          equity: 500,
          cashFlow: 61625487,
          capitalExpenditure: 42167472,
        },
      },
      { date: '2025-12-31', values: { assets: 1000, equity: 500 } },
      {
        date: '2025-09-30',
        values: {
          revenue: 283071987,
          profit: 49034109,
          netProfit: 52296866,
          operatingCost: 211427147,
          receivables: 1,
          assets: 1000,
          equity: 500,
          cashFlow: 80660430,
          capitalExpenditure: 30087780,
        },
      },
      { date: '2024-12-31', values: { assets: 1000, equity: 500 } },
    ],
  }),
  'cumulative',
)
const evidence = [{ id: 'c', date: period, source: 'cumulative', values: series[0].values }]
const sections = chapters.map((chapter) => ({ chapter, text: '核查增长持续性', refs: ['c'] }))
test('quarterly diagnosis separates consolidated and parent growth, reconciles changes and screens immaterial receivables', () => {
  const v = series[0].values
  assert.equal(v.netProfitGrowth?.toFixed(2), '32.89')
  assert.equal(v.profitGrowth?.toFixed(2), '31.60')
  assert.equal(v.freeCashChange, -31114635)
  assert.equal(v.profitChange, v.grossProfitChange! + v.otherProfitChange!)
  assert.ok(Math.abs(v.roeChange! - v.marginEffect! - v.turnoverEffect! - v.leverageEffect!) < 1e-6)
  assert.ok(!diagnose(series, period, 'cumulative', 'general').flags.some((x) => x.id === 'collection'))
})
test('four-section lens admits a unique validated subset, guards amounts and missing disclosure claims', () => {
  const read = (text: string) =>
    parseBrief(
      JSON.stringify({
        conclusion: 'monitor',
        sections: sections.map((x) => (x.chapter === 'summary' ? { ...x, text } : x)),
      }),
      'statements',
      evidence,
    )
  assert.deepEqual(
    read('核查盈利').sections.map((x) => x.chapter),
    ['summary', 'financial', 'risks', 'tracking'],
  )
  assert.throws(() => read('合并净利润694.98亿元，同比增长31.60%'))
  assert.throws(() => read('公司未披露关联交易金额。'))
  assert.throws(() => read('No related-party amounts were disclosed.'))
})
test('semicolons within one condition never create a separate observation', () => {
  assert.equal(
    trackingList({ sections: [{ chapter: 'tracking', text: '回款；核对年报\n库存;核对年报', refs: [] }] })
      .length,
    2,
  )
})
test('related party table wins over introductory material', () => {
  const padding = '附注'.repeat(60)
  const found = noteExcerpts(
    [
      '',
      '',
      '',
      '财务报表附注\n关联方及关联交易 母公司情况 ' + padding,
      '关联交易情况 单位：元 关联交易内容 本期发生额 上期发生额 商标使用权 1,265,631,280.62 ' + padding,
    ],
    { title: '年度报告', date: period, id: 'AN01' },
    'test',
  )
  assert.equal(found.find((x) => x.topic === 'related')?.page, 5)
})

test('a validated report and follow-up render the named amount with its own growth rate and period', async () => {
  const { factBook, renderFacts } = await import('../server/ai/researchFacts.js')
  const book = factBook(evidence, 'zh-CN')
  const text = renderFacts('核对增速', ['c'], ['c.netProfit', 'c.profit'], book).text
  assert.match(text, /2026-09-30 累计 · 合并净利润 0.69 亿元 · 同比 \+32.89%/)
  assert.match(text, /归母净利润 0.65 亿元 · 同比 \+31.60%/)
  assert.throws(() => renderFacts('错误', ['c'], ['c.missing'], book))
  assert.throws(() => renderFacts('本期同比增长３１．６０％', ['c'], [], book))
  assert.match(renderFacts('摘录未披露相关金额', ['c'], [], book).text, /本次资料未覆盖/)
  const bank = factBook(evidence, 'en', 'bank')
  assert.equal(bank['c.freeCash'], undefined)
  assert.match(bank['c.profit'].line, /Profit attributable to parent/)
})
test('bank checkpoints carry frozen baselines, direction, source and next period without industrial signals', async () => {
  const { checkpoints } = await import('../server/ai/researchTracking.js')
  const current = { netInterestMargin: 1.82, badLoans: 0.94, provisionCoverage: 389.39, coreCapital: 14.39 }
  const list = checkpoints(
    [...evidence, { id: 'industry' + period, source: 'industryModel', date: period, values: current }],
    { type: 'bank', current, prior: {}, date: period, disclosed: '', priorDate: '' },
    'zh-CN',
  )
  assert.equal(list.length, 4)
  assert.equal(list[0].metric, 'netInterestMargin')
  assert.equal(list[1].direction, 'down')
  assert.ok(list.every((x) => x.due === '2026-12-31' && x.ref === 'industry' + period))
  const tasks = trackingList({ sections, checkpoints: list })
  assert.equal(tasks[1].condition?.baseline, 0.94)
  assert.equal(tasks.length, list.length)
})
test('issuer validation checks code and name beyond the contents, and isolates conflicting codes', async () => {
  const { matchesIssuer, currentExcerpts } = await import('../server/market/filings.js')
  const item = { id: 'AN1', date: period, title: '示例公司:2026年三季度报告' }
  const pages = ['示例公司', '', '主要会计数据变动原因 财务公司收回同业存款', '', '', '股票代码 300750']
  assert.equal(matchesIssuer(pages, '300750.SZ', item), true)
  assert.equal(matchesIssuer(['证券代码：600036', ...pages], '300750.SZ', item), false)
  const found = currentExcerpts(pages, item, 'https://example.org/q.pdf')
  assert.equal(found[0].page, 3)
  assert.match(found[0].detail!, /同业存款/)
})
test('a failed contract check gets one repair, never loops or swallows a second violation', async () => {
  const { validatedGeneration, verifyProse } = await import('../server/ai/researchFacts.js')
  type Model = Parameters<typeof validatedGeneration>[0]
  let calls = 0
  const mock = { run: async () => ({ content: ++calls === 2 ? 'correct' : 'answer 123' }) } as unknown as Model
  const model = {} as ReturnType<Model['current']>
  assert.equal(await validatedGeneration(mock, model, [], verifyProse), 'correct')
  await assert.rejects(validatedGeneration(mock, model, [], verifyProse))
  assert.equal(calls, 4)
})

test('industry directory supplies explicit same-board peers when quote membership is down', async (t) => {
  const { industryPosition } = await import('../server/market/researchIndustry.js')
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const u = new URL(url)
    if (u.host === 'push2.eastmoney.com') throw Error('offline')
    const q = u.searchParams,
      classification = { SECUCODE: '600036.SH', BOARD_CODE_BK_1LEVEL: 'BK999', BOARD_NAME_1LEVEL: '银行' }
    const directory = [
      { ...classification, SECURITY_NAME_ABBR: '测试' },
      { ...classification, SECUCODE: '600000.SH', SECURITY_NAME_ABBR: '同行' },
      { ...classification, SECUCODE: '600001.SH', BOARD_CODE_BK_1LEVEL: 'BK002', SECURITY_NAME_ABBR: '行业外' },
    ]
    const rows =
      q.get('reportName') !== 'RPT_F10_ORG_BASICINFO'
        ? []
        : q.get('filter')?.includes('BK999')
          ? directory
          : [classification]
    return Response.json({ result: { data: rows } })
  })
  const position = await industryPosition('600036.SH')
  assert.deepEqual(
    position?.peers.map((p) => p.code),
    ['600036.SH', '600000.SH'],
  )
  assert.equal(position?.quoteDate, null)
  assert.ok(position?.peers.every((p) => p.values.marketCap == null))
})
test('net interest income prefers the reported line and only differences complete interest pairs', async (t) => {
  const { profitabilityHistory } = await import('../server/market/researchStatements.js')
  const stock = {
    SECUCODE: '600036.SH',
    CURRENCY: 'CNY',
    NOTICE_DATE: '2025-10-31',
    INTEREST_INCOME: 50,
    NETPROFIT: 10,
  }
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({
      result: {
        data: [
          { ...stock, REPORT_DATE: '2025-09-30', INTEREST_NI: 25, INTEREST_EXPENSE: 20 },
          { ...stock, REPORT_DATE: '2025-06-30', INTEREST_EXPENSE: 20 },
          { ...stock, REPORT_DATE: '2025-03-31' },
        ],
      },
    }),
  )
  const rows = await profitabilityHistory(stock.SECUCODE)
  assert.deepEqual(
    rows.map((p) => p.values.netInterestIncome),
    [null, 30, 25],
  )
})

test('distinguishes a quarterly earnings recovery from a change in YoY growth sign', async () => {
  const { verifyProse } = await import('../server/ai/researchFacts.js')
  const quarter = (date: string, profit: number, profitGrowth: number) => ({
    id: date,
    date,
    source: 'quarter',
    values: { profit, profitGrowth, netProfit: profit, netProfitGrowth: profitGrowth },
  })
  const now = quarter(period, 199.51, 3.78)
  const before = quarter('2026-06-30', 172.74, -6.9)
  assert.equal(verifyProse('单季利润转正。', [before, now]), '单季利润同比增速转正。')
  assert.equal(verifyProse('单季归母净利润转正', [quarter('2026-06-30', -2, -8), now]), '单季归母净利润转正')
  assert.throws(() => verifyProse('单季利润转正', [now, quarter('2026-03-31', 2, -1)]))
  assert.throws(() => verifyProse('单季利润转正', [now, quarter('2026-06-30', 2, 1)]))
})
