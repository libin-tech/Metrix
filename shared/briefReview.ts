import type { IndustryAnalysis } from './researchModels.js'
import { diagnose, financialSeries, type Diagnosis, type Values } from './financialDiagnosis.js'
import { offsetFinancialPeriod } from './financialPeriods.js'
import type { GenerationStats, SavedBrief } from './researchBrief.js'

export interface Revision {
  version: number
  created: string
  period: string
  conclusion: SavedBrief['conclusion']
  decision?: SavedBrief['decision']
  reassessment?: SavedBrief['reassessment']
  model: string
}
export interface FollowUp {
  stats?: GenerationStats
  question: string
  answer: string
  refs: string[]
  created: string
  model: string
}
export const taskStates = ['pending', 'confirmed', 'rejected'] as const
export type TaskState = (typeof taskStates)[number]
export interface Checkpoint {
  metric: string
  baseline: number
  reference?: { date: string; value: number | null }
  period: string
  due: string
  scheduled?: string | null
  direction: 'up' | 'down'
  ref: string
  text: string
}
export interface Observation {
  condition?: Checkpoint
  text: string
  state: TaskState
  note: string
  updated: string
}
export interface Journal {
  tasks: Observation[]
  questions: FollowUp[]
}
export function trackingList(brief: Pick<SavedBrief, 'sections' | 'checkpoints'>): Observation[] {
  if (brief.checkpoints?.length)
    return brief.checkpoints.map((condition) => ({
      condition,
      text: condition.text,
      state: 'pending',
      note: '',
      updated: '',
    }))
  const text = brief.sections.find((s) => s.chapter === 'tracking')?.text ?? ''
  return text
    .split(/\n+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((text) => ({ text, state: 'pending', note: '', updated: '' }))
}
export function reviewFacts(
  rows: Diagnosis['periods'],
  sector: Diagnosis['sector'],
  valuation: SavedBrief['context']['valuations'],
) {
  const series = financialSeries(rows, 'ttm')
  const first = series[0]
  const fields =
    sector === 'financial'
      ? ['revenue', 'profit', 'roe']
      : ['revenue', 'profit', 'adjustedProfit', 'grossMargin', 'cashFlow', 'cashRatio', 'freeCash', 'roe']
  const values: Values = Object.fromEntries(fields.map((k) => [k, first.values[k]]))
  for (const item of valuation) values[item.key] = item.value
  const checked = diagnose(series, first.date, 'ttm', sector)
  return {
    values,
    flags: checked.flags.map((f) => f.id),
    checked: checked.checked,
    marketDate: valuation[0]?.date,
  }
}
export function reviewConditions(conditions: Checkpoint[], diagnosis: Diagnosis, industry?: IndustryAnalysis) {
  const series = financialSeries(diagnosis.periods, 'cumulative')
  const latest = series[0]?.date
  return conditions
    .filter((c) => c.due <= latest)
    .map(({ metric, due, reference, direction }) => {
      const from = offsetFinancialPeriod(due, -4)
      const baseline = reference?.date === from ? reference.value : null
      const actual =
        series.find((row) => row.date === due)?.values[metric] ??
        (industry?.date === due ? industry.current[metric] : null) ??
        null
      const result =
        baseline == null || actual == null
          ? 'undetermined'
          : baseline === actual
            ? 'unchanged'
            : actual > baseline === (direction === 'up')
              ? 'met'
              : 'missed'
      const disclosed = diagnosis.periods.find((row) => row.date === due)?.disclosed
      return { metric, due, from, baseline, actual, direction, result, disclosed }
    })
}
function quarterComparison(diagnosis: Diagnosis) {
  const series = financialSeries(diagnosis.periods, 'quarter')
  const current = series[0],
    previous = series.find((row) => row.date === offsetFinancialPeriod(current.date, -1))
  if (!previous) return
  const keys =
    diagnosis.sector === 'financial' ? ['revenue', 'profit'] : ['revenue', 'profit', 'cashFlow', 'freeCash']
  const rows = keys.flatMap((metric) => {
    const before = previous.values[metric],
      now = current.values[metric]
    return before == null || now == null ? [] : [{ metric, before, now }]
  })
  return { from: previous.date, date: current.date, rows }
}
export interface Review {
  manual?: Record<string, TaskState>
  tests?: ReturnType<typeof reviewConditions>
  quarter?: ReturnType<typeof quarterComparison>
  version: number
  period: string
  created: string
  conclusion: SavedBrief['conclusion']
  decision?: SavedBrief['decision']
  reassessment?: SavedBrief['reassessment']
  summary: string
  risks: string
  tracking: string
  previous: ReturnType<typeof reviewFacts>
  current: ReturnType<typeof reviewFacts>
  due: string
  changes?: string
  sameInputs?: boolean
}
export function compareBrief(
  old: SavedBrief,
  diagnosis: Diagnosis,
  valuations: SavedBrief['context']['valuations'],
  industry?: IndustryAnalysis,
  observations: Observation[] = [],
): Review {
  const text = (chapter: string) => old.sections.find((s) => s.chapter === chapter)?.text ?? ''
  return {
    manual: Object.fromEntries(
      observations.flatMap((row) => (row.condition ? [[row.condition.metric, row.state]] : [])),
    ),
    tests: reviewConditions(old.checkpoints ?? [], diagnosis, industry),
    quarter: old.period !== diagnosis.periods[0].date ? quarterComparison(diagnosis) : undefined,
    version: old.version,
    period: old.period,
    created: old.created,
    conclusion: old.conclusion,
    decision: old.decision,
    reassessment: old.reassessment,
    summary: text('summary'),
    risks: text('risks'),
    tracking: text('tracking'),
    due: offsetFinancialPeriod(old.period, 1),
    previous: reviewFacts(old.sources, old.sector ?? 'unknown', old.context.valuations),
    current: reviewFacts(diagnosis.periods, diagnosis.sector, valuations),
  }
}
