import { elevated } from '../shared/researchEvidence.js'
import { createHash, randomUUID, randomInt } from 'node:crypto'
import {
  conclusions,
  type BriefContext,
  type ResearchBrief,
  type Perspective,
} from '../shared/researchBrief.js'
import { assessResearch } from '../shared/researchAssessment.js'
import { financialTypes } from '../shared/researchModels.js'
import { researchMessages, generateResearch, hasConflict } from '../server/ai/researchBrief.js'
import { errorKind } from '../server/ai/researchFacts.js'
import type { Models } from '../server/ai/model.js'
import type { GenerationStats } from '../shared/researchBrief.js'

type Label = ResearchBrief['conclusion']
export type Snapshot = {
  code: string
  asOf: string
  locale: string
  perspective: Perspective
  context: BriefContext
}
export type Arm = 'previous' | 'current'
export type Grade = { id: string; conclusion: Label; materialRisk?: boolean }
export interface Observation {
  id: string
  arm: Arm
  round: number
  model: string
  conclusion?: Label
  first?: Label
  initialRisk?: boolean
  rulePriority?: string
  ruleRisk?: string
  reviewedLabel?: Label
  reviewedRisk?: ResearchBrief['riskLevel']
  reviewFailure?: string
  localRepairs?: number
  reviewStatus?: NonNullable<ResearchBrief['reassessment']>['status']
  decision?: ResearchBrief['decision']
  failure?: string
  stats?: GenerationStats
}
export const fingerprint = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
const arms: Arm[] = ['previous', 'current']
export function prepareCases(input: Snapshot[]) {
  const seen = new Set<string>()
  return input
    .filter((x) => x.perspective === 'balanced')
    .flatMap(({ code, context, locale, asOf }) => {
      const { diagnosis, evidence, industryModel, valuationBase } = context
      const period = diagnosis.periods[0]
      if (
        !/^\d{6}\.(SH|SZ|BJ)$/.test(code) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(asOf) ||
        !['zh-CN', 'en'].includes(locale) ||
        period.date !== industryModel.date ||
        period.date > asOf ||
        industryModel.disclosed > asOf ||
        valuationBase.marketDate > asOf ||
        context.valuations.some((v) => v.date > asOf) ||
        diagnosis.periods.some((p) =>
          [p.date, p.disclosed, p.filing?.disclosed, ...Object.values(p.notices)].some(
            (date) => date != null && date > asOf,
          ),
        ) ||
        evidence.some((e) => e.date > asOf)
      )
        throw Error('快照代码、日期或披露边界无效')
      const key = fingerprint([code, asOf, locale, context.revision, evidence])
      if (seen.has(key)) return []
      seen.add(key)
      const method = evidence.find((e) => e.source === 'scenarioInput')?.detail?.toLowerCase()
      const conflict = industryModel.conflict || hasConflict(diagnosis)
      const assessment = assessResearch(
        evidence,
        industryModel,
        method === 'pe' || method === 'pb' || method === 'ps' ? method : valuationBase.method,
        conflict,
      )
      const profit = period.values.profit
      const group = financialTypes.includes(industryModel.type)
        ? 'financial'
        : profit == null
          ? 'incomplete'
          : profit < 0
            ? 'loss'
            : assessment.balance.growth &&
                assessment.balance.core &&
                assessment.balance.cash &&
                assessment.balance.returns
              ? 'improving'
              : 'profitable'
      return [{ key, id: String(randomUUID()), code, asOf, locale, group, context: { ...context, assessment } }]
    })
}
export type Case = ReturnType<typeof prepareCases>[number]
export function blindPackets(cases: Case[]) {
  const rows = cases.map(({ id, context }) => ({
    id,
    industry: context.industryModel.type,
    period: context.industryModel.date,
    // Whitelist numeric observations only. No model prose, stock metadata, URLs or rule labels.
    observations: context.evidence
      .filter((e) => ['cumulative', 'quarter', 'ttm', 'industryModel', 'valuation'].includes(e.source))
      .map(({ source, date, values }) => ({
        source,
        date,
        values: Object.fromEntries(Object.entries(values ?? {}).filter(([, n]) => Number.isFinite(n))),
      })),
    conclusion: null,
    materialRisk: null,
  }))
  for (let n = rows.length - 1; n > 0; n--) {
    const i = randomInt(n + 1)
    ;[rows[n], rows[i]] = [rows[i], rows[n]]
  }
  return rows
}
export function ratings(cases: Case[], grades: Grade[]) {
  const all = new Map(grades.map((r) => [r.id, r.conclusion]))
  if (
    !cases.length ||
    all.size !== cases.length ||
    grades.length !== cases.length ||
    (grades.some((g) => g.materialRisk !== undefined) &&
      grades.some((g) => typeof g.materialRisk !== 'boolean' || g.conclusion === 'caution')) ||
    cases.some((c) => !conclusions.includes(all.get(c.id)!))
  )
    throw Error('请按每个匿名编号提交唯一完整的盲评结论')
  return all
}
export function pairedSchedule(cases: Case[], rounds: number) {
  if (!Number.isInteger(rounds) || rounds < 2) throw Error('每个版本至少独立生成两轮')
  const priority = (c: Case) =>
    Number(
      ['loss', 'financial'].includes(c.group) ||
        c.context.assessment.risks.some((r) => r.material && r.group === 'conversionRisk'),
    )
  const ordered = cases.toSorted((a, b) => priority(b) - priority(a))
  return Array.from({ length: rounds }, (_, round) =>
    ordered.flatMap(({ id }, i) =>
      ((i + round) % 2 === 0 ? arms : arms.toReversed()).map((arm) => ({ id, arm, round: round + 1 })),
    ),
  ).flat()
}
export async function runObservation(
  models: Models,
  model: ReturnType<Models['current']>,
  sample: Case,
  arm: Arm,
  round: number,
): Promise<Observation> {
  const { id, context, code, locale, asOf } = sample
  const prompt = researchMessages(context, 'balanced', locale, code, undefined, arm, asOf)
  const stats: GenerationStats = { attempts: 0, elapsedMs: 0, tokens: 0, failures: [], inputChars: 0 }
  const base = {
    id,
    arm,
    round,
    model: model.modelName,
    stats,
    rulePriority: context.assessment.priority,
    ruleRisk: context.assessment.risk,
  }
  try {
    const result = await generateResearch(
      models,
      model,
      prompt,
      context,
      'balanced',
      locale,
      stats,
      arm === 'current',
    )
    const { decision } = result
    const pending = decision?.priority === 'pendingReview'
    const initialRisk = result.reassessment?.firstRisk ?? (!result.reassessment ? result.riskLevel : undefined)
    return {
      ...base,
      decision,
      reviewStatus: result.reassessment?.status,
      reviewFailure: result.reassessment?.failure,
      reviewedLabel: result.conclusion,
      reviewedRisk: result.riskLevel,
      localRepairs: result.repairs?.length ?? 0,
      initialRisk: initialRisk ? elevated(initialRisk) : undefined,
      conclusion: pending ? undefined : result.conclusion,
      first: result.reassessment?.first ?? result.conclusion,
      ...(pending ? { failure: 'pendingReview' } : {}),
    }
  } catch (error) {
    return { ...base, failure: errorKind(error) }
  }
}
function average<T>(items: T[], score: (item: T) => number) {
  return items.length ? items.reduce((sum, x) => sum + score(x), 0) / items.length : null
}
export function scoreEvaluation(cases: Case[], grades: Grade[], observations: Observation[]) {
  const labels = ratings(cases, grades)
  const risks = new Map(grades.map((g) => [g.id, g.materialRisk ?? g.conclusion === 'caution']))
  const index = new Map(cases.map((c) => [c.id, c]))
  const seen = new Set<string>()
  if (new Set(observations.map((x) => x.model)).size > 1) throw Error('不能混用不同模型的结果')
  for (const x of observations) {
    const key = [x.id, x.arm, x.round].join('/')
    if (
      !index.has(x.id) ||
      !arms.includes(x.arm) ||
      !Number.isInteger(x.round) ||
      x.round < 1 ||
      seen.has(key) ||
      (x.conclusion && !conclusions.includes(x.conclusion)) ||
      (x.first && !conclusions.includes(x.first))
    )
      throw Error('重复或无效的测试记录')
    seen.add(key)
  }
  const pairs = Object.values(Object.groupBy(observations, (x) => x.id + '/' + x.round)).flatMap((group) => {
    const a = group?.find((x) => x.arm === 'previous'),
      b = group?.find((x) => x.arm === 'current')
    if (!a?.conclusion || !b?.conclusion || b.decision?.priority === 'pendingReview') return []
    const c = index.get(a.id)!
    const rule = c.context.assessment
    const raw = b.stats?.judgments?.find((j) => j.stage === 'initial')
    return [
      {
        id: c.id,
        code: c.code,
        group: c.group,
        reference: labels.get(c.id)!,
        riskReference: risks.get(c.id)!,
        alerts: {
          rule: elevated(rule.risk),
          raw: raw?.riskLevel ? elevated(raw.riskLevel) : raw?.conclusion === 'caution',
          previous: a.conclusion === 'caution',
          initial: b.initialRisk ?? (b.first ?? b.conclusion) === 'caution',
          current: b.decision ? elevated(b.decision.risk) : b.conclusion === 'caution',
        },
        rule: rule.priority === 'defer' ? 'verify' : rule.priority,
        raw: raw?.conclusion,
        previous: a.conclusion,
        current: b.conclusion,
        initial: b.first ?? b.conclusion,
      },
    ]
  })
  type Pair = (typeof pairs)[number]
  const results = (rows: Pair[]) => {
    const byCompany = (eligible: Pair[], metric: (r: Pair) => boolean) => {
      const clusters = Object.values(Object.groupBy(eligible, (r) => r.code))
      return {
        companies: clusters.length,
        rate: average(clusters, (r) => average(r!, (v) => Number(metric(v)))!),
      }
    }
    const report = (arm: Arm | 'initial' | 'rule' | 'raw') => {
      const eligible = rows.filter((row) => row[arm] != null)
      const binary = (label: 'study' | 'caution') => {
        const positive = (r: Pair) => (label === 'study' ? r.reference === 'study' : r.riskReference)
        const flagged = (r: Pair) => (label === 'study' ? r[arm] === 'study' : r.alerts[arm])
        return {
          missed: byCompany(eligible.filter(positive), (r) => !flagged(r)),
          falseAlarm: byCompany(
            eligible.filter((r) => !positive(r)),
            flagged,
          ),
        }
      }
      const repeated = Object.values(Object.groupBy(eligible, (r) => r.id))
        .filter((g) => g!.length >= 2)
        .map((g) => g![0])
      const unstable = new Set(
        Object.values(Object.groupBy(eligible, (r) => r.id))
          .filter((g) => new Set(g!.map((x) => x[arm] + '/' + x.alerts[arm])).size > 1)
          .map((g) => g![0].id),
      )
      return {
        disagreement: byCompany(eligible, (r) => r[arm] !== r.reference),
        study: binary('study'),
        caution: binary('caution'),
        instability: byCompany(repeated, (r) => unstable.has(r.id)),
      }
    }
    return {
      pairs: rows.length,
      versionDisagreement: byCompany(rows, (r) => r.previous !== r.current),
      previous: report('previous'),
      raw: report('raw'),
      rule: report('rule'),
      initial: report('initial'),
      current: report('current'),
      revised: byCompany(rows, (r) => r.initial !== r.current || r.alerts.initial !== r.alerts.current),
    }
  }
  const current = observations.filter((o) => o.arm === 'current')
  const unresolved = (o: Observation) =>
    o.failure === 'pendingReview' || o.decision?.priority === 'pendingReview'
  const pendingRate = (rows: Observation[]) =>
    average(Object.values(Object.groupBy(rows, (o) => index.get(o.id)!.code)), (g) =>
      average(g!, (o) => Number(unresolved(o)))!,
    )
  const reviews = current.filter((o) => o.reviewStatus || unresolved(o))
  return {
    cases: cases.length,
    observations: observations.length,
    requests: observations.reduce((s, o) => s + (o.stats?.attempts ?? 1), 0),
    failed: observations.filter((o) => !o.conclusion && o.failure !== 'pendingReview').length,
    pendingReview: current.filter(unresolved).length,
    pendingRate: pendingRate(current),
    reviews: reviews.length,
    localRepairs: current.reduce((count, o) => count + (o.localRepairs ?? 0), 0),
    riskFloorRaised: current.filter((o) => o.reviewedRisk && o.decision && o.reviewedRisk !== o.decision.risk)
      .length,
    blockers: Object.fromEntries(
      Object.entries(
        Object.groupBy(
          current.filter((o) => o.decision?.blocker),
          (o) => o.decision!.blocker!,
        ),
      ).map(([key, list]) => [key, list!.length]),
    ),
    unresolvedReviewRate: pendingRate(reviews),
    validationFailures: current.filter((o) => o.stats?.failures.includes('metric')).length,
    overall: results(pairs),
    groups: Object.fromEntries(
      [...new Set(cases.map((c) => c.group))].map((k) => [k, results(pairs.filter((r) => r.group === k))]),
    ),
  }
}
