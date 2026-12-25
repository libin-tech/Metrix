import { blindForm } from './researchBlindForm.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chapters, type GenerationStats, type BriefContext } from '../shared/researchBrief.js'
import { mergeStatements } from '../shared/financialDiagnosis.js'
import { industryAnalysis, valuationBase, defaultAssumptions } from '../shared/researchModels.js'
import { researchBalance } from '../shared/researchBalance.js'
import { studyTests } from '../server/ai/researchStudy.js'
import { researchDecision, reviewReason } from '../server/ai/researchPolicy.js'
import { generateResearch, researchMessages, scenarioEvidence } from '../server/ai/researchBrief.js'
import { verifyProse } from '../server/ai/researchFacts.js'
import { checkpoints } from '../server/ai/researchTracking.js'
import { Problem } from '../server/core.js'
import type { Models } from '../server/ai/model.js'
import {
  blindPackets,
  ratings,
  prepareCases,
  scoreEvaluation,
  pairedSchedule,
  runObservation,
  type Observation,
  type Snapshot,
} from './researchEvaluation.js'

const date = '2026-09-30',
  prior = '2025-09-30'
const latest = {
  profit: 20,
  adjustedProfit: 18,
  coreRatio: 90,
  revenue: 200,
  roe: 17,
  cashFlow: 24,
  freeCash: 18,
  coverage: 2,
  cashRatio: 1.2,
  researchFee: 12,
  rdRate: 6,
  capitalExpenditure: 6,
  capexRate: 3,
}
const before = {
  ...latest,
  revenue: 100,
  profit: 10,
  adjustedProfit: 9,
  cashFlow: 12,
  freeCash: 10,
  roe: 10,
  researchFee: 10,
  rdRate: 10,
  capitalExpenditure: 2,
  capexRate: 2,
}
function snapshot(code = '600000.SH', patch: Record<string, number> = {}): Snapshot {
  const values = { ...latest, ...patch }
  const periods = mergeStatements({
    profitabilityHistory: [
      { date, values },
      { date: prior, values: before },
    ],
  })
  const diagnosis = { sector: 'general' as const, industry: 'hidden', missing: [], periods }
  const row = (date: string, values: Record<string, number>) => ({
    date,
    id: 'cumulative' + date,
    source: 'cumulative',
    values,
    detail: 'identifying text',
  })
  const context: BriefContext = {
    diagnosis,
    classification: [],
    peers: [],
    peerPeriod: '',
    industryModel: industryAnalysis(diagnosis, 'chips', []),
    valuationBase: valuationBase(diagnosis, [], []),
    revision: 'rev',
    evidence: [row(date, values), row(prior, before)],
    valuations: [],
  }
  return { code, perspective: 'balanced', locale: 'zh-CN', asOf: '2026-11-02', context }
}
function answer(conclusion = 'verify') {
  return JSON.stringify({
    conclusion,
    sections: chapters.map((chapter) => ({ chapter, text: '核对回款质量。', refs: ['cumulative' + date] })),
  })
}
const stats = (): GenerationStats => ({ attempts: 0, inputChars: 0, elapsedMs: 0, tokens: 0, failures: [] })
function mockModel(...answers: (string | Error)[]) {
  return {
    run: async () => {
      const next = answers.shift()
      if (next instanceof Error) throw next
      assert.ok(next)
      return { content: next, tokens: 11 }
    },
  } as unknown as Models
}
const model = { modelName: 'fixture' } as ReturnType<Models['current']>
test('splits declining spending intensity into a larger numerator and a growing denominator', () => {
  const { context } = prepareCases([snapshot()])[0]
  const a = context.assessment!
  const row = a.balance.spending[0]
  assert.equal(row.amountEffect, 2)
  assert.equal(row.revenueEffect, -6)
  assert.equal(row.rate - row.priorRate, row.amountEffect + row.revenueEffect)
  assert.equal(researchBalance({ ...latest, revenue: 0 }, before, {}, context.industryModel).spending.length, 0)
  assert.throws(() => verifyProse('累计研发费用减少', context.evidence))
  assert.throws(() => verifyProse('累计资本开支强度回落', context.evidence))
  assert.doesNotThrow(() =>
    verifyProse(
      '累计研发费用率下降，研发费用增加。若现金改善，同时资本开支强度回落，则再核实。',
      context.evidence,
    ),
  )
  const items = checkpoints(context.evidence, context.industryModel, 'zh-CN')
  assert.ok(items.every((t) => !['rdRate', 'capexRate'].includes(t.metric)))
})
test('a soft warning alone does not block study. Material quarterly declines and poor cash conversion do', () => {
  const { context } = prepareCases([snapshot()])[0]
  assert.equal(context.assessment?.priority, 'study')
  assert.equal(reviewReason(context, 'balanced', { conclusion: 'verify' }), 'weighSupport')
  assert.equal(reviewReason(context, 'risk', { conclusion: 'verify' }), undefined)
  const withQ = snapshot()
  withQ.context.evidence.push({
    id: 'q',
    source: 'quarter',
    date,
    values: { profitGrowth: -21, adjustedGrowth: -19 },
  })
  const quarter = prepareCases([withQ])[0].context.assessment!
  assert.equal(quarter.priority, 'verify')
  assert.ok(quarter.balance.barriers.includes('quarterBreak'))
  const mild = prepareCases([snapshot('600003.SH', { adjustedProfit: 8.98, adjustedGrowth: -0.22 })])[0]
  assert.equal(mild.context.assessment.priority, 'monitor')
  const poor = prepareCases([snapshot('600001.SH', { cashFlow: 4, cashRatio: 0.2, freeCash: -2 })])[0].context
    .assessment!
  assert.equal(poor.priority, 'verify')
  assert.equal(poor.risks.filter((r) => r.group === 'conversionRisk').length, 1)
})
test('reassessment is symmetric, bounded, auditable and never rewrites the model label by rule', async () => {
  const run = async (sample: Snapshot, ...answers: (string | Error)[]) => {
    const { context } = prepareCases([sample])[0]
    const usage = stats()
    const result = await generateResearch(
      mockModel(...answers),
      model,
      researchMessages(context, 'balanced', 'zh-CN', sample.code),
      context,
      'balanced',
      'zh-CN',
      usage,
    )
    assert.equal(usage.attempts, answers.length)
    return { result, usage }
  }
  const changed = await run(snapshot(), answer(), answer('study'))
  assert.equal(changed.result.conclusion, 'study')
  assert.deepEqual(changed.result.reassessment, { reason: 'weighSupport', first: 'verify', status: 'changed' })
  assert.equal(changed.usage.tokens, 22)
  assert.equal((await run(snapshot(), answer(), answer())).result.reassessment?.status, 'retained')
  const fallback = await run(snapshot(), answer(), new Problem('HTTP 429', 429))
  assert.equal(fallback.result.reassessment?.status, 'unavailable')
  assert.equal(fallback.result.conclusion, 'verify')
  const invalid = await run(snapshot(), answer(), '{"sections":[]}')
  assert.equal(invalid.result.reassessment?.status, 'unavailable')
  assert.equal(invalid.result.conclusion, 'verify')
  assert.deepEqual(fallback.usage.failures, ['limit'])
  const corrected = await run(snapshot(), '{"conclusion":"study","sections":[]}', answer(), answer('study'))
  assert.equal(corrected.result.reassessment?.status, 'changed')
  assert.equal(corrected.usage.tokens, 33)
  assert.equal(fallback.result.reassessment?.failure, 'limit')
  assert.equal(invalid.result.reassessment?.failure, 'structure')
  assert.deepEqual(
    corrected.usage.judgments?.map((r) => [r.stage, r.conclusion, r.validated]),
    [
      ['initial', 'study', false],
      ['correction', 'verify', true],
      ['review', 'study', true],
    ],
  )
  const danger = snapshot('600002.SH', { profit: -10, adjustedProfit: -8, cashFlow: -10, coverage: 0.2 })
  assert.equal(
    (await run(danger, answer('study'), answer('caution'))).result.reassessment?.reason,
    'weighStress',
  )
})
test('blind export excludes identities, previous calls, duplicate inputs and non-balanced lenses', () => {
  const sample = snapshot()
  const cases = prepareCases([
    sample,
    sample,
    { ...sample, perspective: 'risk' },
    { ...sample, perspective: 'statements' },
  ])
  const rows = blindPackets(cases)
  assert.equal(rows.length, 1)
  assert.doesNotMatch(JSON.stringify(rows), /600000|hidden|identifying|priority|study|verify|http/)
  const html = blindForm(rows)
  assert.doesNotMatch(html, /600000|identifying text|hidden company|priority|https?:/)
  assert.match(html, /导出评分/)
  const bad = snapshot()
  bad.context.diagnosis.periods[0].notices.revenue = '2026-11-03'
  assert.throws(() => prepareCases([bad]))
  assert.throws(() => ratings(cases, []))
  assert.throws(() => prepareCases([{ ...sample, asOf: '2026-01-01' }]))
  assert.deepEqual(
    pairedSchedule(cases, 2).map((t) => t.arm),
    ['previous', 'current', 'current', 'previous'],
  )
  assert.throws(() => pairedSchedule(cases, 1))
})
test('prompt arms share identical company data and use frozen dates and independent generations', async () => {
  const [sample] = prepareCases([snapshot()])
  const prompts = (['previous', 'current'] as const).map((arm) =>
    researchMessages(sample.context, 'balanced', sample.locale, sample.code, undefined, arm, sample.asOf),
  )
  const [a, b] = prompts.map((p) => JSON.parse(p[1].content))
  assert.equal(b.asOf, sample.asOf)
  assert.deepEqual(a.evidence, b.evidence)
  assert.equal(b.review, undefined)
  assert.ok(b.evidenceGroups.spending.length)
  assert.doesNotMatch(prompts[1][1].content, /“重点研究”|"priority":/)
  const prev = await runObservation(mockModel(answer()), model, sample, 'previous', 1)
  assert.equal(prev.stats?.attempts, 1)
  const next = await runObservation(mockModel(answer(), answer('study')), model, sample, 'current', 1)
  assert.equal(next.first, 'verify')
  assert.equal(next.conclusion, 'study')
})
test('only complete pairs count. Company weights do not change with extra runs and missing denominators stay null', () => {
  const cases = prepareCases([snapshot(), snapshot('600001.SH')])
  const grades = cases.map((c) => ({ id: c.id, conclusion: 'study' as const }))
  const draw = (i: number, round: number, variant: 'study' | 'verify'): Observation[] => [
    { id: cases[i].id, round, model: 'm', arm: 'previous', conclusion: 'verify' },
    { id: cases[i].id, round, model: 'm', arm: 'current', conclusion: variant },
  ]
  const draws = [
    ...draw(0, 1, 'study'),
    ...draw(0, 2, 'verify'),
    ...draw(1, 1, 'study'),
    draw(1, 2, 'study')[0],
  ]
  const r = scoreEvaluation(cases, grades, draws).overall
  assert.equal(r.pairs, 3)
  assert.equal(r.previous.study.missed.rate, 1)
  assert.equal(r.current.study.missed.rate, 0.25)
  assert.equal(r.current.instability.rate, 1)
  assert.equal(r.current.instability.companies, 1)
  assert.equal(r.current.caution.missed.rate, null)
  assert.equal(r.current.study.falseAlarm.rate, null)
  assert.throws(() => scoreEvaluation(cases, grades, [...draws, draws[0]]))
  assert.throws(() => scoreEvaluation(cases, grades, [draws[0], { ...draws[1], model: 'other' }]))
})

test('P/B and P/S comparison prompts do not inherit an earnings margin assumption', () => {
  const { context } = snapshot()
  const base = { ...context.valuationBase, sales: 200, book: 150 }
  for (const method of ['ps', 'pb'] as const) {
    const inputs = scenarioEvidence(defaultAssumptions(base, method), { ...context, valuationBase: base })
    assert.equal(inputs.length, 3)
    assert.ok(inputs.every((e) => e.values?.scenarioMargin === undefined && e.detail === method.toUpperCase()))
  }
})
test('independent priority and risk preserve supported high-risk research and quarantine unsupported optimism', async () => {
  const [sample] = prepareCases([
    snapshot('600003.SH', { cashFlow: 4, cashRatio: 0.2, freeCash: -2, coverage: 0.45 }),
  ])
  const { context } = sample
  const study = (riskLevel: string) => JSON.stringify({ ...JSON.parse(answer('study')), riskLevel })
  const run = (data: BriefContext, ...replies: (string | Error)[]) =>
    generateResearch(
      mockModel(...replies),
      model,
      researchMessages(data, 'balanced', 'zh-CN', sample.code),
      data,
      'balanced',
      'zh-CN',
      stats(),
    )
  const high = study('highRisk')
  const low = study('lowRisk')
  const unsupported = await run(context, low, high)
  assert.equal(unsupported.decision?.blocker, 'missingTest')
  const studyCase = {
    purpose: 'riskInvestigation',
    question: '经营净额下滑后回款能否覆盖短债？',
    ref: 'cumulative' + date,
    metric: 'cashFlow',
    direction: 'down',
    repaymentRef: 'current-debt',
    restrictionRef: 'current-debt',
  }
  const valid = JSON.stringify({ ...JSON.parse(high), studyCase })
  assert.equal((await run(context, low, valid)).decision?.blocker, 'missingFunding')
  const funded = structuredClone(context)
  Object.assign(funded.evidence[0].values!, { cashAssets: 45, shortDebt: 100 })
  const doc = {
    id: 'current-debt',
    source: 'filingExcerpt',
    date,
    detail: '公司以经营回款偿还借款，银行授信额度存在期限限制。',
  }
  funded.evidence.push(doc)
  const documented = (text: string) => {
    const data = JSON.parse(text)
    data.sections.find((s: { chapter: string }) => s.chapter === 'risks').refs.push(doc.id)
    return JSON.stringify({
      ...data,
      findings: [{ ref: doc.id, impact: '回款用于偿债', verify: '授信期限是否匹配' }],
    })
  }
  const planned = structuredClone(funded)
  planned.evidence.at(-1)!.detail = '拟以自有资金偿还借款，正在申请授信额度。'
  assert.equal((await run(planned, documented(low), documented(valid))).decision?.blocker, 'missingFunding')
  const approved = await run(funded, documented(low), documented(valid))
  assert.equal(approved.reassessment?.reason, 'weighStress')
  assert.deepEqual(approved.decision, {
    priority: 'study',
    risk: 'highRisk',
    eligibleForStudy: true,
    purpose: 'riskInvestigation',
    shortfall: 55,
  })
  for (const second of [low, new Problem('HTTP 429', 429)]) {
    const pending = await run(context, low, second)
    assert.equal(pending.decision?.priority, 'pendingReview')
    assert.equal(pending.decision?.risk, 'highRisk')
    assert.equal(pending.decision?.eligibleForStudy, false)
  }
  const weak = prepareCases([snapshot('600002.SH', { adjustedProfit: 7 })])[0].context
  const repeated = await run(weak, low, low)
  assert.equal(repeated.reassessment?.reason, 'weighEvidence')
  assert.equal(repeated.reassessment?.status, 'unresolved')
  assert.equal(repeated.decision?.eligibleForStudy, false)
  const corrected = await run(weak, '{"sections":[]}', low, low)
  assert.equal(corrected.decision?.priority, 'pendingReview')
  const obs = await runObservation(mockModel(low, low), model, sample, 'current', 1)
  assert.equal(obs.conclusion, undefined)
  const grades = [{ id: sample.id, conclusion: 'study' as const, materialRisk: true }]
  const result = scoreEvaluation([sample], grades, [obs])
  assert.equal(result.pendingRate, 1)
  assert.equal(result.unresolvedReviewRate, 1)
  assert.equal(result.reviews, 1)
  assert.equal(result.overall.pairs, 0)
  const scored = scoreEvaluation([sample], grades, [
    { ...obs, arm: 'previous', failure: undefined, decision: undefined, conclusion: 'study' },
    await runObservation(
      mockModel(documented(low), documented(valid)),
      model,
      { ...sample, context: funded },
      'current',
      1,
    ),
  ])
  assert.equal(scored.unresolvedReviewRate, 0)
  assert.equal(scored.overall.raw.caution.missed.rate, 1)
  assert.equal(scored.overall.rule.caution.missed.rate, 0)
  assert.equal(scored.overall.current.study.missed.rate, 0)
  assert.equal(scored.overall.current.caution.missed.rate, 0)
  assert.equal(scored.overall.initial.caution.missed.rate, 1)
})
test('cash comparisons keep YTD and TTM separate and financial companies use their own channels', () => {
  const data = snapshot()
  data.context.evidence.push(
    { id: 't', source: 'ttm', date, values: { cashFlow: 15, freeCash: 2 } },
    { id: 't0', source: 'ttm', date: prior, values: { cashFlow: 45, freeCash: 8 } },
  )
  const channels = prepareCases([data])[0].context.assessment.transmission
  assert.equal(channels.find((c) => c.channel === 'rollingChannel')?.state, 'observedPressure')
  assert.equal(channels.find((c) => c.channel === 'cashChannel')?.state, 'incompleteChannel')
  data.context.industryModel = {
    ...data.context.industryModel,
    type: 'bank',
    current: { badLoans: 2 },
    prior: { badLoans: 1 },
  }
  const bank = prepareCases([data])[0].context.assessment.transmission
  assert.deepEqual(
    bank.map((c) => c.channel),
    ['earningsChannel', 'sectorChannel'],
  )
  assert.equal(bank[1].state, 'observedPressure')
})

test('working capital is assessed relative to sales, investment spending does not impair operating cash by itself', () => {
  const data = snapshot('600006.SH', { cashFlow: 10, receivables: 45, inventory: 31, prepayments: 8 })
  Object.assign(data.context.evidence[1].values!, { receivables: 20, inventory: 18, prepayments: 3 })
  const { context } = prepareCases([data])[0]
  const a = context.assessment
  assert.ok(a.balance.barriers.includes('workingCapitalBreak'))
  assert.deepEqual(
    a.transmission.find((r) => r.channel === 'workingCapitalChannel')?.changes.map((x) => x.adverse),
    [true, false, true],
  )
  assert.equal(a.transmission.find((r) => r.channel === 'investmentChannel')?.state, 'investmentChange')
  const report = { conclusion: 'study' as const, riskLevel: 'mediumRisk' as const }
  assert.equal(researchDecision(context, report)?.blocker, 'missingTest')
  const c = {
    purpose: 'durableGrowth' as const,
    question: '应收占用是否继续恶化？',
    metric: 'receivables',
    direction: 'up' as const,
    ref: 'cumulative' + date,
  }
  assert.equal(researchDecision(context, { ...report, studyCase: c })?.eligibleForStudy, true)
  for (const mismatch of [
    { ref: 'cumulative' + prior },
    { metric: 'revenue' },
    { direction: 'down' as const },
    { purpose: 'turnaround' as const },
  ]) {
    assert.equal(
      researchDecision(context, { ...report, studyCase: { ...c, ...mismatch } })?.blocker,
      'missingTest',
    )
  }
})
test('persistent margin and return erosion and a widening trailing deficit trigger independent checks', () => {
  const data = snapshot('600007.SH', { grossMargin: 15, roe: 8, coverage: 0.8 })
  data.context.evidence[1].values!.grossMargin = 20
  data.context.evidence.push(
    { id: 't', source: 'ttm', date, values: { freeCash: -12, grossMargin: 18, roe: 9 } },
    { id: 't0', source: 'ttm', date: prior, values: { freeCash: -4, grossMargin: 20, roe: 10 } },
  )
  const { context } = prepareCases([data])[0]
  assert.ok(['rollingBreak', 'returnBreak'].every((k) => context.assessment.balance.barriers.includes(k)))
  assert.equal(context.assessment.risk, 'highRisk')
  assert.ok(studyTests(context).some((t) => t.metric === 'freeCash' && t.ref === 't'))
})
test('financial tests bind to sector indicators and independent insurance pressures', () => {
  const data = snapshot('600008.SH', { profit: 3, profitGrowth: -70 })
  const current = { newBusinessMargin: 20, newBusinessValue: 32, investmentReturn: 3 }
  const earlier = { newBusinessMargin: 25, newBusinessValue: 40, investmentReturn: 4 }
  data.context.industryModel = { ...data.context.industryModel, type: 'insurance', current, prior: earlier }
  data.context.evidence.push(
    { id: 'i', source: 'industryModel', date, values: current },
    { id: 'i0', source: 'industryModel', date: prior, values: earlier },
  )
  const { context } = prepareCases([data])[0]
  assert.equal(context.assessment.risk, 'highRisk')
  const choices = studyTests(context)
  assert.equal(choices.length, 3)
  assert.ok(choices.every((t) => t.ref === 'i' && t.direction === 'down'))
  assert.ok(context.assessment.risks.some((r) => r.group === 'investmentRisk' && r.material))
})
