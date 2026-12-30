import { requestsHoldings, type ChatScope, type ChatSource, type ChatStock } from '../../shared/chat.js'
import type { Row } from '../core.js'
import type { Message } from './model.js'

const lookups = {
  quote: /现价|股价|最新价|行情|涨跌幅|涨幅|跌幅|多少钱|price|quote|change/i,
  valuation: /市盈率|市净率|市现率|p\/?e(?:\s*ttm)?|p\/?b|pcf/i,
}

// Only a literal lookup can skip generation. Explanations, dates and comparisons use the normal planner.
export function lookupTool(question: string, stocks: ChatStock[]) {
  if (!stocks.length || requestsHoldings(question)) return
  let rest = question.toLowerCase()
  for (const { name, code } of stocks)
    rest = rest
      .replaceAll(name.toLowerCase(), '')
      .replaceAll(code.toLowerCase(), '')
      .replaceAll(code.slice(0, 6), '')
  if (!rest.replace(/[\s()（）？?]/g, '')) return 'quote'
  rest = rest.replace(
    /请问|帮我|查询|查一下|看看|今天|现在|当前|最新(?!价)|实时|一下|是多少|多少(?!钱)|what(?:'s| is)|current|today|the |of |for |[的呢是和与、，,？?。\s()（）]/gi,
    '',
  )
  return (Object.keys(lookups) as (keyof typeof lookups)[]).find(
    (key) => !!rest && rest.replace(lookups[key], '') === '',
  )
}

export function quickAnswer(scope: ChatScope, sources: ChatSource[], en: boolean) {
  return sources
    .map((source) => {
      const { stock, facts, id, asOf, datasets } = source
      const prefix = '**' + stock?.name + '** '
      const latest = datasets?.[0]
      const fields = Object.keys(latest?.series ?? {})
      const index = source.tool === 'valuation' && scope.metric ? fields.indexOf(scope.metric) : 0
      const fact = facts[index]
      if (!fact) return prefix + (en ? 'No matching data.' : '暂无对应数据。')
      const time = source.tool === 'quote' ? asOf + ' · ' : ''
      return prefix + time + fact + ' [' + id + ']'
    })
    .join('  \n')
}

export function comparisonFilter(text: string, previous?: ChatScope) {
  if (!previous || previous.stocks.length < 2 || requestsHoldings(text)) return
  const match = text.match(
    /^(?:请|再)?(?:剔除|去掉|排除)(?:其中)?(估值|市盈率|市净率|PE|PB)最(高|低)的(?:那一只|一只|公司|股票)?[。！!]?$/i,
  )
  if (!match) return
  return { key: /市净率|pb/i.test(match[1]) ? 'pb' : 'peTtm', highest: match[2] === '高' }
}

export function trimComparison(
  scope: ChatScope,
  sources: ChatSource[],
  filter: NonNullable<ReturnType<typeof comparisonFilter>>,
  en: boolean,
) {
  const label = filter.key === 'pb' ? 'PB' : 'PE (TTM)'
  const rows = sources.map((source) => {
    const chart = source.datasets?.[0]
    return { source, date: chart?.asOf, value: chart?.metrics[filter.key] }
  })
  const complete =
    rows.length === scope.stocks.length &&
    rows.every((r) => r.date && r.date === rows[0].date && (r.value ?? 0) > 0)
  const [first, second] = rows.sort((a, b) => (filter.highest ? -1 : 1) * (Number(a.value) - Number(b.value)))
  if (!complete || first.value === second.value)
    return {
      clarification: en
        ? 'No unique result with comparable, positive ' + label + '. Specify the stock to remove.'
        : '缺少同日有效正值或存在并列，无法按 ' + label + ' 唯一确定标的。请指定要剔除的股票。',
    }
  const stock = first.source.stock!
  const remaining = scope.stocks.filter((s) => s.code !== stock.code)
  const names = remaining.map((s) => s.name).join(en ? ', ' : '、')
  const refs = sources.map((s) => '[' + s.id + ']').join('')
  const direction = filter.highest ? (en ? 'highest' : '最高') : en ? 'lowest' : '最低'
  const content = en
    ? 'Removed **' +
      stock.name +
      '** with the ' +
      direction +
      ' ' +
      label +
      ' on ' +
      first.date +
      '. ' +
      refs +
      '\nRemaining stocks: ' +
      names
    : '按 ' +
      first.date +
      ' 的 ' +
      label +
      ' 比较，已剔除' +
      direction +
      '的 **' +
      stock.name +
      '**。' +
      refs +
      '\n剩余标的为' +
      names +
      '。'
  return { content, remaining }
}

export function chatPrompts(history: Row[], scope: ChatScope, isolated: boolean): Message[] {
  const current: Message = { role: 'user', content: history.at(-1)!.content }
  if (isolated || scope.tools.includes('portfolio') || requestsHoldings(current.content)) return [current]
  const codes = new Set(scope.stocks.map((s) => s.code))
  const prompts: Message[] = []
  for (let i = history.length - 2; i > 0 && prompts.length < 6; i -= 2) {
    const answer = history[i],
      user = history[i - 1]
    if (
      answer.role !== 'assistant' ||
      user.role !== 'user' ||
      user.attachment ||
      requestsHoldings(user.content)
    )
      break
    if (answer.scope?.tools.includes('portfolio') || answer.screen) break
    if (answer.steps?.at(-1)?.state !== 'completed' || !answer.content) continue
    const targets: ChatStock[] = answer.scope?.stocks ?? []
    if ((codes.size || targets.length) && !targets.some((s) => codes.has(s.code))) break
    prompts.unshift(
      { role: 'user', content: user.content.slice(0, 400) },
      {
        role: 'assistant',
        content: answer.content
          .replace(/\[\d+\]/g, '')
          .split(/\n\s*\n/)[0]
          .slice(0, 500),
      },
    )
  }
  return [...prompts, current]
}

// Compare current values independently of each stock's historical percentiles.
export function comparisonOrder(sources: ChatSource[], stocks: ChatStock[]) {
  const keys = [
    'peTtm',
    'pb',
    'pcf',
    'roe',
    'netMargin',
    'grossMargin',
    'priceReturn',
    'cashRatio',
    'coreRatio',
    'debtRatio',
    'coverage',
    'cashFlow',
    'freeCash',
  ]
  const orders: Record<string, string[]> = {}
  for (const key of keys) {
    const charts = sources.flatMap((source) => source.datasets ?? []).filter((chart) => key in chart.metrics)
    const codes = new Set(charts.map((chart) => chart.code))
    const compatible =
      stocks.length >= 2 &&
      charts.length === stocks.length &&
      stocks.every((stock) => codes.has(stock.code)) &&
      charts.every(
        (chart) =>
          Number.isFinite(chart.metrics[key]) &&
          chart.asOf.slice(0, 10) === charts[0].asOf.slice(0, 10) &&
          chart.from === charts[0].from &&
          chart.mode === charts[0].mode,
      )
    if (!compatible) continue
    const values = charts.map((chart) => Number(chart.metrics[key]))
    if (
      new Set(values).size !== charts.length ||
      (['peTtm', 'pb', 'pcf'].includes(key) && values.some((n) => n <= 0))
    )
      continue
    orders[key] = charts
      .sort((a, b) => Number(b.metrics[key]) - Number(a.metrics[key]))
      .map((chart) => chart.name)
  }
  return orders
}

export function answerFormat(scope: ChatScope, en: boolean) {
  const focus =
    scope.stocks.length > 1
      ? '比较同口径差异，按 descendingMetrics 中的从高到低顺序核对结论。指标绝对值与历史分位不同，不对缺失或不同日期的数据排序。不自行计算或估算差额。'
      : '围绕提问解释关键变化及影响，区分事实和待验证假设。'
  const headings = en ? '## Observed data / ## Risks and hypotheses' : '## 客观数据 / ## 风险与待验证假设'
  return (
    '首段直接给结论，最多两句，不加标题。' +
    focus +
    '有数据的分析另起段，依次使用两个独立 Markdown 标题 ' +
    headings +
    '。列出最多三条关键依据，风险与局限只写相关内容。概念问题可直接简答。'
  )
}
