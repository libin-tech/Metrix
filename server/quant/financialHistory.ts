import { date, requireValue, type Row } from '../core.js'
import { json } from '../market/sources.js'
import type { FactorValues } from '../../shared/quant.js'

const statementDate = (value: unknown) =>
  typeof value === 'string' && /^\d{8}$/.test(value)
    ? `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6)}`
    : ''
const amount = (value: unknown) =>
  value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value))
    ? Number(value)
    : null
const ratio = (numerator: number | null, denominator: number | null) =>
  numerator != null && denominator != null && denominator !== 0 ? (numerator / denominator) * 100 : null

type Statement = { disclosed: string; fields: Map<string, Row> }

async function sinaStatement(code: string, source: string, start: string, end: string, signal: AbortSignal) {
  const paperCode = code.slice(-2).toLowerCase() + code.slice(0, 6)
  const query = new URLSearchParams({ paperCode, source, type: '0', page: '1', num: '100' })
  const response = await json(
    'https://quotes.sina.cn/cn/api/openapi.php/CompanyFinanceService.getFinanceReport2022?' + query,
    { signal },
  )
  const payload = response.result?.data?.report_list
  requireValue(
    response.result?.status?.code === 0 && payload && typeof payload === 'object',
    '新浪历史财报缺失',
    502,
  )
  const rows = new Map<string, Statement>()
  for (const [key, record] of Object.entries(payload) as [string, Row][]) {
    const period = statementDate(key),
      disclosed = statementDate(record.publish_date)
    if (
      period < start ||
      period > end ||
      disclosed < period ||
      disclosed > date() ||
      record.rCurrency !== 'CNY' ||
      !String(record.rType).includes('合并') ||
      !Array.isArray(record.data)
    )
      continue
    rows.set(period, {
      disclosed,
      fields: new Map(
        record.data.filter((item: Row) => item.item_field).map((item: Row) => [item.item_field, item]),
      ),
    })
  }
  return rows
}

export function sinaFundamentalValues(
  profitReport: Statement | undefined,
  assetsReport: Statement | undefined,
): FactorValues {
  const fields = (statement: Statement | undefined, key: string) =>
    amount(statement?.fields.get(key)?.item_value)
  const change = (statement: Statement | undefined, key: string) => {
    const value = amount(statement?.fields.get(key)?.item_tongbi)
    return value == null ? null : value * 100
  }
  const revenueKey = fields(profitReport, 'BIZTOTINCO') != null ? 'BIZTOTINCO' : 'BIZINCO'
  const profitKey = fields(profitReport, 'PARENETP') != null ? 'PARENETP' : 'NETPARECOMPPROF'
  const revenue = fields(profitReport, revenueKey)
  const profit = fields(profitReport, profitKey)
  const cost = fields(profitReport, 'BIZCOST')
  return {
    cumulativeProfit: profit,
    cumulativeRevenue: revenue,
    equity: fields(assetsReport, 'PARESHARRIGH') ?? fields(assetsReport, 'PARECOMPSHARRIGHT'),
    grossMargin: ratio(revenue != null && cost != null ? revenue - cost : null, revenue),
    netMargin: ratio(profit, revenue),
    debtRatio: ratio(fields(assetsReport, 'TOTLIAB'), fields(assetsReport, 'TOTASSET')),
    revenueGrowth: change(profitReport, revenueKey),
    profitGrowth: change(profitReport, profitKey),
  }
}

export async function sinaFinancialHistory(code: string, start: string, end: string, signal: AbortSignal) {
  const income = await sinaStatement(code, 'lrb', start, end, signal)
  await new Promise((resolve) => setTimeout(resolve, 400))
  const balance = await sinaStatement(code, 'fzb', start, end, signal)
  await new Promise((resolve) => setTimeout(resolve, 400))
  const cash = await sinaStatement(code, 'llb', start, end, signal)
  const fundamentals = [...new Set([...income.keys(), ...balance.keys()])].flatMap((period) => {
    const profitReport = income.get(period),
      assetsReport = balance.get(period)
    const disclosed = [profitReport?.disclosed, assetsReport?.disclosed].filter(Boolean).sort().at(-1)
    if (!disclosed) return []
    const values = sinaFundamentalValues(profitReport, assetsReport)
    return [{ code, period, disclosed, values }]
  })
  const cashflows = [...cash.entries()].map(([period, report]) => ({
    code,
    period,
    disclosed: report.disclosed,
    netCash:
      amount(report.fields.get('CASHNETR')?.item_value) ??
      amount(
        [...report.fields.values()].find((item) =>
          /现金及现金等价物(?:的)?净增加额$/.test(String(item.item_title).trim()),
        )?.item_value,
      ),
  }))
  return { fundamentals, cashflows }
}
