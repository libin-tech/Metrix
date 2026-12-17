import { date, requireValue, type Row } from '../core.js'
import type { InvestmentHighlight, ResearchSeriesPoint } from '../../shared/research.js'
import { symbol } from './fuyao.js'
import { json, report } from './sources.js'

const controlFields = {
  institutionParticipation: 'ORG_PARTICIPATE',
  mainCost: 'PRIME_COST',
  mainCost20: 'PRIME_COST_20DAYS',
  mainCost60: 'PRIME_COST_60DAYS',
}
const focusFields = { attention: 'MARKET_FOCUS', attentionRank: 'MARKET_FOCUS_RANK', attentionUniverse: 'TOTAL_MARKET' }
const desireFields = { participation: 'PARTICIPATION_WISH', participation5: 'PARTICIPATION_WISH_5DAYS' }
const capitalFields = {
  mainCapital: 'CAPITAL_FLOWS',
  mainCapital5: 'CAPITAL_FLOWS_5DAYS',
  mainCapitalRatio: 'CAPITAL_FLOWS_RATIO',
  mainCapitalRatio5: 'CAPITAL_FLOWS_5DAYSRATIO',
  industryCapital: 'BOARD_CAPITAL_FLOWS',
  industryCapital5: 'BOARD_CAPITAL_5FLOWS',
}
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''

async function comments(name: string, code: string, fields: Record<string, string>, matchCode = 'SECURITY_CODE', caption?: string) {
  const ticker = matchCode === 'SECURITY_CODE' ? code.slice(0, 6) : code
  const rows = await report(name, {
    filter: `(${matchCode}="${ticker}")`,
    pageSize: 30,
  })
  const points = new Map<string, ResearchSeriesPoint>()
  const today = date()
  for (const row of rows) {
    const tradeDate = text(row.TRADE_DATE).slice(0, 10)
    if (row[matchCode] !== ticker || !/^\d{4}-\d{2}-\d{2}$/.test(tradeDate) || tradeDate > today || points.has(tradeDate)) continue
    const values = Object.fromEntries(Object.entries(fields).map(([key, column]) => [
      key, Number.isFinite(row[column]) ? Number(row[column]) * (key === 'institutionParticipation' ? 100 : 1) : null,
    ]))
    if (Object.values(values).every((value) => value == null)) continue
    points.set(tradeDate, { date: tradeDate, values, caption: caption ? text(row[caption]) : undefined })
  }
  return [...points.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export const mainControl = (code: string) => comments(
  'RPT_DMSK_TS_STOCKEVALUATE', code, controlFields, 'SECURITY_CODE', 'PARTICIPATE_TYPE_CN',
)
export const capitalTrends = (code: string) => comments(
  'PRT_STOCK_CAPITALFLOWS', code, capitalFields, 'SECUCODE', 'BOARD_NAME',
)
export async function marketHeat(code: string) {
  const [attention, desire] = await Promise.all([
    comments('RPT_STOCK_MARKETFOCUS', code, focusFields),
    comments('RPT_STOCK_PARTICIPATION', code, desireFields),
  ])
  return { attention, desire }
}

export async function investmentHighlights(code: string): Promise<InvestmentHighlight[]> {
  const payload = await json('https://emweb.securities.eastmoney.com/PC_HSF10/CoreConception/PageAjax?code=' + symbol(code).toUpperCase())
  requireValue(Array.isArray(payload.hxtc), '投资要点响应格式错误', 502)
  return (payload.hxtc as Row[]).filter((row) => row.SECUCODE === code).map((row) => ({
    title: text(row.KEYWORD) || text(row.MAINPOINT),
    content: text(row.MAINPOINT_CONTENT),
  })).filter(({ title, content }) => title && content).slice(0, 30)
}
