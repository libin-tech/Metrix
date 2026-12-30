import { diagnosticFacts, drawdownWindow } from '../../shared/backtestDiagnosis.js'
import type { ChatAttachment, ChatStudy } from '../../shared/chat.js'
import { requestsHoldings } from '../../shared/chat.js'
import type { Row } from '../core.js'
import type { Quant } from '../quant/index.js'
import { rangeOf } from './chatPlan.js'

const kinds: Record<ChatStudy['kind'], RegExp> = {
  split: /样本外|样本内|out.of.sample/i,
  rebalanceDays: /调仓(?:周期|间隔|频率)|rebalance (?:period|days|interval)/i,
  holdingDays: /持有期|持仓周期|持有天数|holding (?:period|days)/i,
  threshold: /阈值|threshold/i,
  review:
    /策略诊断|策略对比|对比策略|收益归因|回撤诊断|回测对比|参数敏感|稳健性|strategy diagnos|compare strategies|attribution|sensitivity/i,
}
const factors: Record<string, RegExp> = {
  pe: /市盈率|\bpe\b/i,
  pb: /市净率|\bpb\b/i,
  roe: /净资产收益率|roe/i,
  volumeRatio: /量比|volume ratio/i,
}
export function studyRequest(
  question: string,
  context: Row[],
  attachment: ChatAttachment | undefined,
  quant: Quant,
): ChatStudy | undefined {
  if (
    requestsHoldings(question) ||
    (attachment && attachment.tool !== 'backtest') ||
    /什么是|如何计算|what is/i.test(question)
  )
    return
  const previous = context.findLast(
    (m) => m.role === 'assistant' && (m.study || m.screen) && m.steps?.at(-1)?.state === 'completed',
  )
  if (
    !attachment &&
    !previous &&
    !/策略|回测|持有期|调仓|样本外|收益归因|参数敏感|因子阈值|strateg|backtest|out.of.sample|holding period/i.test(
      question,
    )
  )
    return
  const selected = (Object.keys(kinds) as ChatStudy['kind'][]).find((k) => kinds[k].test(question))
  const reviewing =
    previous && /跑输|跑赢|为什么.*回撤|为什么.*失效|亏损标的|因子完整|underperform|drawdown/i.test(question)
  if (!selected && !attachment && !reviewing) return
  if (!attachment && /筛选|选出|帮我找|创建策略|生成策略|screen stocks/i.test(question)) return
  const prior: ChatStudy | undefined = previous?.study
  const strategy = previous?.screen?.strategy ?? prior?.strategy
  const jobs =
    previous && !attachment
      ? quant.tasks
          .list('backtest')
          .filter((job) => job.params.chatRevision === previous.revision && job.status === 'completed')
          .sort((a, b) => b.id - a.id)
      : []
  const taskIds = attachment
    ? attachment.taskIds
    : jobs.length
      ? jobs
          .filter((j) => j.params.batchId === jobs[0].params.batchId)
          .map((job) => job.id)
          .slice(0, 8)
      : prior?.taskIds
  const taskId = attachment
    ? attachment.taskId
    : taskIds?.length === 1
      ? taskIds[0]
      : !taskIds?.length
        ? prior?.taskId
        : undefined
  const kind = selected ?? 'review'
  const range = rangeOf(
    question.match(/(?:近|过去|last |past )?\s*(?:\d+|[一二两三四五六七八九十])\s*(?:年|years?)/i)?.[0] ?? '',
  )
  const tail = question.slice(question.search(kinds[kind])).replace(kinds[kind], '')
  const sequence = tail.match(
    /-?\d+(?:\.\d+)?(?:\s*(?:个?交易日|天|日|%|days?)?\s*(?:[、,，/]|和|或|and)\s*-?\d+(?:\.\d+)?)+/i,
  )
  const values = sequence?.[0].match(/-?\d+(?:\.\d+)?/g)?.map(Number)
  const benchmark = [
    ['000300.SH', /沪深\s*300|CSI\s*300/i],
    ['000905.SH', /中证\s*500|CSI\s*500/i],
    ['000852.SH', /中证\s*1000|CSI\s*1000/i],
  ] as const
  return {
    kind,
    values,
    taskId,
    taskIds,
    strategy: attachment ? undefined : strategy,
    years: range?.count ?? (attachment ? undefined : (previous?.screen?.backtestYears ?? prior?.years)),
    benchmark:
      benchmark.find(([, pattern]) => pattern.test(question))?.[0] ??
      (attachment ? undefined : prior?.benchmark),
    factor: Object.keys(factors).find((key) => factors[key].test(question)),
  }
}

export async function studySnapshot(
  quant: Quant,
  taskId: number,
  en: boolean,
): Promise<Exclude<ChatAttachment, { tool: 'portfolio' }> | undefined> {
  const record = await quant.tasks.get('backtest', taskId).catch(() => undefined)
  if (!record?.result) return
  const { result, params } = record
  const window = drawdownWindow(result.equity, params.initialCash)
  return {
    tool: 'backtest',
    taskId,
    asOf: result.coverage.end,
    facts: [
      [params.strategy.name, params.benchmark, result.coverage.start, result.coverage.end].join(' · '),
      (en ? 'Total / excess / max drawdown ' : '总收益 / 超额收益 / 最大回撤 ') +
        [result.metrics.totalReturn, result.metrics.excessReturn, result.metrics.maxDrawdown]
          .map((n) => (n == null ? '—' : n + '%'))
          .join(' / '),
      ...(window ? [[window.peakDate, window.troughDate, window.recovered ?? '—'].join(' – ')] : []),
      ...diagnosticFacts(result, params.initialCash, en),
    ],
  }
}
