import type { ResearchAssessment } from '../../shared/researchAssessment.js'
import type { Citation, Perspective, ResearchBrief } from '../../shared/researchBrief.js'
import { financialTypes, type IndustryAnalysis } from '../../shared/researchModels.js'

type Signal = { level: ResearchBrief['conclusion']; reason: string; refs: string[] }
export function researchSignal(
  items: Citation[],
  industry: IndustryAnalysis,
  view: Perspective,
  assessment?: ResearchAssessment,
): Signal {
  const current = items.find((x) => x.source === 'cumulative')
  const before = items.find((x) => x.source === 'cumulative' && x.date === industry.priorDate)
  const v = current?.values ?? {},
    p = before?.values ?? {}
  const { type, current: s, prior: t } = industry
  const bank = type === 'bank',
    industrial = !financialTypes.includes(type)
  const refs = [
    current?.id,
    before?.id,
    ...items.filter((x) => x.source === 'industryModel').map((x) => x.id),
  ].filter((id): id is string => !!id)
  if (assessment) {
    const label: Record<string, Signal['level']> = {
      study: 'study',
      monitor: 'monitor',
      verify: 'verify',
      defer: 'caution',
    }
    const level = assessment.confidence === 'weakEvidence' ? 'insufficient' : label[assessment.priority]
    return {
      level,
      reason:
        level === 'insufficient'
          ? 'thinEvidence'
          : (assessment.risks.find((r) => r.material)?.group ?? assessment.trend),
      refs,
    }
  }
  const up = (a: number | null, b: number | null) => a != null && b != null && a > b
  const down = (a: number | null, b: number | null) => up(b, a)
  const growing = up(v.profitGrowth, 0) && up(v.revenueGrowth, 0)
  const cashDrag = industrial && up(v.profitGrowth, 0) && down(v.cashFlow, p.cashFlow)
  const buffer = bank && down(s.provisionCoverage, t.provisionCoverage)
  const rules: [boolean, Signal['level'], string][] = [
    [
      v.profit == null ||
        v.revenue == null ||
        (industrial && v.cashFlow == null) ||
        (bank && [s.netInterestMargin, s.badLoans, s.provisionCoverage].some((n) => n == null)),
      'insufficient',
      'thinEvidence',
    ],
    [industrial && down(v.profit, 0) && down(v.cashFlow, 0), 'caution', 'lossCash'],
    [buffer && up(s.badLoans, t.badLoans), 'caution', 'creditDeterioration'],
    [industrial && down(v.coverage, 1) && down(v.cashFlow, 0), 'caution', 'fundingStress'],
    [
      view === 'risk' && cashDrag && down(v.grossMargin, p.grossMargin) && down(v.freeCash, p.freeCash),
      'caution',
      'marginCash',
    ],
    [buffer && down(s.netInterestMargin, t.netInterestMargin), 'verify', 'bankBuffer'],
    [cashDrag, 'verify', 'cashDrag'],
    [industrial && up(v.revenueGrowth, 0) && down(v.profitGrowth, 0), 'verify', 'profitLag'],
    [
      industrial &&
        growing &&
        up(v.adjustedGrowth, 0) &&
        up(v.cashFlow, p.cashFlow) &&
        up(v.freeCash, 0) &&
        up(v.roe, p.roe),
      'study',
      'cashBacked',
    ],
    [
      bank &&
        growing &&
        up(s.netInterestMargin, t.netInterestMargin) &&
        down(s.badLoans, t.badLoans) &&
        up(s.provisionCoverage, t.provisionCoverage),
      'study',
      'bankImproving',
    ],
  ]
  const [, level, reason] = rules.find(([match]) => match) ?? ([true, 'monitor', 'noSignal'] as const)
  return { level, reason, refs }
}
