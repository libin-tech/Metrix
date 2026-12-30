import { z } from 'zod'
import {
  stockTools,
  researchTools,
  requestsHoldings,
  type ChatStock,
  type ChatScreen,
  type ChatScope,
  type ChatTool,
  type StockTool,
} from '../../shared/chat.js'
import type { Row } from '../core.js'
import { lookupTool } from './chatAnswer.js'
import { parseModelJson } from './briefJournal.js'
import type { Models } from './model.js'

const toolRules: Record<StockTool, RegExp> = {
  quote:
    /技术|日线|k\s*线|蜡烛图|candlestick|趋势|走势|行情|现价|最新价|多少钱|涨跌|涨幅|跌幅|回撤|成交|量价|均线|股价|价格|收盘|放量|缩量|macd|rsi|ma\d|price|quote|trend|technical|drawdown/i,
  valuation: /估值|贵吗|贵么|市盈|市净|市现|pcf|贵不贵|便宜|高估|低估|分位|\bp\/?[eb]\b|valuation|expensive/i,
  financial:
    /基本面|偿债|净现比|流动比率|速动比率|solvency|current ratio|quick ratio|财务|财报|年报|季报|营收|收入|盈利|利润|现金流|负债|毛利|净利|扣非|净资产收益率|存货|应收账款|inventory|receivables|roe|revenue|profit|earnings|financial|cash flow/i,
  capital: /主力(?!筹码|成本|控盘)|资金流|资金动向|资金行为|资金面|capital flow/i,
  chips:
    /股东户数|股东分析|筹码|主力成本|主力控盘|机构参与度|shareholder|institutional participation|chip distribution/i,
  wyckoff: /威科夫|量价结构|吸筹|派发|支撑位|阻力位|wyckoff|price.volume structure/i,
}
const metricRules: Record<string, RegExp> = {
  cashRatio: /净现比|盈利质量|利润质量|earnings quality/i,
  debtRatio: /负债率|财务健康|偿债|solvency|financial health/i,
  currentRatio: /流动比率|current ratio/i,
  quickRatio: /速动比率|quick ratio/i,
  coreRatio: /扣非利润占比|adjusted earnings share/i,
  freeCash: /自由现金流|free cash flow/i,
  cashFlow: /现金流|cash flow/i,
  grossMargin: /毛利率|gross margin/i,
  netMargin: /净利率|net margin/i,
  roe: /roe|净资产收益率/i,
  adjustedProfit: /扣非|adjusted profit/i,
  profit: /利润|盈利|profit/i,
  revenue: /营收|收入|revenue/i,
  inventory: /存货|inventory/i,
  receivables: /应收账款|receivables/i,
  pb: /市净|\bp\/?b\b/i,
  pcf: /市现|pcf/i,
  peTtm: /市盈|\bp\/?e\b/i,
  priceReturn: /涨跌幅|涨幅|price return/i,
  close: /收盘价|closing price/i,
}
function matchingKeys<K extends string>(rules: Record<K, RegExp>, question: string) {
  return (Object.keys(rules) as K[])
    .map((key) => ({ key, index: question.search(rules[key]) }))
    .filter((row) => row.index >= 0)
    .sort((a, b) => a.index - b.index)
    .map((row) => row.key)
}
const publicRules = {
  market: /大盘|指数|市场|沪深300|深证成指|创业板指|科创50|index|market|shanghai composite/i,
  rotation: /板块|行业|轮动|sector|rotation/i,
}
const pairIntent = /相关性|相关系数|联动性|价差|价格比|correlated|correlation|price spread|price ratio/i
const comparison = /对比|比较|相比|哪[个家只]|谁|加上|再加|加入|新增|一起|\badd\b|compare|versus|\bvs\b/i
const quantity: Record<string, number> = {
  一: 1,
  两: 2,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
}
const holdingOutlook = /长期持有|长线持有|长持|继续持有|值得持有|long[- ]term hold|hold (?:it )?(?:long[- ]term|for the long term)/i
const priceReturns = /持有.{0,40}(?:收益|回报)|(?:历史|投资|区间)(?:收益|回报)|holding.period return|historical returns?/i

function returnHorizons(text: string) {
  const list = text.match(/(?<![\d年月日])(?:[一二两三四五六七八九十]|\d{1,2})(?:\s*(?:年|years?)?\s*(?:[,，、/]|和|及|或|and)\s*(?:[一二两三四五六七八九十]|\d{1,2}))+\s*(?:年|years?)/i)
  if (!list) return
  const counts = list[0].match(/\d+|[一二两三四五六七八九十]/g) ?? []
  const years = [...new Set(counts.map(n => quantity[n] ?? Number(n)))]
  return years.length > 1 && years.every(n => n > 0) ? years : undefined
}
export const screenReference = /(?:上次|之前的?|原来?的?)(?:选股|筛选)|previous screen/i
const rankedPattern =
  /(?:前|第)\s*([一两二三四五六七八九十]|\d{1,3})\s*(?:只|家|名|个)|\b(?:top|first)\s+(\d{1,3})\b/i
export function rankedTargets(text: string, screen?: ChatScreen): ChatStock[] | undefined {
  if (!screen || !/对比|比较|分析|研究|看看|走势|估值|技术面|基本面|compare|analy[sz]e/i.test(text)) return
  const match = text.match(rankedPattern)
  if (!match || /选股|筛选|筛出|回测|backtest|screen/i.test(text.replace(screenReference, ''))) return
  const n = quantity[match[1]] ?? Number(match[1] ?? match[2])
  if (n < 1 || n > screen.rows.length) return []
  const rows = match[0].startsWith('第') ? screen.rows.slice(n - 1, n) : screen.rows.slice(0, n)
  return rows.map(({ name, code }) => ({ name, code }))
}
export function rangeOf(text: string): ChatScope['range'] {
  const match = text.match(
    /(\d{1,4}|[一两二三四五六七八九十])\s*(?:个)?(交易日|天|日|年|years?|(?:trading )?days?)/i,
  )
  if (!match || text.slice(match.index! + match[0].length).startsWith('均线')) return
  const count = quantity[match[1]] ?? Number(match[1])
  const years = /年|year/i.test(match[2])
  if (count > 0 && count <= (years ? 100 : 9999)) return { count, unit: years ? 'years' : 'days' }
}
const intent = z.object({
  mentions: z.array(z.string().trim().min(2).max(20)).max(8),
  tools: z.array(z.enum(stockTools)).max(4),
})
// The model may only suggest literal mentions and public read-only tools. Resolve all identities locally.
async function infer(question: string, models: Models, signal: AbortSignal) {
  const result = await models.run(
    [
      {
        role: 'system',
        content:
          '提取本句明确提及的沪深股票简称原文和分析维度。只返回 JSON {"mentions":[],"tools":[]}。不得编造或补全名称，不提取代词、行业、指数。tools 只选 quote(量价技术)、valuation(估值)、financial(基本面)、capital(资金)。未指定则留空。',
      },
      { role: 'user', content: question },
    ],
    { signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]), reasoningEffort: 'low' },
  )
  return { ...intent.parse(parseModelJson(result.content)), tokens: result.tokens }
}
function matchStocks(question: string, basics: Row[]) {
  const text = question.toUpperCase()
  const matches = basics
    .flatMap(({ tsCode, name }) => {
      if (!name || !tsCode) return []
      const index = text.indexOf(name.toUpperCase())
      return index < 0 ? [] : [{ index, code: tsCode as string, name: name as string }]
    })
    .sort((a, b) => a.index - b.index || b.name.length - a.name.length)
  const hits: (ChatStock & { index: number })[] = []
  for (const item of matches) {
    const last = hits.at(-1)
    if (!last || item.index >= last.index + last.name.length) hits.push(item)
  }
  const unknown: string[] = []
  for (const m of text.matchAll(/(?<!\d)\d{6}(?:\.(?:SH|SZ|BJ))?(?!\d)/g)) {
    const stock = basics.find((row) => row.tsCode === m[0] || row.tsCode?.slice(0, 6) === m[0])
    if (stock) hits.push({ code: stock.tsCode, name: stock.name, index: m.index })
    else unknown.push(m[0])
  }
  return { hits, unknown }
}
const modeRules: [RegExp, ChatScope['mode']][] = [
  [/单季|quarter/i, 'quarter'],
  [/ttm|滚动十二个月/i, 'ttm'],
  [/累计|年报|ytd/i, 'cumulative'],
]
const selectionRules: [RegExp, (stocks: ChatStock[]) => ChatStock[]][] = [
  [/前者|前一个|第一[家只个]|former/i, (stocks) => stocks.slice(0, 1)],
  [/第二[家只个]/, (stocks) => stocks.slice(1, 2)],
  [/第三[家只个]/, (stocks) => stocks.slice(2, 3)],
  [/第四[家只个]/, (stocks) => stocks.slice(3, 4)],
  [/后者|后一个|latter/i, (stocks) => stocks.slice(-1)],
]
export const researchQuery = z
  .object({
    codes: z
      .array(z.string().regex(/^\d{6}\.(SH|SZ)$/))
      .min(1)
      .max(4),
    tools: z.array(z.enum(researchTools)).min(1).max(researchTools.length),
    range: z
      .union([
        z.object({ unit: z.literal('years'), count: z.number().int().min(1).max(5) }),
        z.object({ unit: z.literal('days'), count: z.number().int().min(1).max(1250) }),
      ])
      .optional(),
    mode: z.enum(['cumulative', 'quarter', 'ttm']),
    annual: z.boolean(),
  })
  .strict()
  .refine(
    (q) =>
      new Set(q.codes).size === q.codes.length &&
      new Set(q.tools).size === q.tools.length &&
      (!q.tools.includes('spread') || q.codes.length >= 2),
  )

const isStockTool = (tool: ChatTool): tool is StockTool => stockTools.some((key) => key === tool)
const distinct = <T>(items: T[]) => [...new Set(items)]
export async function planChat(
  question: string,
  basics: Row[],
  previous: ChatScope | undefined,
  models: Models,
  signal: AbortSignal,
  en: boolean,
  ranked?: ChatStock[],
  query?: z.infer<typeof researchQuery>,
) {
  if (query) {
    const { codes, ...criteria } = query
    const stocks = codes.flatMap((code) => {
      const match = basics.find((row) => row.tsCode === code)
      return match?.name ? [{ code, name: String(match.name) }] : []
    })
    const scope: ChatScope = { ...criteria, stocks }
    return {
      scope,
      tokens: 0,
      quick: undefined,
      clarification:
        stocks.length === codes.length
          ? undefined
          : en
            ? 'Check the selected ticker codes.'
            : '部分股票代码未识别，请检查研究范围。',
    }
  }
  const { hits, unknown } = matchStocks(question, basics)
  if (ranked) hits.push(...ranked.map((stock, index) => ({ ...stock, index: index - ranked.length })))
  const prior = previous?.stocks ?? []
  const removing =
    !!prior.length && !ranked && /^(?:请|再)?(?:剔除|去掉|排除|移除|remove |exclude )/i.test(question)
  const quick = !ranked && !unknown.length ? lookupTool(question, hits.length ? hits : prior) : undefined
  const global = matchingKeys(publicRules, question)
  const concept = /什么是|是什么意思|怎么计算|如何计算|what is|explain the/i.test(question)
  const privateData = !concept && requestsHoldings(question)
  const pair = pairIntent.test(question)
  const holding = holdingOutlook.test(question)
  const horizons = /收益|回报|涨跌幅|涨幅|跌幅|returns?/i.test(question) ? returnHorizons(question) : undefined
  const compare = pair || (!horizons && comparison.test(question)) || (previous?.pending === 'compare' && hits.length === 1)
  const range = horizons ? { unit: 'years' as const, count: Math.max(...horizons) } : rangeOf(question)
  const candidates = matchingKeys(toolRules, question)
  const explicitQuote = toolRules.quote.test(
    question.replace(/威科夫量价(?:结构)?|量价结构|价格比|price (?:spread|ratio)/gi, ''),
  )
  const tools: ChatTool[] = quick ? [quick] : candidates.filter((tool) => tool !== 'quote' || explicitQuote)
  if (holding) tools.push('quote', 'valuation', 'financial')
  else if (horizons || priceReturns.test(question)) tools.push('quote')
  if (pair) tools.push('spread')
  const metric = matchingKeys(metricRules, question)[0]
  const select = selectionRules.find(([pattern]) => pattern.test(question))?.[1]
  const referring =
    !!select ||
    /它|这[两几些家只]|剩下|其余|其他两|继续|只看|为什么|风险呢|展开讲|原因呢|remaining|why|再|改|换|呢|their|\bit\b|both/i.test(
      question,
    )
  const followUp =
    !!(previous?.tools.length || previous?.stocks.length) &&
    !hits.length &&
    (referring || !!range || !!tools.length)
  const count = distinct(hits.map((h) => h.code)).length
  const research = /分析|看看|研究|对比|比较|怎么样|股价|analy[sz]|compare/i.test(question)
  const missingName = !count && (!followUp || (research && !referring)) && (research || !!tools.length)
  const mixedNames =
    count === 1 &&
    hits.some((h) => {
      const offset = question.indexOf(h.name)
      if (offset < 0) return false
      return (
        /[一-龥]{2,}(?:和|与|、)$/.test(question.slice(0, offset)) ||
        /^(?:和|与|、)[一-龥]{2,}/.test(question.slice(offset + h.name.length))
      )
    })
  const incompleteComparison = count === 1 && compare && !previous?.stocks.length
  const unclearMetric =
    count > 0 &&
    !tools.length &&
    !compare &&
    !/分析一下|^分析|^看看/.test(question) &&
    question.length > hits[0].name.length
  const ambiguous =
    !ranked &&
    !removing &&
    !quick &&
    !concept &&
    !global.length &&
    !privateData &&
    !unknown.length &&
    (missingName || mixedNames || incompleteComparison || unclearMetric)
  let tokens = 0
  if (ambiguous) {
    const parsed = await infer(question, models, signal).catch(() => null)
    signal.throwIfAborted()
    tokens = parsed?.tokens ?? 0
    if (!tools.length) tools.push(...(parsed?.tools ?? []))
    for (const name of parsed?.mentions ?? []) {
      if (!question.includes(name) || hits.some((h) => h.name.includes(name))) continue
      const candidates = basics.filter((s) => s.name?.includes(name))
      if (candidates.length !== 1) unknown.push(name)
      else hits.push({ code: candidates[0].tsCode, name: candidates[0].name, index: question.indexOf(name) })
    }
  }
  const named = [
    ...new Map(
      hits.sort((a, b) => a.index - b.index).map(({ code, name }) => [code, { code, name }]),
    ).values(),
  ]
  const added = named.filter((stock) => !prior.some((s) => s.code === stock.code))
  const extend =
    !removing &&
    compare &&
    (named.length === 1 || /加上|再加|加入|新增|\badd\b/i.test(question)) &&
    added.length > 0
  const sectorFollowUp =
    global.includes('rotation') && /所属|所在|它|这两|它们|行业景气度呢|their|its sector/i.test(question)
  const inherit =
    !named.length &&
    (!global.length || sectorFollowUp) &&
    !privateData &&
    (followUp || sectorFollowUp) &&
    !concept
  const selected = select ? select(prior) : prior
  const excluded = named.length ? named : (select?.(prior) ?? [])
  const remaining = prior.filter((s) => !excluded.some((item) => item.code === s.code))
  const stocks = removing ? remaining : extend ? [...prior, ...added] : inherit ? selected : named
  const continuing = removing || inherit || extend || named.some((s) => prior.some((p) => p.code === s.code))
  const base = continuing ? previous : undefined
  const previousTools = base?.tools.filter((tool) => tool !== 'portfolio') ?? []
  const requested: ChatTool[] = [...global]
  if (privateData) requested.push('portfolio')
  const inheritedTools = previousTools.filter(
    (tool) => isStockTool(tool) || tool === 'spread' || tool === 'rotation',
  )
  if (stocks.length && (tools.length || !global.length))
    requested.push(...(tools.length ? tools : inheritedTools))
  if (stocks.length && !requested.length) requested.push('quote')
  if (!requested.length && inherit) requested.push(...previousTools)
  const mode =
    modeRules.find(([pattern]) =>
      pattern.test(question.replace(/(?:市盈率|市现率|p\/?e|pcf)[（(\s]*ttm/gi, '')),
    )?.[1] ??
    base?.mode ??
    'cumulative'
  const annual =
    /年报|annual report/i.test(question) || (!!base?.annual && !/单季|季报|ttm|quarter/i.test(question))
  const scope: ChatScope = {
    stocks,
    tools: distinct(requested),
    range: range ?? (quick && named.length && !continuing ? undefined : base?.range),
    returnYears: horizons ?? (!range && !quick && requested.includes('quote') ? base?.returnYears : undefined),
    mode,
    annual,
    metric: metric ?? (!tools.length ? base?.metric : undefined),
  }
  if (scope.tools.includes('spread') && stocks.length === 1) scope.pending = 'compare'
  if (inherit && stocks.length > 1 && /它(?!们)|该股|这只|\bit\b/i.test(question)) scope.pending = 'select'
  if (
    compare &&
    stocks.length === 1 &&
    !global.length &&
    !privateData &&
    !/历史|过去|同比|环比|去年|上年|同期|自己|自身|前期|之前|histor/i.test(question)
  )
    scope.pending = 'compare'
  const choices = stocks.map((s) => s.name + ' ' + s.code).join('、')
  const issues: [boolean, string][] = [
    [
      !!scope.range &&
        scope.tools.some((tool) => tool === 'spread' || tool === 'wyckoff') &&
        scope.range.count > (scope.range.unit === 'days' ? 1250 : 5),
      en
        ? 'Choose at most 5 years or 1,250 sessions for price analysis.'
        : '量价与价差分析请选择不超过 5 年或 1250 个交易日。',
    ],
    [
      removing && (!excluded.length || added.length > 0 || !remaining.length),
      en
        ? 'Specify stocks in the comparison to remove and keep at least one.'
        : '请指定对比中要剔除的股票，并至少保留一只。',
    ],
    [
      ranked?.length === 0,
      en ? 'Choose a rank from the displayed results.' : '请指定本次选股展示名单内的名次。',
    ],
    [
      inherit && !!select && !selected.length,
      en ? 'Please specify a valid stock in this comparison.' : '当前对比中没有该标的，请指定名称或代码。',
    ],
    [
      unknown.length > 0 || stocks.some((s) => !/^\d{6}\.(SH|SZ)$/.test(s.code)),
      en
        ? 'Please check the security and provide its Shanghai or Shenzhen A-share code.'
        : '部分标的未识别或不在沪深 A 股范围内，请确认名称或提供完整代码。',
    ],
    [
      stocks.length > 4,
      en ? 'Please select up to four stocks for a comparison.' : '请将本次对比缩小到 4 只以内。',
    ],
    [
      scope.pending === 'select',
      en ? 'Which stock do you mean? ' + choices : '你想继续分析哪一只？' + choices,
    ],
    [
      scope.pending === 'compare',
      en ? 'Please specify the other stock by name or code.' : '请补充要对比的另一只股票名称或代码。',
    ],
    [
      !concept &&
        !stocks.length &&
        !requested.length &&
        (ambiguous || (!!tools.length && /它|该股|这只/.test(question))),
      en ? 'Please provide a stock name or code.' : '请提供沪深 A 股名称或六位代码，以便获取对应数据。',
    ],
  ]
  return { scope, tokens, quick, clarification: issues.find(([match]) => match)?.[1] }
}
