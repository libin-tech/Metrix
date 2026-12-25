import type { RiskLevel } from './researchEvidence.js'
import type { ResearchAssessment } from './researchAssessment.js'
import type { Review, Checkpoint } from './briefReview.js'
import type { Assumptions, IndustryAnalysis, ValuationBase } from './researchModels.js'
import { rankIndustryPeers } from './researchIndustry.js'
import type { IndustryPosition, ValuationPoint } from './research.js'
import type { Values, Diagnosis } from './financialDiagnosis.js'

export const perspectives = ['balanced', 'value', 'growth', 'risk'] as const
export const chapters = [
  'summary',
  'business',
  'competition',
  'financial',
  'valuation',
  'scenarios',
  'risks',
  'tracking',
] as const
export const conclusions = ['study', 'monitor', 'verify', 'caution', 'insufficient'] as const
export type Perspective = (typeof perspectives)[number] | 'statements'
export type Chapter = (typeof chapters)[number]
export interface FilingIssue {
  title: string
  reason: 'fileUnavailable' | 'issuerMismatch' | 'noText' | 'noMatch'
  url: string
}
export interface Citation {
  id: string
  source: string
  date: string
  detail?: string
  url?: string
  page?: number
  topic?: string
  values?: Values
}
export const studyPurposes = ['durableGrowth', 'turnaround', 'riskInvestigation'] as const
export interface StudyCase {
  purpose: (typeof studyPurposes)[number]
  question: string
  ref: string
  metric: string
  direction: 'up' | 'down'
  repaymentRef?: string
  restrictionRef?: string
}
export interface GenerationStats {
  judgments?: {
    stage: 'initial' | 'correction' | 'review'
    conclusion: (typeof conclusions)[number]
    riskLevel?: RiskLevel
    validated: boolean
  }[]
  elapsedMs: number
  attempts: number
  inputChars: number
  tokens: number
  failures: string[]
}
export interface ResearchDecision {
  priority: Exclude<(typeof conclusions)[number], 'caution'> | 'defer' | 'pendingReview'
  risk: RiskLevel
  eligibleForStudy: boolean
  purpose?: StudyCase['purpose']
  blocker?: 'missingSupport' | 'missingTest' | 'missingFunding' | 'unacknowledgedRisk' | 'criticalStress'
  shortfall?: number
}
export interface ResearchBrief {
  studyCase?: StudyCase
  repairs?: { chapter: Chapter; before: string; after: string }[]
  decision?: ResearchDecision
  riskLevel?: RiskLevel
  reassessment?: {
    reason: 'weighSupport' | 'weighStress' | 'weighEvidence'
    first: (typeof conclusions)[number]
    firstRisk?: RiskLevel
    failure?: string
    status: 'retained' | 'changed' | 'unavailable' | 'budgetUsed' | 'unresolved'
  }
  stats?: GenerationStats
  signal?: { level: (typeof conclusions)[number]; reason: string; refs: string[] }
  perspective: Perspective
  created: string
  model: string
  conclusion: (typeof conclusions)[number]
  sections: { chapter: Chapter; text: string; refs: string[]; systemBasis?: boolean }[]
  evidence: Citation[]
}
export function comparisons(position: IndustryPosition | null | undefined, code: string) {
  if (!position?.reportPeriod) return []
  return (['revenue', 'netProfit', 'grossMargin', 'netMargin', 'roe'] as const).flatMap((key) => {
    const ranked = rankIndustryPeers(position.peers, key)
    const target = ranked.find((p) => p.code === code)
    if (!target || ranked.length < 2) return []
    const mid = Math.floor(ranked.length / 2)
    const median = (ranked[mid].value + ranked[Math.floor((ranked.length - 1) / 2)].value) / 2
    return [{ key, value: target.value, median, rank: target.rank, count: ranked.length }]
  })
}
export function valuationBands(series: ValuationPoint[]) {
  const rows = series.toSorted((a, b) => a.date.localeCompare(b.date))
  const last = rows.at(-1)
  if (!last) return []
  return (['peTtm', 'pb', 'pcf'] as const).flatMap((key) => {
    const value = last[key]
    if (value == null) return []
    const sample = rows.flatMap((row) => (row[key] != null && row[key] > 0 ? [row[key]] : []))
    const percentile =
      value > 0 && sample.length >= 2 ? (100 * sample.filter((v) => v <= value).length) / sample.length : null
    return [{ key, value, percentile, count: sample.length, start: rows[0].date, date: last.date }]
  })
}
export interface BriefContext {
  assessment?: ResearchAssessment
  trackingBase?: Values
  industryModel: IndustryAnalysis
  valuationBase: ValuationBase
  revision: string
  diagnosis: Diagnosis
  peers: ReturnType<typeof comparisons>
  peerPeriod: string
  classification: string[]
  valuations: ReturnType<typeof valuationBands>
  evidence: Citation[]
}
export interface SavedBrief extends ResearchBrief {
  version: number
  sector?: Diagnosis['sector']
  review?: Review
  assumptions?: Assumptions
  disclosures?: Citation[]
  filingIssues?: FilingIssue[]
  checkpoints?: Checkpoint[]
  findings?: { ref: string; impact: string; verify: string }[]
  context: Omit<BriefContext, 'diagnosis' | 'evidence'>
  period: string
  sources: Diagnosis['periods']
}

export function reviewPending(report: Pick<ResearchBrief, 'decision' | 'reassessment'>) {
  return (
    report.decision?.priority === 'pendingReview' ||
    ['budgetUsed', 'unavailable', 'unresolved'].includes(report.reassessment?.status ?? '')
  )
}
export function displayedPriority(report: Pick<ResearchBrief, 'decision' | 'reassessment' | 'conclusion'>) {
  return reviewPending(report) ? 'pendingReview' : (report.decision?.priority ?? report.conclusion)
}
