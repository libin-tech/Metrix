import { riskLevels, elevated, type RiskLevel } from '../../shared/researchEvidence.js'
import { studyBlocker, studyPurpose, fundingGap } from './researchStudy.js'
import { reviewPending, type ResearchDecision } from '../../shared/researchBrief.js'
import type { BriefContext, Perspective, ResearchBrief } from '../../shared/researchBrief.js'

export const previousPolicy =
  '结论按以下准则独立选择，不默认观察。核心证据缺失选 insufficient；同源线索只计一次，至少两类独立重大风险或单项严重偿债压力才选 caution；有关键矛盾、可明确列出待核条件选 verify；增长质量与可持续性获多项独立证据支持选 study；没有突出正反信号且证据齐备才选 monitor。分开评价趋势、质量、估值吸引力、风险及研究优先级，证据缺口只降低置信度。风险与研究价值可以同时较高。摘要首句说明选择理由，并写出能改变结论的条件。标签代码仅用于 conclusion 字段，正文使用自然语言。不得为了区别于前次而改变结论。'

export const balancedPolicy = `判断是否值得优先投入研究资源，不预测股价。先看累计同比，再用单季同比、滚动口径和当期披露检验持续性。独立评估盈利、现金兑现、资本回报和偿债约束，金融业改用对应行业指标。不得照搬上次结论或按标签配额分配。
conclusion 只评研究优先级，选 study、monitor、verify 或 insufficient。riskLevel 独立选择 lowRisk、mediumRisk、highRisk、criticalRisk 或 undetermined。高研究价值可以同时伴随高风险，研究优先级不表示投资吸引力。禁止因为优先研究而调低风险。
选择 study 需要可持续的主业改善或有独立证据的亏损修复，且有回款、资本回报或行业指标交叉验证。规模大、存量订单、高毛利或估值低不能替代当期盈利兑现。仅有微弱改善、缺乏持续性驱动选 monitor。若盈利增长但经营净额走弱、自由现金流缺口扩大或短债覆盖不足，应说明资金来源、回款和融资安排如何缓释矛盾，证据欠缺且影响结论时选 verify。销售收现和经营现金净额须分开，不能用净额上升推断回款增加。估值高、单季波动、备货增加、未来有不确定性本身不足以否决研究价值。费率下降要看实际金额和收入分母贡献，spending 的 amountEffect 和 revenueEffect 单位为百分点。存货、周转、现金周期同源，只算一条，核对现金兑现、持续性和减值规模。
只有反证实质动摇当前主判断且待核结果可能翻转判断时选 verify。摘要须列明已经发生的冲突、对主业利润或现金的传导和下一期可推翻结论的条件，引用相关证据。仅有待跟踪事项可保留 study 或 monitor。充分可比而信号平淡选 monitor。核心资料不足选 insufficient，缺失不能当作恶化。两类独立实质压力达到 highRisk，严重偿债压力达到 criticalRisk，单一回款改善不能解除。风险章用 transmission 对照实际变差的利润、现金与偿债或行业指标，区分已经发生的影响与可能传导的路径，不把同时恶化当作因果。周期行业分开对照累计与滚动十二个月现金流，不拼接期间。经营净额和短债缓冲同时变差，须核对融资用途、库存去化和资金到期缺口，区分已落实与待验证。列明最强缓冲、剩余缺口与下期可核条件。
仅在 study 时返回 studyCase。区分主业持续增长 durableGrowth、亏损修复 turnaround 与高风险专项核查 riskInvestigation。高风险只能选专项核查，严重偿债压力未解除不能确认优先研究。question 写具体研究问题及最强反证，从 studyTests 原样选择一组 ref、metric、direction，代表下一报告期同比出现该方向即重审判断。非金融高风险必须分别用 repaymentRef 和 restrictionRef 指向当期偿债来源和融资限制的实际正文，核实货币资金与短债差额、受限余额、融资用途和期限。意向融资不能视为已落实，证据不足改选 verify。金融业以行业指标为基线。应收、存货、预付款增长与收入对照，购建支出影响简化自由现金流，不能归入经营净额。不得把同步变化断言为因果。
摘要先写最强依据，再写最有力反证为何足以或不足以改变判断。明确区分估值与研究优先级。标签代码只用于 conclusion 和 riskLevel。不要为改变标签而编造事实。`

type Judgment = Pick<ResearchBrief, 'conclusion' | 'riskLevel' | 'reassessment' | 'studyCase'>
type Assessment = NonNullable<BriefContext['assessment']>
function riskFloor(a: Assessment, report: Judgment): RiskLevel {
  const rule = riskLevels.find((r) => r === a.risk) ?? 'undetermined'
  const inferred = report.riskLevel ?? (report.conclusion === 'caution' ? 'highRisk' : 'undetermined')
  return riskLevels[Math.max(riskLevels.indexOf(rule), riskLevels.indexOf(inferred))]
}
export function reviewReason(
  data: BriefContext,
  view: Perspective,
  report: Judgment,
): keyof typeof reviewInstructions | undefined {
  const a = data.assessment
  if (view !== 'balanced' || !a) return
  if (elevated(riskFloor(a, report)) && ['study', 'monitor'].includes(report.conclusion)) return 'weighStress'
  if (
    report.conclusion === 'study' &&
    (unresolvedStudy(data, report) || a.balance.barriers.length > 0 || a.risks.some((r) => r.material))
  )
    return 'weighEvidence'
  const { growth, core, returns, cash, barriers } = a.balance
  const supported = a.priority === 'study' && growth && core && returns && cash
  if (
    ['verify', 'caution', 'monitor'].includes(report.conclusion) &&
    supported &&
    !a.risks.some((r) => r.material) &&
    !barriers.length
  )
    return 'weighSupport'
}

export function researchDecision(data: BriefContext, report: Judgment): ResearchDecision | undefined {
  const a = data.assessment
  if (!a) return
  const risk = riskFloor(a, report)
  const blocker = studyBlocker(data, report, risk)
  const priority =
    reviewPending(report) || blocker
      ? 'pendingReview'
      : report.conclusion === 'caution'
        ? risk === 'criticalRisk'
          ? 'defer'
          : 'verify'
        : report.conclusion
  const shortfall = elevated(risk) ? fundingGap(data, a) : undefined
  return {
    risk,
    priority,
    eligibleForStudy: priority === 'study',
    ...(priority === 'study' ? { purpose: studyPurpose(a, risk) } : {}),
    ...(blocker ? { blocker } : {}),
    ...(shortfall != null ? { shortfall } : {}),
  }
}

export function unresolvedStudy(data: BriefContext, report: Judgment) {
  const a = data.assessment
  return !!a && !!studyBlocker(data, report, riskFloor(a, report))
}
export const reviewInstructions = {
  weighSupport:
    '独立复核收入、扣非、经营净额和资本回报同步改善时的最强反证。若维持待验证，解释风险如何阻断优先研究并引用直接证据。',
  weighStress:
    '独立复核实质风险。检验主业兑现与资金缺口、偿债来源、融资时点。金融企业改用本行业资本和信用指标。收入规模、账面利润和待落地融资不能证明偿债无忧。独立给出风险等级和研究优先级，保留高优先级须解释风险为何可控或值得专项研究。',
  weighEvidence:
    '独立复核主业、现金兑现或行业指标能否相互验证。核查单季反转、利润含金量下降、持续经营或偿债压力。仅凭估值、行业地位或微弱修复不能列入优先研究。若反证仍可改变判断，明确待验证条件。',
}
