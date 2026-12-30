import type { ChatAttachment, ChatSource, ChatStock } from '../../shared/chat.ts'

export interface ChatDraft {
  question: string
  attachment?: ChatAttachment
}

// One navigation only. Keep questions and private selection IDs out of URLs and browser storage.
let pending: ChatDraft | undefined
export function setChatDraft(draft: ChatDraft | undefined) {
  pending = draft
}
export function takeChatDraft() {
  const draft = pending
  pending = undefined
  return draft
}

export function researchStocks(sources: ChatSource[]) {
  const stocks = new Map<string, ChatStock>()
  for (const source of sources) {
    const members = source.stock ? [source.stock] : (source.members ?? [])
    for (const stock of members.filter((s) => /^\d{6}\.(SH|SZ)$/.test(s.code))) stocks.set(stock.code, stock)
  }
  return [...stocks.values()]
}

export function followUps(sources: ChatSource[], attachment?: ChatAttachment) {
  const used = new Set(sources.filter((s) => s.facts.length).map((s) => s.tool))
  const stocks = researchStocks(sources)
  const subject = stocks.map((stock) => stock.name).join('、')
  const charts = sources.flatMap((source) => source.datasets ?? [])
  const declining = charts.some((chart) => (chart.metrics.priceReturn ?? 0) < 0)
  const highPE = charts.some((chart) => (chart.metrics.peTtmPercentile ?? 0) >= 80)
  const suggestion = (key: string, context?: ChatAttachment) => ({ key, subject, attachment: context })
  const choices = {
    screen: ['weights', 'fragile'],
    backtest: ['benchmark', 'costs'],
    portfolio: ['concentration', 'losses'],
    market: ['rotation'],
    rotation: ['market'],
  }
  const topic = (Object.keys(choices) as (keyof typeof choices)[]).find((key) => used.has(key))
  const topics = topic
    ? choices[topic]
        .filter((key) => !used.has(key as ChatSource['tool']))
        .map((key) => suggestion(key, attachment))
    : []
  const metrics = ['valuation', 'financial', 'capital', 'quote'] as const
  const next = stocks.length ? metrics.filter((key) => !used.has(key)).map((key) => suggestion(key)) : []
  if (stocks.length >= 2 && !used.has('spread')) next.unshift(suggestion('spread'))
  if (used.has('quote') && !used.has('wyckoff')) next.unshift(suggestion('wyckoff'))
  if (used.has('capital') && !used.has('chips')) next.unshift(suggestion('chips'))
  if (declining) next.unshift(suggestion('weakness'))
  if (highPE) next.unshift(suggestion('premium'))
  if (used.has('financial')) next.push(suggestion('quality'))
  if (used.has('valuation')) next.push(suggestion('history'))
  return [...topics, ...next]
}
