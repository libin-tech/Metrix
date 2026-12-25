import { test } from 'node:test'
import assert from 'node:assert/strict'
import { filingAmounts, reconcileFiling } from '../server/market/filingAmounts.js'
import { mergeStatements, financialSeries } from '../shared/financialDiagnosis.js'
import { researchSignal } from '../server/ai/researchSignal.js'
import { briefInputs, answerInputs, reviewInput } from '../server/ai/researchPrompt.js'
import { factBook, verifyProse, validatedGeneration } from '../server/ai/researchFacts.js'
import { Problem } from '../server/core.js'
import { chapters, type Citation, type GenerationStats } from '../shared/researchBrief.js'
import type { IndustryAnalysis } from '../shared/researchModels.js'

const date = '2026-09-30',
  disclosed = '2026-10-21'
const page = `项目 本报告期 本报告期比上年同期增减 年初至报告期末 年初至报告期末比上年同期增减
营业收入（千元） 165,220,844 58.58% 442,137,424 56.19%
归属于上市公司股东的净利润（千元） 21,246,061 14.54% 64,530,063 31.60%
归属于上市公司股东的扣除非经
常性损益的净利润（千元） 18,862,482 14.86% 57,875,782 32.68%`
const table = { ...filingAmounts([page], date)!, disclosed, url: 'https://example.test/source.pdf' }
const rows = () =>
  mergeStatements({
    profitabilityHistory: [
      { date, disclosed, values: { profit: 64530063000, revenue: 442137424000, adjustedProfit: 57875781000 } },
      { date: '2026-06-30', values: { adjustedProfit: 39013300000 } },
    ],
  })
test('verified YTD amount replaces conflicting secondary value before derivation and keeps both sources', () => {
  const raw = rows()
  assert.equal(table.adjustedProfit, 57875782000)
  reconcileFiling(raw[0], table)
  assert.equal(raw[0].values.adjustedProfit, table.adjustedProfit)
  assert.equal(raw[0].conflicts.adjustedProfit, 57875781000)
  assert.equal(raw[0].filing?.url, table.url + '#page=1')
  assert.equal(financialSeries(raw, 'quarter')[0].values.adjustedProfit, 18862482000)
})
test('no correction when any anchor, period, unit, date or restatement basis is unsafe', () => {
  for (const patch of [
    { adjustedProfit: 1 },
    { profit: 1 },
    { revenue: 1 },
    { period: '2026-06-30' },
    { disclosed: '2026-10-24' },
  ]) {
    const [row] = rows()
    reconcileFiling(row, { ...table, ...patch })
    assert.equal(row.filing, undefined)
    assert.equal(row.values.adjustedProfit, 57875781000)
  }
  for (const invalid of [
    page.replaceAll('（千元）', ''),
    page.replace('年初至报告期末 年初至报告期末', '累计'),
    '调整后 ' + page,
    page.replace('57,875,782', '--'),
  ])
    assert.equal(filingAmounts([invalid], date), undefined)
  assert.equal(filingAmounts([page], '2026-03-31'), undefined)
})
const industry: IndustryAnalysis = {
  type: 'manufacturing',
  date,
  disclosed,
  current: {},
  prior: {},
  priorDate: '2025-09-30',
}
const evidence: Citation[] = [
  {
    id: 'c',
    source: 'cumulative',
    date,
    values: {
      profit: 60,
      profitGrowth: 20,
      revenue: 120,
      revenueGrowth: 30,
      adjustedGrowth: 21,
      roe: 12,
      cashFlow: 15,
      grossMargin: 20,
      freeCash: 6,
      researchFee: 41,
    },
  },
  {
    id: 'p',
    source: 'cumulative',
    date: industry.priorDate,
    values: { cashFlow: 20, grossMargin: 21, freeCash: 10, roe: 11, researchFee: 32 },
  },
]
test('screen is independent of model label and distinguishes risk, quality, incomplete inputs and banks', () => {
  const signal = (values: Record<string, number | null>, sector = industry) =>
    researchSignal(
      [{ ...evidence[0], values: { ...evidence[0].values, ...values } }, evidence[1]],
      sector,
      'risk',
    )
  assert.equal(signal({}).level, 'caution')
  assert.equal(researchSignal(evidence, industry, 'growth').level, 'verify')
  assert.equal(signal({ profit: null }).level, 'insufficient')
  assert.equal(signal({ cashFlow: 21 }).level, 'study')
  assert.equal(signal({ cashFlow: 20 }).level, 'monitor')
  assert.equal(
    signal(
      { cashFlow: null },
      {
        ...industry,
        type: 'bank',
        current: { netInterestMargin: 1.8, badLoans: 1, provisionCoverage: 300 },
        prior: { netInterestMargin: 2, badLoans: 0.9, provisionCoverage: 340 },
      },
    ).reason,
    'creditDeterioration',
  )
})
test('lens selection removes unrelated fields without deleting saved evidence or repeating formatted facts', () => {
  const e = [...evidence, { id: 'title', source: 'announcements', date, detail: 'title' }]
  const balanced = briefInputs(e, 'general', 'balanced', chapters)
  assert.equal(balanced.evidence[1].values?.researchFee, undefined)
  assert.equal(briefInputs(e, 'general', 'growth', chapters).evidence[1].values?.researchFee, 32)
  assert.equal(balanced.evidence.length, 2)
  assert.equal(briefInputs(e, 'bank', 'balanced', chapters).evidence[0].values?.cashFlow, undefined)
  assert.equal(e[1].values?.researchFee, 32)
  const answers = answerInputs(e, 'general', factBook(e, 'zh-CN'))
  assert.ok(answers.factBook.includes('c.profit'))
  assert.ok(!JSON.stringify(answers.factBook).includes('亿元'))
})
test('review retains changed values and omits unchanged ones including identical prior facts', () => {
  const facts = { flags: [], checked: 1, values: { cashFlow: 1, profit: 2 }, marketDate: date }
  const r = reviewInput({
    previous: facts,
    current: { ...facts, values: { cashFlow: null, profit: 2 } },
    conclusion: 'verify',
    tracking: 'a',
    risks: 'b',
    summary: 'c\n1',
    period: date,
    version: 1,
    due: date,
    created: date,
  })
  assert.deepEqual(r?.previous.values, { cashFlow: 1 })
  assert.deepEqual(r?.current.values, { cashFlow: null })
  assert.equal(r?.summary, 'c')
})
test('rendering translates internal labels and preserves English prose and PB basis', () => {
  assert.equal(
    verifyProse('选择caution，scenarioInput中的profit待核查。'),
    '选择风险关注，情景假设中的归母净利润待核查。',
  )
  assert.equal(verifyProse('Monitor profit growth.'), 'Monitor profit growth.')
  assert.throws(() => verifyProse('资金来自factBook'))
  const b = factBook(
    [
      {
        id: 's',
        source: 'scenarioInput',
        topic: 'base',
        detail: 'PB',
        date,
        values: { scenarioEquity: 200000000, scenarioGrowth: 5, scenarioMultiple: 1.2 },
      },
    ],
    'zh-CN',
  )
  assert.match(b['s.scenarioEquity'].line, /净资产增速 5.00%/)
})
test('repair totals usage across attempts and records only failure categories', async () => {
  const stats: GenerationStats = { tokens: 0, attempts: 0, inputChars: 0, failures: [], elapsedMs: 0 }
  type Args = Parameters<typeof validatedGeneration>
  const mock = {
    run: async () => ({ content: stats.attempts === 1 ? 'answer 123' : 'ok', tokens: 15 }),
  } as unknown as Args[0]
  assert.equal(
    await validatedGeneration(
      mock,
      {} as Args[1],
      [{ role: 'user', content: 'private question' }],
      verifyProse,
      stats,
    ),
    'ok',
  )
  assert.equal(stats.tokens, 30)
  assert.equal(stats.attempts, 2)
  assert.deepEqual(stats.failures, ['metric'])
  assert.ok(!JSON.stringify(stats).includes('private'))
  const fail = {
    run: async () => {
      throw new Problem('上游服务返回 HTTP 429', 502)
    },
  } as unknown as Args[0]
  await assert.rejects(
    validatedGeneration(fail, {} as Args[1], [], verifyProse, stats),
    (e: Problem) => e.status === 429,
  )
  assert.equal(stats.attempts, 3)
  assert.equal(stats.failures.at(-1), 'limit')
})

test('P/B wording is checked against book value and peer samples must match the cited denominator', async () => {
  const { parseBrief } = await import('../server/ai/researchBrief.js')
  const inputs: Citation[] = [
    ...evidence,
    { id: 'peer', source: 'industryPosition', date, values: { profit: 120, rank: 1, count: 19 } },
    {
      id: 'scenario0',
      source: 'scenarioInput',
      detail: 'PB',
      topic: 'bear',
      date,
      values: { scenarioEquity: 300000000, scenarioGrowth: 5 },
    },
  ]
  const render = (peer: string) =>
    parseBrief(
      JSON.stringify({
        conclusion: 'monitor',
        sections: chapters.map((chapter) => ({
          chapter,
          text:
            chapter === 'competition'
              ? peer
              : chapter === 'scenarios'
                ? '情景分别假设盈利下滑、持平与改善。'
                : '核查现金流。',
          refs: ['c', 'peer', 'scenario0'],
        })),
      }),
      'balanced',
      inputs,
    )
  const report = render('样本为同行业19家公司。')
  const scenario = report.sections.find((s) => s.chapter === 'scenarios')!
  assert.match(scenario.text, /净资产增速/)
  assert.doesNotMatch(scenario.text, /盈利下滑/)
  assert.match(report.sections.find((s) => s.chapter === 'competition')!.text, /排名 1\/19/)
  assert.throws(() => render('样本为同行业20家公司。'))
})

test('low reasoning effort only applies to research on the supported DeepSeek gateway', async (t) => {
  const { generate } = await import('../server/ai/protocols.js')
  const { aiSchema } = await import('../server/config.js')
  const model = aiSchema.parse({
    modelName: 'deepseek-v4-flash-ga-260731',
    modelType: 'OPENAI',
    apiBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
  })
  const efforts: unknown[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, init: RequestInit) => {
    efforts.push(JSON.parse(String(init.body)).reasoning_effort)
    return Response.json({ choices: [{ message: { content: 'ok' } }] })
  })
  const messages = [{ role: 'user' as const, content: 'test' }]
  await generate(model, messages, { research: true, reasoningEffort: 'low' })
  await generate(model, messages, { reasoningEffort: 'low' })
  await generate({ ...model, apiBaseUrl: 'https://example.com/v1' }, messages, {
    research: true,
    reasoningEffort: 'low',
  })
  await generate({ ...model, modelName: 'deepseek-v4-1-flash-economy-261214' }, messages, {
    research: true,
    reasoningEffort: 'low',
  })
  assert.deepEqual(efforts, ['low', undefined, undefined, 'low'])
})

test('period-end balances are not described as YTD flows and conversion thresholds require two observations', async () => {
  const { renderFacts } = await import('../server/ai/researchFacts.js')
  const rows = evidence.map((e, i) => ({ ...e, values: { contractLiabilities: 3e8, salesCashRatio: 109 - i } }))
  const book = factBook(rows, 'zh-CN')
  assert.match(book['c.contractLiabilities'].line, /期末/)
  const text = '销售收现比仍超过百分之百'
  const result = renderFacts(text, ['c'], [], book, rows)
  assert.match(result.text, /109.00%/)
  assert.match(result.text, /108.00%/)
  assert.deepEqual(result.refs, ['c', 'p'])
  assert.throws(() => renderFacts(text, ['c'], [], book, rows.slice(0, 1)))
})

test('qualifies the only negative cash series and binds the corresponding quarter', async () => {
  const { renderFacts } = await import('../server/ai/researchFacts.js')
  const items = [evidence[0], { id: 'q', source: 'quarter', date, values: { freeCash: -2e8, cashFlow: 1e8 } }]
  const result = renderFacts('若毛利改善且现金流回正可复核。', ['c'], [], factBook(items, 'zh-CN'), items)
  assert.match(result.text, /单季简化自由现金流回正/)
  assert.deepEqual(result.refs, ['c', 'q'])
})
