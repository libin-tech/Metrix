import { hasStrategyFields, type StrategyDefinition } from '../../shared/quant.js'
import { requestsHoldings, type ChatScreen, type ChatSelection } from '../../shared/chat.js'
import { Problem, requireValue } from '../core.js'
import type { Quant } from '../quant/index.js'
import { requiredFactors } from '../quant/strategy.js'
import { parseStrategyIdea } from '../quant/strategyIdea.js'
import type { Models } from './model.js'
import { rangeOf } from './chatPlan.js'

const screenIntent =
  /选股|筛选|选出|筛出|挑出|哪些(?:股票|公司)符合|(?:找|挑|选)(?:一下|一些|几只|几家).{0,40}(?:股票|公司)|找出.{0,50}(?:股|公司)|帮我找.{0,60}(?:股|公司)|(?:生成|创建|设计|制定|构建|写).{0,60}策略|screen (?:for |the )?(?:stocks?|shares?|equities)|(?:find|pick|select).{0,40}(?:stocks|shares|companies)|(?:build|generate|create).{0,60}strategy/i
const backtestIntent = /回测|验证.{0,6}策略|backtest/i
const modifyIntent =
  /(?:改成|改为|调整|加上|再加|增加|去掉|去除|排除|限制|只看|只要|放宽|收紧|按.+排序|重新筛|前\s*\d+\s*只|change|adjust|add|remove|exclude|sort by|top \d+)/i
const educational =
  /什么是|是什么意思|如何理解|什么叫|怎么使用|介绍一下|what is|how does|explain (?:the )?(?:strategy|screening|backtest)/i

export function screenRequest(text: string, previous?: ChatScreen, explicit?: ChatSelection) {
  if (typeof explicit === 'object') {
    const { backtestYears, ...strategy } = explicit
    return { strategy, backtestYears }
  }
  if (requestsHoldings(text)) return
  if (!explicit && educational.test(text)) return
  if (previous && modifyIntent.test(text) && !/^(?:筛选|选股|screen )/i.test(text))
    return { previous: previous.strategy, backtestYears: previous.backtestYears }
  if (
    previous &&
    backtestIntent.test(text) &&
    !/(?:大于|小于|低于|高于|[><=]|above|below|筛选|选出|生成|创建)/i.test(text)
  )
    return { strategy: previous.strategy, backtestYears: previous.backtestYears }
  if (explicit || screenIntent.test(text) || backtestIntent.test(text)) return {}
}

function normalize(strategy: StrategyDefinition) {
  requireValue(
    strategy.mode === 'daily' && hasStrategyFields(strategy),
    '请提供完整的日线筛选条件、名称和描述。',
    422,
  )
  if (strategy.markets.includes('BJ') || strategy.codes.some((code) => !/\.S[HZ]$/.test(code)))
    throw new Problem('智能投研目前仅支持沪深 A 股，请调整股票池。', 422)
  return { ...strategy, markets: strategy.markets.length ? strategy.markets : ['SH', 'SZ'] }
}

export async function runScreen(quant: Quant, strategy: StrategyDefinition): Promise<ChatScreen> {
  const daily = normalize(strategy)
  const result = await quant.screen(daily, undefined, true)
  const keys = [...new Set([...requiredFactors(daily), 'close', 'changePct'])]
  const fields = keys.filter((key) => key !== 'isSt' || !daily.excludeSt)
  const rows = result.rows.slice(0, 100).map(({ values, ...row }) => ({
    ...row,
    values: Object.fromEntries(keys.map((key) => [key, values[key]])),
  }))
  return {
    strategy: daily,
    fields,
    rows,
    total: result.total,
    date: result.date,
    universe: result.universe,
    evaluated: 'evaluated' in result ? Number(result.evaluated) : 0,
  }
}

export async function chatScreen(
  request: NonNullable<ReturnType<typeof screenRequest>>,
  text: string,
  models: Models,
  quant: Quant,
  signal: AbortSignal,
  onTokens: (tokens: number) => void,
  progress: (step: object) => void,
  en: boolean,
) {
  const started = Date.now()
  const strategy =
    request.strategy ??
    (await parseStrategyIdea(models, text, { chat: true, signal, previous: request.previous, onTokens }))
  signal.throwIfAborted()
  const parsed = Date.now()
  progress({ stage: 'identify', state: 'analyzing', status: 'completed', elapsed: parsed - started })
  const step = { stage: 'screen', tool: 'screen', state: 'analyzing' }
  progress({ ...step, status: 'running' })
  const screen = await runScreen(quant, strategy)
  signal.throwIfAborted()
  const index = text.search(backtestIntent)
  const range = index < 0 ? undefined : rangeOf(text.slice(index)) ?? rangeOf(text.slice(Math.max(0, index - 8)))
  screen.backtestYears = range?.unit === 'years' ? Math.min(range.count, 30) : request.backtestYears
  const ready = !!screen.date && screen.universe > 0 && (screen.evaluated > 0 || screen.total > 0)
  progress({ ...step, status: ready ? 'completed' : 'failed', elapsed: Date.now() - parsed })
  const summary = en
    ? 'Matched ' + screen.total + ' stocks. Showing ' + screen.rows.length + ' in strategy order.'
    : '共匹配 ' + screen.total + ' 只股票，按策略排序展示 ' + screen.rows.length + ' 只。'
  const missing = en
    ? 'The strategy is ready. Sync daily prices and the required factors before screening.'
    : '策略已生成。当前缺少可用的日线或因子数据，请先同步量化数据。'
  const note = en
    ? 'Review the rules and parameters before starting a backtest.'
    : '请核对筛选条件和回测参数，确认后再启动回测。'
  const message = [ready ? summary : missing, note].join(' ')
  return { screen, message }
}
