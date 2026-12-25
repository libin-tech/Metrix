import { test } from 'node:test'
import assert from 'node:assert/strict'
import { verifyProse, factBook, renderFacts } from '../server/ai/researchFacts.js'
import { industryType } from '../shared/researchModels.js'
import type { Citation } from '../shared/researchBrief.js'
import { assessResearch } from '../shared/researchAssessment.js'
import { reviewConditions } from '../shared/briefReview.js'
import { checkpoints } from '../server/ai/researchTracking.js'
import { mergeStatements } from '../shared/financialDiagnosis.js'
import type { IndustryAnalysis } from '../shared/researchModels.js'
const date = '2026-09-30'
const sample = (source: string, date: string, values: Record<string, number>): Citation => ({
  source,
  id: source + date,
  date,
  values,
})
const evidence = [
  sample('cumulative', date, {
    cashFlow: 227,
    freeCash: -40,
    profit: -7,
    profitGrowth: -170,
    revenueGrowth: 40,
    capexChange: 10,
    cashFlowChange: -245,
    freeCashChange: -255,
  }),
  sample('cumulative', '2025-09-30', { cashFlow: 472, freeCash: 215, profit: 10, revenueGrowth: 20 }),
  sample('quarter', date, { cashFlow: -83, profit: -4 }),
  sample('quarter', '2026-06-30', { cashFlow: 310, profit: -3 }),
]
test('binds cash, loss and growth assertions to dated comparators', () => {
  for (const text of [
    '经营现金流持续为负',
    '经营现金流单季及累计均为负',
    '累计经营现金流转正',
    '经营现金流转负',
    '利润扭亏',
    '累计归母亏损扩大',
    '营收增长放缓',
    '单季归母净利润亏损收窄',
    'YTD operating cash flow turned negative',
  ])
    assert.throws(() => verifyProse(text, evidence), text)
  for (const text of [
    '单季经营现金流转负',
    '累计经营现金流为正',
    '累计归母净利润由盈转亏',
    '单季归母净利润亏损扩大',
    '若单季经营现金流转正，则需核查回款来源',
  ])
    assert.equal(verifyProse(text, evidence), text)
})
test('checks attribution by signed contribution, not by spend level', () => {
  assert.throws(() => verifyProse('简化自由现金流缺口扩大，主要受资本开支增加影响。', evidence))
  assert.doesNotThrow(() => verifyProse('累计自由现金流下降，主因经营现金流减少。', evidence))
})
test('server owns units and isolates scenario methods', () => {
  for (const text of [
    '分位约四成',
    '约三成五',
    '约两成半',
    '接近半成',
    '提升三个百分点',
    'around thirty percent',
  ])
    assert.throws(() => verifyProse(text))
  const row = { source: 'valuation', id: 'pb', date, values: { pb: 2, percentile: 0.413223 } }
  assert.match(factBook([row], 'zh-CN')['pb.pb'].line, /历史分位 0.41%/)
  for (const [detail, text] of [
    ['PE', '情景测算以净资产增长为基础'],
    ['PS', '情景采用净利率'],
    ['PB', '情景采用收入增速'],
  ])
    assert.throws(() => verifyProse(text, [{ source: 'scenarioInput', id: 'scenario0', date, detail }]))
})
test('separates non-bank subindustries and avoids conflicted specialist indicators', () => {
  assert.equal(industryType(['金融-非银行金融-证券', '非银金融', '证券Ⅱ']), 'broker')
  assert.equal(industryType(['金融-非银行金融-保险', '保险Ⅲ']), 'insurance')
  assert.equal(industryType(['非银行金融']), 'otherFinance')
  assert.equal(industryType(['银行', '证券']), 'otherFinance')
})

const sector: IndustryAnalysis = {
  type: 'general',
  date,
  priorDate: '2025-09-30',
  current: {},
  prior: {},
  disclosed: '',
}
const strong = {
  profit: 100,
  revenue: 500,
  cashFlow: 120,
  adjustedProfit: 98,
  coreRatio: 98,
  cashRatio: 1.2,
  coverage: 2,
  freeCash: 40,
  inventoryDays: 20,
  receivableDays: 10,
  cashCycle: 20,
}
const prior = sample('cumulative', sector.priorDate, { ...strong, profit: 60, revenue: 350, cashFlow: 75 })
const assess = (patch: Record<string, number>) =>
  assessResearch(
    [
      sample('cumulative', date, { ...strong, ...patch }),
      prior,
      { id: 'peTtm', source: 'valuation', date, values: { peTtm: 16, count: 180, percentile: 20 } },
    ],
    sector,
    'pe',
  )
test('separates research priority from risk, confidence and relative valuation', () => {
  const result = assess({})
  assert.deepEqual(
    [result.trend, result.quality, result.valuation, result.priority, result.confidence],
    ['improving', 'excellent', 'attractive', 'study', 'strongEvidence'],
  )
  const clustered = assess({
    inventoryDays: 60,
    receivableDays: 30,
    cashCycle: 80,
    freeCash: -50,
    cashFlow: 10,
    cashRatio: 0.1,
  })
  assert.equal(clustered.risks.length, 1)
  assert.equal(clustered.risk, 'mediumRisk')
  assert.equal(assess({ profit: -3, coverage: 0.4, cashFlow: 20 }).risk, 'highRisk')
  assert.equal(assess({ profit: -3, coverage: 0.4, cashFlow: -20 }).risk, 'criticalRisk')
  assert.equal(assess({ profit: -3, coverage: 0.4, cashFlow: 20 }).valuation, 'undetermined')
  const thin = assessResearch([], sector, 'ps')
  assert.equal(thin.confidence, 'weakEvidence')
  assert.equal(thin.risk, 'undetermined')
  assert.equal(thin.priority, 'verify')
})
test('loss hypotheses require specific evidence and can coexist', () => {
  const now = sample('cumulative', date, {
    ...strong,
    profit: -2,
    adjustedProfit: -3,
    coverage: 0.3,
    rdRate: 30,
    grossMargin: 12,
    revenueGrowth: 20,
  })
  const last = sample('cumulative', sector.priorDate, { ...strong, profit: -1, adjustedProfit: -2, rdRate: 10 })
  assert.deepEqual(
    assessResearch([now, last, sample('cumulative', '2024-09-30', { profit: -1 })], sector, 'ps').losses,
    ['solvencyWatch', 'structuralWatch', 'expansionWatch'],
  )
  assert.deepEqual(assessResearch([sample('cumulative', date, { profit: -2 })], sector, 'ps').losses, [
    'lossUnclear',
  ])
})
test('review uses the frozen year-ago reference even after restatement or a skipped report', () => {
  const current = sample('cumulative', date, { profit: -4 })
  const [task] = checkpoints([current], sector, 'zh-CN', { profit: -10 })
  const periods = mergeStatements({
    profitabilityHistory: [
      { date: '2027-03-31', values: { profit: 2 } },
      { date: '2026-12-31', values: { profit: -6 } },
      { date: '2025-12-31', values: { profit: -5 } },
    ],
  })
  const diagnosis = { periods, industry: '', missing: [], sector: 'general' as const }
  assert.equal(task.baseline, -4)
  assert.equal(reviewConditions([task], diagnosis)[0].result, 'met')
  assert.equal(reviewConditions([{ ...task, reference: undefined }], diagnosis)[0].result, 'undetermined')
  assert.deepEqual(reviewConditions([task], { ...diagnosis, periods: periods.slice(2) }), [])
})

test('distinguishes signed effects, residuals and prospective validation from reported amounts', () => {
  const rows = [
    sample('cumulative', date, {
      profit: 2,
      otherProfitChange: -2,
      netMargin: 43,
      marginEffect: -0.16,
      turnoverEffect: -0.18,
      leverageEffect: 0.22,
    }),
  ]
  for (const text of [
    '净利率与周转贡献为负、杠杆贡献为正',
    '杠杆因素正贡献而净利率与周转负贡献',
    '毛利变动正向贡献归母利润、其余因素为负残差',
    '经营触发条件应关注亏损收窄',
    '若扭亏或亏损扩大则调整结论',
  ])
    assert.doesNotThrow(() => verifyProse(text, rows))
  for (const text of ['净利率为负', '净利率贡献为正', '累计归母持续亏损', '累计经营现金流环比转正'])
    assert.throws(() => verifyProse(text, rows))
})
test('scheduled disclosure requires the correct issuer, period and a public, future appointment', async (t) => {
  const { scheduledDisclosure } = await import('../server/market/filings.js')
  const { date: today } = await import('../server/core.js')
  const period = '2098-12-31',
    code = '600036.SH'
  const row = { SECUCODE: code, REPORT_DATE: period, EITIME: today(), APPOINT_PUBLISH_DATE: '2099-03-30' }
  let data = [row]
  t.mock.method(globalThis, 'fetch', async () => Response.json({ result: { data } }))
  assert.equal(await scheduledDisclosure(code, period), '2099-03-30')
  data = [
    { ...row, EITIME: '2099-03-02' },
    { ...row, SECUCODE: '600000.SH' },
    { ...row, REPORT_DATE: '2098-09-30' },
  ]
  assert.equal(await scheduledDisclosure(code, period), null)
})
test('checks anaphora, distinct clauses and uses amount signs for negative bases', () => {
  assert.throws(() => verifyProse('单季经营现金流为负，实际累计仍为负', evidence))
  assert.doesNotThrow(() => verifyProse('累计营收增加、单季经营现金流环比转负', evidence))
  assert.throws(() => verifyProse('累计简化自由现金流下降，主因经营现金流增加', evidence))
  const data = [sample('cumulative', date, { profit: 5 }), sample('cumulative', '2025-09-30', { profit: -10 })]
  assert.equal(verifyProse('累计归母净利润扭亏', data), '累计归母净利润扭亏')
  assert.throws(() => verifyProse('累计归母净利润增速放缓', data))
  assert.throws(() =>
    verifyProse('归母净利润扭亏', [data[0], sample('cumulative', '2025-09-30', { profit: 0 })]),
  )
})

test('prioritises comparable checkpoints when a year-end sector series is sparse', () => {
  const current = { newBusinessValue: 42, newBusinessMargin: 30, investmentReturn: 2, earnedPremium: 230 }
  const fallback = { revenueGrowth: 5, profitGrowth: 8, netMargin: 3, roe: 7 }
  const rows = [
    sample('cumulative', date, fallback),
    { ...sample('industryModel', date, current), id: 'industry' + date },
  ]
  const tasks = checkpoints(rows, { ...sector, type: 'insurance', current }, 'zh-CN', {
    ...fallback,
    earnedPremium: 0,
  })
  assert.deepEqual(
    tasks.map((t) => t.metric),
    ['earnedPremium', 'profitGrowth', 'revenueGrowth', 'netMargin'],
  )
  assert.equal(tasks[0].reference?.value, 0)
})
test('FX results require their own filing evidence', () => {
  const sentence = '公司称汇兑由盈转亏'
  assert.throws(() => verifyProse(sentence, evidence))
  assert.equal(
    verifyProse(sentence, [
      ...evidence,
      { id: 'current-changeReason', source: 'filingExcerpt', date, detail: '汇兑损益由盈转亏' },
    ]),
    sentence,
  )
})
test('separates named product margins and verifies uniform cash-flow direction across all periods', () => {
  const segment = {
    ...sample('businessComposition', '2026-06-30', { grossMargin: -1 }),
    detail: '光伏产品销售',
  }
  const rows = [
    sample('cumulative', date, { grossMargin: 5, cashFlow: 12 }),
    sample('quarter', date, { cashFlow: 5 }),
    sample('ttm', date, { cashFlow: 9 }),
    segment,
  ]
  assert.doesNotThrow(() => verifyProse('光伏产品销售毛利率为负', rows))
  assert.throws(() => verifyProse('光伏产品销售毛利率为正', rows))
  assert.throws(() => verifyProse('累计毛利率为负', rows))
  const links = new Set<string>()
  assert.equal(verifyProse('经营现金流为正', rows, links), '累计、单季及滚动经营现金流均为正')
  assert.equal(links.size, 3)
  assert.throws(() => verifyProse('经营现金流仍为正', rows))
  assert.throws(() => verifyProse('经营现金流为正', rows.slice(0, 2)))
})
test('a corroborated turnaround can warrant research despite multiple material risks', () => {
  const rows = [
    sample('cumulative', date, { ...strong, profit: -10, adjustedProfit: -12, coverage: 0.8 }),
    sample('cumulative', sector.priorDate, { ...strong, profit: -20, adjustedProfit: -21 }),
    sample('quarter', date, { profit: -2, cashFlow: 40 }),
    sample('quarter', '2026-06-30', { profit: -7, cashFlow: -10 }),
  ]
  const a = assessResearch(rows, sector, 'ps')
  assert.equal(a.risk, 'highRisk')
  assert.equal(a.priority, 'study')
  assert.equal(a.rebounds.length, 2)
  assert.equal(assessResearch(rows, sector, 'ps', true).priority, 'verify')
})
test('688008 treats fractional percentage points as low and checks each valuation separately', () => {
  const pe = {
    id: 'peTtm',
    date,
    source: 'valuation',
    values: { peTtm: 42.905, count: 726, percentile: 0.964187 },
  }
  const pb = { id: 'pb', date, source: 'valuation', values: { pb: 4, count: 60, percentile: 75 } }
  const rows = [pe, pb]
  assert.match(factBook(rows, 'zh-CN')['peTtm.peTtm'].line, /0.96% · 低分位/)
  assert.doesNotThrow(() => verifyProse('滚动市盈率处于自身历史低分位，市净率处于高分位。', rows))
  for (const line of [
    '滚动市盈率处于自身历史高分位',
    '市盈率和市净率均处低分位',
    'P/E is at a high historical percentile',
  ])
    assert.throws(() => verifyProse(line, rows), /分位/)
  for (const patch of [
    { peTtm: -1 },
    { count: 59 },
    { percentile: NaN },
    { count: Infinity },
    { percentile: 101 },
  ])
    assert.throws(() => verifyProse('市盈率在低分位', [{ ...pe, values: { ...pe.values, ...patch } }]))
})
test('600362 separates local negation, expense ratios and receipts from operating net flows', () => {
  const rows = [
    sample('cumulative', date, {
      capitalExpenditure: 27.77,
      capexRate: 0.6276,
      cashSales: 5768.74,
      cashFlow: 100,
    }),
    sample('cumulative', '2025-09-30', {
      capitalExpenditure: 26.59,
      capexRate: 0.6714,
      cashSales: 6124.36,
      cashFlow: 90,
    }),
  ]
  const text = '资本开支强度回落主要来自收入分母扩大而非购建支出收缩'
  assert.equal(verifyProse(text, rows), text)
  assert.doesNotThrow(() => verifyProse('购建支出并未减少，销售收现下降。若销售收现改善，则继续跟踪。', rows))
  for (const line of [
    text.replace('收缩', '增加'),
    text.replace('回落', '上升'),
    '资本开支未增加',
    '经营现金流增长来自销售收现改善',
    '销售收现比上升',
  ])
    assert.throws(() => verifyProse(line, rows))
})
test('002714 validates both sides of grouped cash reversals and selects the requested comparator', () => {
  const rows = [
    sample('cumulative', date, { cashFlow: -22.24, freeCash: -87.45 }),
    sample('cumulative', '2025-09-30', { cashFlow: 173.51, freeCash: 121.25 }),
  ]
  const line = '累计经营现金流与简化自由现金流均由上年同期净流入转为净流出'
  const refs = new Set<string>()
  assert.equal(verifyProse(line, rows, refs), line)
  assert.deepEqual(
    [...refs],
    rows.map((r) => r.id),
  )
  assert.match(factBook(rows, 'zh-CN')[rows[0].id + '.cashFlow'].line, /净流出/)
  for (const i of [0, 1])
    for (const field of ['cashFlow', 'freeCash']) {
      const bad = structuredClone(rows)
      bad[i].values![field] = i === 0 ? 1 : -1
      assert.throws(() => verifyProse(line, bad))
    }
  assert.throws(() => verifyProse(line, rows.slice(0, 1)))
  const q = [...evidence, sample('quarter', '2025-09-30', { cashFlow: -21 })]
  assert.doesNotThrow(() => verifyProse('单季经营现金流从上季净流入转为净流出', q))
  assert.throws(() => verifyProse('单季经营现金流由上年同期净流入转为净流出', q))
})
test('000002 uses the change in nonrecurring profit to check a claimed contribution', () => {
  const rows = [
    sample('cumulative', date, { profit: -239.4, adjustedProfit: -215.4 }),
    sample('cumulative', '2025-09-30', { profit: -280.2, adjustedProfit: -264.9 }),
  ]
  assert.throws(() => verifyProse('非经常性损益项对亏损收窄形成正向贡献', rows), /非经常性损益/)
  assert.doesNotThrow(() => verifyProse('非经常性损益项对亏损收窄形成负向贡献', rows))
})
test('generic flow reversals require two matching signs and dated comparable amounts', () => {
  const current = sample('quarter', date, { cashFlow: 23.5, freeCash: 17.3 })
  const previous = sample('quarter', '2026-06-30', { cashFlow: -33.7, freeCash: -43.7 })
  const phrase = '单季现金流转正是缓冲'
  const refs = new Set<string>()
  assert.match(verifyProse(phrase, [current, previous], refs), /单季经营现金流与简化自由现金流均转正/)
  assert.equal(refs.size, 2)
  assert.throws(() => verifyProse(phrase, [current]))
  previous.values!.cashFlow = 1
  assert.throws(() => verifyProse(phrase, [current, previous]))
  assert.throws(() => verifyProse('单季经营现金流净额与单季简化自由现金流均转正', [current, previous]))
  assert.doesNotThrow(() => verifyProse('若单季现金流转正，需再核实', [current, previous]))
})
test('002475 separates future validation requirements from realized reversals within one sentence', () => {
  const rows = [
    sample('cumulative', date, { cashFlow: -64.34 }),
    sample('cumulative', '2025-09-30', { cashFlow: 34.78 }),
  ]
  for (const text of [
    '需累计经营现金净额回正验证',
    '倍数假设需后续累计经营现金净额回正支撑',
    '累计经营现金流净额由上年同期为正转负',
    '累计经营现金流由上年同期为正转为本期净流出',
  ])
    assert.equal(verifyProse(text, rows), text)
  for (const text of [
    '累计经营现金净额回正',
    '累计经营现金流净额由上年同期为负转正',
    '累计经营现金流由上年同期为负转为本期净流出',
    '累计经营现金流回正且需累计经营现金净额回正验证',
  ])
    assert.throws(() => verifyProse(text, rows))
})
test('a valuation snapshot alone cannot identify price versus denominator effects', () => {
  const pe = {
    id: 'peTtm',
    date,
    source: 'valuation',
    values: { peTtm: 42.905, count: 726, percentile: 0.964187 },
  }
  assert.match(
    verifyProse('市盈率处于低分位，但低分位源于盈利快速扩张而非估值回落，不等于低估。', [pe]),
    /但仅凭低分位无法区分股价和估值分母变化的影响，不等于低估/,
  )
})
test('a conditional consequence in a filing question does not assert an actual turnaround', () => {
  const rows = [
    sample('cumulative', date, { cashFlow: -64 }),
    sample('cumulative', '2025-09-30', { cashFlow: 34 }),
  ]
  assert.doesNotThrow(() => verifyProse('年末回款能否消化应收与备货，使累计经营现金流转正。', rows))
  assert.throws(() => verifyProse('今年回款改善，使累计经营现金流转正。', rows))
  assert.throws(() => verifyProse('年末回款能否修复待验证，但累计经营现金流已转正。', rows))
})

test('binds period switches, aliases and omitted subjects without leaking a different comparison basis', () => {
  const rows = [
    sample('cumulative', date, { cashFlow: -41, freeCash: 3, cashSales: 8, capitalExpenditure: 6 }),
    sample('cumulative', '2025-09-30', { cashFlow: 3, freeCash: -2, cashSales: 10, capitalExpenditure: 9 }),
    sample('ttm', date, { cashFlow: -46 }),
    sample('ttm', '2025-09-30', { cashFlow: -20 }),
    sample('quarter', date, { cashFlow: -1 }),
    sample('quarter', '2026-06-30', { cashFlow: 25 }),
  ]
  const refs = new Set<string>()
  verifyProse('累计口径营收与扣非利润延续增长，经营现金净额同比走弱、简化自由现金流由负转正。', rows, refs)
  assert.deepEqual(
    [...refs],
    rows.slice(0, 2).map((r) => r.id),
  )
  for (const text of [
    '自制半成品期末余额增加',
    '累计与滚动经营净额为负',
    '销售商品、提供劳务收到的现金同比下降',
    '资本开支同比缩减',
    '累计利润回落且单季经营净额转负',
    '累计经营现金流下降且单季转负',
    '累计经营净额并未转正',
  ])
    assert.doesNotThrow(() => verifyProse(text, rows), text)
  for (const text of [
    '约半成',
    '销售商品、提供劳务收到的现金同比增长',
    '累计及滚动经营净额转负',
    '滚动经营净额转负',
    '累计经营净额并未转负',
    '累计经营现金流下降且单季转正',
    '累计与滚动经营现金流均为正',
    '若存货下降，实际累计经营净额为正',
  ])
    assert.throws(() => verifyProse(text, rows), text)
  assert.throws(() => verifyProse('累计经营现金流及滚动经营净额同步改善，简化自由现金流转正', rows))
  assert.doesNotThrow(() => verifyProse('累计经营现金流下降且单季转负', evidence))
  assert.throws(() =>
    verifyProse(
      '累计与滚动经营净额转负',
      rows.filter((r) => r.source !== 'ttm'),
    ),
  )
})
test('separates quarterly growth rates from positive earnings and validates every conjunct', () => {
  const q = (date: string, revenueGrowth: number, profitGrowth: number) =>
    sample('quarter', date, {
      revenue: 500,
      profit: 66,
      netProfit: 80,
      profitGrowth,
      netProfitGrowth: profitGrowth,
      revenueGrowth,
    })
  const rows = [q(date, -10, -20), q('2026-06-30', 12, 26), q('2025-09-30', -2, -3)]
  const refs = new Set<string>()
  assert.match(verifyProse('单季营收与利润同比转负', rows, refs), /同比增速转负/)
  assert.deepEqual(
    [...refs],
    rows.slice(0, 2).map((r) => r.id),
  )
  assert.throws(() => verifyProse('单季营收与利润同比转负', [q(date, 10, -20), rows[1]]))
  assert.throws(() => verifyProse('单季归母利润转负', rows))
  assert.doesNotThrow(() => verifyProse('单季归母利润同比增速转负', rows))
})

test('only repair a combined reversal with one real flip and a proven continuing sign', () => {
  const rows = [
    sample('cumulative', date, { cashFlow: 9, freeCash: 3 }),
    sample('cumulative', '2025-09-30', { cashFlow: 4, freeCash: -2 }),
  ]
  const text = '累计经营净额与简化自由现金流转正'
  assert.throws(() => verifyProse(text, rows))
  const repairs: string[] = []
  const rendered = renderFacts(text, [], [], {}, rows, (_, after) => repairs.push(after))
  assert.equal(rendered.text, '累计经营现金流仍为正，累计简化自由现金流转正')
  assert.deepEqual(repairs, [rendered.text])
  assert.deepEqual(
    rendered.refs,
    rows.map((r) => r.id),
  )
  assert.throws(() => renderFacts(text, [], [], {}, rows.slice(0, 1)))
  assert.throws(() => renderFacts(text.replace('转正', '转负'), [], [], {}, rows))
  assert.equal(renderFacts('若' + text, [], [], {}, rows).text, '若' + text)
})

test('absolute sign flips stay separate from rate shorthand and conditional clauses', () => {
  const rows = [sample('quarter', date, { profit: -10 }), sample('quarter', '2025-09-30', { profit: 7 })]
  assert.equal(verifyProse('单季归母净利润同比转负', rows), '单季归母净利润同比转负')
  assert.throws(() => verifyProse('单季归母净利润同比增速转负', rows))
  assert.throws(() => verifyProse('若累计回款改善，经营净额转负', evidence))
  assert.throws(() => verifyProse('累计经营净额增加且单季转负', evidence))
  assert.throws(() => verifyProse('累计经营现金流下降源于购建支出增加', evidence))
  assert.doesNotThrow(() => verifyProse('累计经营现金流下降，购建支出影响简化自由现金流', evidence))
})
test('joint YTD and quarterly growth uses like quarters while explicit standalone sequential changes stay sequential', () => {
  const rows = [
    ...evidence.slice(0, 2),
    sample('quarter', date, { cashFlow: 147 }),
    sample('quarter', '2026-06-30', { cashFlow: 154 }),
    sample('quarter', '2025-09-30', { cashFlow: 111 }),
  ]
  assert.throws(() => verifyProse('累计及单季经营现金流增长', rows))
  rows[0] = { ...rows[0], values: { cashFlow: 500 } }
  assert.doesNotThrow(() => verifyProse('累计及单季利润、经营现金流大幅增长', rows))
  assert.throws(() => verifyProse('单季经营现金流环比增长', rows))
  assert.doesNotThrow(() =>
    verifyProse('若扣非盈利走弱，并伴随应收回收放慢或累计经营现金流明显回落，则下调', rows),
  )
})
