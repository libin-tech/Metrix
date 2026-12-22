import type { FinancialReport } from '../../shared/research.js'
export type { FinancialReport } from '../../shared/research.js'
import { date, requireValue, type Row } from '../core.js'
import { disclosureDates } from './sources.js'
import type { Fuyao } from './fuyao.js'

export const statementsVersion = 2
const statements = {
  'income-statements': {
    operating_income: '营业收入',
    operating_costs: '营业成本',
    operating_expenses: '营业总成本',
    sales_fee: '销售费用',
    manage_fee: '管理费用',
    research_and_development_expenses: '研发费用',
    operating_profit: '营业利润',
    interest_expenses: '利息支出',
    profit_total: '利润总额',
    income_tax_expense: '所得税费用',
    net_profit: '净利润',
    parent_holder_net_profit: '归母净利润',
    basic_eps: '基本每股收益',
  },
  'balance-sheets': {
    assets_total: '资产总计',
    total_current_assets: '流动资产合计',
    non_current_nets_total: '非流动资产合计',
    cash: '货币资金',
    accounts_receivable: '应收账款',
    total_debt: '负债合计',
    holder_equity_total: '所有者权益合计',
  },
  'cash-flow-statements': {
    act_cash_flow_net: '经营现金流净额',
    invest_cash_flow_net: '投资现金流净额',
    financing_cash_flow_net: '筹资现金流净额',
    pay_fixed_assets_etc_cash: '购建长期资产支付的现金',
    pay_dividends_profits_interest_cash: '分配股利利润或偿付利息支付的现金',
    cash_equivalents_net_addition: '现金及现金等价物净增加额',
  },
}
const quarters = new Map([
  ['03-31', '第一季度报告'],
  ['06-30', '半年度报告'],
  ['09-30', '第三季度报告'],
  ['12-31', '年度报告'],
])

function windowFor(today: string) {
  const end = Date.parse(today + 'T00:00:00+08:00')
  const [year, month, day] = today.split('-').map(Number)
  const start = Date.UTC(year - 5, month - 1, day + 1, -8)
  return { start, end }
}

// Fuyao can timestamp prior-period comparisons with the later filing's date.
function needsDisclosureCheck(report: FinancialReport) {
  return Date.parse(report.disclosed) - Date.parse(report.periodEnd) > 180 * 86400000
}

async function verifyDisclosures(reports: FinancialReport[], code: string, signal: AbortSignal) {
  if (!reports.some(needsDisclosureCheck)) return
  const dates = await disclosureDates(code, signal).catch(() => new Map<string, string>())
  signal.throwIfAborted()
  for (const report of reports) {
    const day = dates.get(report.periodEnd)
    report.disclosed = day ?? (needsDisclosureCheck(report) ? '' : report.disclosed)
  }
}

export function currentReports(row: Row, today = date()) {
  const reports: FinancialReport[] = row.reports ?? []
  if (row.statementsVersion !== statementsVersion) return false
  if (!reports.length || row.checkedOn === today) return !!reports.length
  const [year, month] = today.split('-').map(Number)
  const lastQuarter = new Date(Date.UTC(year, Math.floor((month - 1) / 3) * 3, 0)).toISOString().slice(0, 10)
  const earliest = date(windowFor(today).start)
  const fieldCount = Object.values(statements).reduce(
    (count, fields) => count + Object.keys(fields).length,
    0,
  )
  return (
    reports.some((r) => r.periodEnd === lastQuarter) &&
    reports.every(
      (r) => r.disclosed && r.periodEnd >= earliest && Object.keys(r.values).length === fieldCount,
    )
  )
}

export async function financialReports(
  fu: Fuyao, code: string, today: string, signal: AbortSignal, pointInTime = false, earliest?: string,
) {
  const window = windowFor(today)
  const start = earliest ? Math.min(window.start, Date.parse(earliest + 'T00:00:00+08:00')) : window.start
  const end = window.end
  const reports = new Map<string, FinancialReport>()
  // Quarterly includes Q4 (the annual report). Merge statements by period, never by array position.
  for (const [path, fields] of Object.entries(statements)) {
    const query = `thscode=${code}&period=quarterly&start=${start}&end=${end}`
    const { item } = await fu.statement(path, query, signal)
    const seen = new Set<string>()
    for (const row of item) {
      const ms = row.period_end_ms
      requireValue(
        row.thscode === code &&
          row.currency === 'CNY' &&
          Number.isSafeInteger(ms) &&
          Number.isSafeInteger(row.report_date_ms) &&
          row.report_date_ms > 0,
        '财报标的、币种或日期无效',
        502,
      )
      if (ms < start || ms > end || date(row.report_date_ms) > today) continue
      const periodEnd = date(ms)
      const suffix = quarters.get(periodEnd.slice(5))
      requireValue(suffix && !seen.has(periodEnd), '财报报告期无效或重复', 502)
      seen.add(periodEnd)
      const report: FinancialReport = reports.get(periodEnd) ?? {
        name: periodEnd.slice(0, 4) + '年' + suffix,
        periodEnd,
        disclosed: '',
        values: {},
      }
      const disclosed = date(row.report_date_ms)
      if (!report.disclosed || (pointInTime ? disclosed > report.disclosed : disclosed < report.disclosed)) report.disclosed = disclosed
      for (const [key, label] of Object.entries(fields)) {
        const value = row[key]
        requireValue(value == null || Number.isFinite(value), '财报数值无效', 502)
        report.values[label] = value ?? null
      }
      reports.set(periodEnd, report)
    }
  }
  const sorted = [...reports.values()]
  if (pointInTime) {
    const dates = await disclosureDates(code, signal).catch(() => new Map<string,string>())
    signal.throwIfAborted()
    for (const report of sorted) {
      const disclosed = dates.get(report.periodEnd)
      if (disclosed && disclosed > report.disclosed) report.disclosed = disclosed
    }
  } else await verifyDisclosures(sorted, code, signal)
  sorted.sort((a, b) => b.disclosed.localeCompare(a.disclosed) || b.periodEnd.localeCompare(a.periodEnd))
  requireValue(
    sorted.some((r) => Object.values(r.values).some((v) => v != null)),
    '近五年暂无可分析的财报数据',
    404,
  )
  return sorted
}
