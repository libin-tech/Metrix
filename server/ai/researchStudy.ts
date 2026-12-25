import { elevated, type RiskLevel } from '../../shared/researchEvidence.js'
import { financialTypes } from '../../shared/researchModels.js'
import type { BriefContext, ResearchBrief, ResearchDecision, StudyCase } from '../../shared/researchBrief.js'

type Assessment = NonNullable<BriefContext['assessment']>
type Blocker = ResearchDecision['blocker']
const tests: Record<string, [string, string[]]> = {
  returnBreak: ['cumulative', ['roe', 'grossMargin']],
  quarterBreak: ['quarter', ['profitGrowth', 'adjustedGrowth']],
  conversionBreak: ['cumulative', ['cashFlow', 'freeCash', 'cashRatio']],
  workingCapitalBreak: ['cumulative', ['cashFlow', 'receivables', 'inventory', 'prepayments']],
  rollingBreak: ['ttm', ['freeCash', 'cashFlow']],
  cashBreak: ['cumulative', ['cashFlow', 'cashRatio']],
  coreBreak: ['cumulative', ['adjustedProfit']],
  interestBreak: ['cumulative', ['interestCover']],
}
export function studyTests(data: BriefContext) {
  const a = data.assessment
  if (!a) return []
  const financial = financialTypes.includes(data.industryModel.type)
  const sector = a.transmission.find((x) => x.channel === 'sectorChannel')?.changes ?? []
  const eligible = sector.filter((c) => c.key !== 'creditLoss')
  const sectorKeys = eligible.filter((c) => c.adverse || !eligible.some((x) => x.adverse)).map((c) => c.key)
  const material = a.risks.filter((r) => r.material).flatMap((r) => r.metrics.map((m) => m.key))
  const conflicts = a.balance.barriers.flatMap((key) => (Object.hasOwn(tests, key) ? [tests[key]] : []))
  const industrial: [string, string[]][] = [...conflicts, ['cumulative', material]]
  if (!material.length && !conflicts.length)
    industrial.push(['cumulative', ['adjustedProfit', 'cashFlow', 'roe', 'freeCash']])
  const groups: [string, string[]][] = financial ? [['industryModel', sectorKeys]] : industrial
  const choices = groups.flatMap(([source, keys]) => {
    const row = data.evidence.find((e) => e.source === source && e.date === a.date)
    const previous = data.evidence.find((e) => e.source === source && e.date === a.priorDate)
    if (!row) return []
    return keys
      .filter((key) => Number.isFinite(row.values?.[key]) && Number.isFinite(previous?.values?.[key]))
      .map((metric) => ({
        ref: row.id,
        metric,
        direction: [
          'receivables',
          'inventory',
          'prepayments',
          'badLoans',
          'inventoryDays',
          'receivableDays',
          'cashCycle',
        ].includes(metric)
          ? 'up'
          : 'down',
      }))
  })
  return [...new Map(choices.map((x) => [x.ref + '.' + x.metric, x])).values()]
}
function supported(data: BriefContext, a: Assessment) {
  if (a.confidence === 'weakEvidence') return false
  if (a.recovering) return true
  const { growth, core, cash, returns } = a.balance
  if (!growth || !core) return false
  if (financialTypes.includes(data.industryModel.type)) {
    const sector = a.transmission.find((c) => c.channel === 'sectorChannel')
    return (
      !!sector?.changes.some((x) => !x.adverse && x.current !== x.previous) &&
      (returns || a.quality === 'excellent' || a.quality === 'qualityGood')
    )
  }
  return cash || returns
}
function fundingEvidence(data: BriefContext, c: StudyCase) {
  const disclosure = (ref: string, pattern: RegExp) =>
    data.evidence.some(
      (e) =>
        e.id === ref &&
        ((e.source === 'filingExcerpt' && e.id.startsWith('current-')) ||
          (e.source === 'announcementBody' && e.date >= data.assessment!.date)) &&
        (e.detail ?? '')
          .split(/[。；\n]/)
          .some(
            (sentence) =>
              pattern.test(sentence) && !/计划|拟用|拟以|意向|尚未|无法|未能|不确定|未落实/.test(sentence),
          ),
    )
  return (
    disclosure(
      c.repaymentRef ?? '',
      /(?:偿债|偿还|还本|归还|偿付).{0,24}(?:来源|资金|回款|贷款|授信)|(?:经营回款|自有资金|银行贷款|募集资金|可用授信).{0,24}(?:还本|归还|偿债|偿还|偿付)/,
    ) &&
    disclosure(
      c.restrictionRef ?? '',
      /受限资金|资金受限|融资限制|授信(?:额度|余额|期限)|未使用授信|借款条件|抵押借款|贷款契约|融资约束|限于偿还/,
    )
  )
}
export function fundingGap(data: BriefContext, a: Assessment) {
  if (financialTypes.includes(data.industryModel.type)) return
  const v = data.evidence.find((e) => e.source === 'cumulative' && e.date === a.date)?.values
  if (
    v?.cashAssets == null ||
    v.shortDebt == null ||
    !Number.isFinite(v.shortDebt - v.cashAssets) ||
    Math.min(v.cashAssets, v.shortDebt) < 0
  )
    return
  return Math.max(0, v.shortDebt - v.cashAssets)
}
export function studyPurpose(a: Assessment, risk: RiskLevel): StudyCase['purpose'] {
  if (elevated(risk)) return 'riskInvestigation'
  return a.recovering ? 'turnaround' : 'durableGrowth'
}
export function studyBlocker(
  data: BriefContext,
  report: Pick<ResearchBrief, 'studyCase' | 'conclusion' | 'riskLevel'>,
  risk: RiskLevel,
): Blocker {
  const a = data.assessment
  if (!a || report.conclusion !== 'study') return
  if (risk === 'criticalRisk') return 'criticalStress'
  if (!supported(data, a)) return 'missingSupport'
  if (elevated(risk) && !elevated(report.riskLevel ?? '')) return 'unacknowledgedRisk'
  const c = report.studyCase
  const challenged =
    elevated(risk) || a.recovering || a.balance.barriers.length || a.risks.some((r) => r.material)
  if (!c && !challenged) return
  if (
    !c ||
    c.purpose !== studyPurpose(a, risk) ||
    !studyTests(data).some((t) => t.metric === c.metric && t.ref === c.ref && t.direction === c.direction)
  )
    return 'missingTest'
  if (
    elevated(risk) &&
    !financialTypes.includes(data.industryModel.type) &&
    (fundingGap(data, a) == null || !fundingEvidence(data, c))
  )
    return 'missingFunding'
}
