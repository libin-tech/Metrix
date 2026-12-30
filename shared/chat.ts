import type { FactorRow, StrategyDefinition } from './quant.js'

export interface ChatStudy {
  taskIds?: number[]
  kind: 'holdingDays' | 'rebalanceDays' | 'threshold' | 'split' | 'review'
  values?: number[]
  factor?: string
  years?: number
  benchmark?: string
  taskId?: number
  strategy?: StrategyDefinition
}
export type ChatSelection = true | (StrategyDefinition & { backtestYears?: number })
export type ChatScreen = {
  strategy: StrategyDefinition
  date: string | null
  total: number
  universe: number
  evaluated: number
  rows: FactorRow[]
  fields: string[]
  backtestYears?: number
}
export type TrackedMetric = {
  code: string
  name: string
  tool: ChatTool
  key: string
  value: number
  asOf: string
}
export type ResearchCheck = {
  checked: string
  metrics?: TrackedMetric[]
  candidates?: ChatStock[]
  asOf?: string
  failed?: boolean
}
export type ResearchTracking = { enabled: boolean; history: ResearchCheck[] }
export type TrackAction = 'start' | 'refresh' | 'stop'
export const stockTools = ['quote', 'valuation', 'financial', 'capital', 'chips', 'wyckoff'] as const
export const researchTools = [...stockTools, 'spread', 'rotation'] as const
export type StockTool = (typeof stockTools)[number]
export type ChatTool = (typeof researchTools)[number] | 'market' | 'portfolio'
export type ChatAttachment =
  | { tool: 'portfolio'; holdingIds: number[] }
  | {
      tool: 'screen' | 'backtest'
      asOf: string
      facts: string[]
      stock?: ChatStock
      taskId?: number
      taskIds?: number[]
      strategy?: string
    }
export type ChatResearch = {
  tracking?: boolean
  checked?: string
  failed?: boolean
  id: number
  title: string
  revision: string
  createTime: string
}
export function requestsHoldings(text: string) {
  const explicit =
    /我(?:的)?(?:持有|组合风险)|我的.{0,16}(?:持仓|账户|盈亏)|(?:^|看看|分析|查看|诊断)(?:一下)?(?:持仓|账户|盈亏)|my (?:portfolio|holdings)|^portfolio/i
  return explicit.test(text) && !/不要|不用|不看|不含|不分析|忽略|without|ignore|don.t/i.test(text)
}
export type ChatStock = { code: string; name: string }
export type ChatScope = {
  stocks: ChatStock[]
  tools: ChatTool[]
  range?: { unit: 'days' | 'years'; count: number }
  returnYears?: number[]
  metric?: string
  pending?: 'compare' | 'select'
  annual?: boolean
  mode: 'cumulative' | 'quarter' | 'ttm'
}
export type ChatQuery = Pick<ChatScope, 'mode' | 'range'> & {
  codes: string[]
  tools: (typeof researchTools)[number][]
  annual: boolean
}
export type ChatDataset = {
  name: string
  code: string
  asOf: string
  dates: string[]
  series: Record<string, (number | null)[]>
  metrics: Record<string, number | null>
  preferredMetric?: string
  from?: string
  mode?: ChatScope['mode']
}
export interface ChatSource {
  collectedAt?: string
  members?: ChatStock[]
  datasets?: ChatDataset[]
  id: number
  tool: ChatTool | ChatAttachment['tool']
  stock?: ChatStock
  asOf: string
  facts: string[]
  warning?: string
}

export type TrackableAnswer = { screen?: ChatScreen; sources?: ChatSource[]; scope?: ChatScope }
// Keep the complete evidence for citations, but display and track only the active stocks.
export function scopedSources({ scope, sources = [] }: TrackableAnswer) {
  if (!scope?.stocks.length) return sources
  const codes = new Set(scope.stocks.map((stock) => stock.code))
  return sources.filter(
    (source) =>
      (!source.stock || codes.has(source.stock.code)) &&
      source.members?.every((s) => codes.has(s.code)) !== false,
  )
}

const primaryMetric: Partial<Record<ChatTool, string>> = {
  quote: 'latest',
  market: 'latest',
  financial: 'profit',
  valuation: 'peTtm',
  capital: 'mainCapital',
  chips: 'institutionParticipation',
  wyckoff: 'volumeRatio',
  spread: 'correlation',
}

export function trackingSnapshot(answer: TrackableAnswer, checked: string): ResearchCheck | undefined {
  const { screen, scope, sources } = answer
  if (screen?.date && screen.universe && (screen.evaluated || screen.total)) {
    const candidates = screen.rows.map(({ code, name }) => ({ code, name }))
    return { checked, candidates, asOf: screen.date }
  }
  if (!scope?.tools.length || scope.tools.includes('portfolio')) return
  const metrics = scopedSources({ scope, sources }).flatMap((source) =>
    (source.datasets ?? []).flatMap((chart) => {
      if (source.tool === 'screen' || source.tool === 'backtest') return []
      if (source.stock && !scope.stocks.some((stock) => stock.code === chart.code)) return []
      const keys = [scope.metric, primaryMetric[source.tool], ...Object.keys(chart.metrics)]
      const key = keys.find((k) => k && Number.isFinite(chart.metrics[k]))
      if (!key) return []
      return [
        {
          code: chart.code,
          name: chart.name,
          tool: source.tool,
          key,
          value: chart.metrics[key]!,
          asOf: chart.asOf,
        },
      ]
    }),
  )
  if (metrics.length) return { checked, metrics }
}

export function metricIdentity(item: TrackedMetric) {
  return [item.tool, item.code, item.key].join('/')
}
