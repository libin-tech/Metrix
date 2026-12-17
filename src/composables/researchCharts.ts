import type { FinancialReport, ResearchSeriesPoint } from '../../shared/research'
import { financialQuarter, offsetFinancialPeriod } from '../../shared/financialPeriods'
import type { TooltipComponentOption } from 'echarts/components'

export type ResearchTooltipFormatter = Exclude<NonNullable<TooltipComponentOption['formatter']>, string>

export function hoveredChartPoint<T>(points: readonly T[], params: Parameters<ResearchTooltipFormatter>[0]) {
  const entry = Array.isArray(params) ? params[0] : params
  return entry ? points[entry.dataIndex] : undefined
}

export function calculationTooltipContent(heading: string, rows: [string, string, string?][]) {
  const container = document.createElement('div')
  const title = document.createElement('strong')
  title.textContent = heading
  container.append(title)
  for (const [label, value, valueClass] of rows) {
    const line = document.createElement('div')
    line.textContent = label + ' · '
    const detail = document.createElement('span')
    detail.textContent = value
    if (valueClass) detail.className = valueClass
    line.append(detail)
    container.append(line)
  }
  return container
}

export function percentiles(values: number[]) {
  if (!values.length) return []
  const sorted = values.toSorted((a, b) => a - b)
  return [
    { name: 'p30', fraction: .3, color: '#d99b31' },
    { name: 'p50', fraction: .5, color: '#48a576' },
    { name: 'p70', fraction: .7, color: '#dd7445' },
  ].map(({ fraction, ...level }) => {
    const i = (sorted.length - 1) * fraction
    const low = Math.floor(i)
    return { ...level, value: sorted[low] + (sorted[Math.ceil(i)] - sorted[low]) * (i - low) }
  })
}

export const financialPeriodNames: Record<string, string> = { '03-31': 'q1', '06-30': 'half', '09-30': 'q3', '12-31': 'annual' }

export const financialFields = {
  revenue: '营业收入', operatingCost: '营业成本', salesFee: '销售费用', managementFee: '管理费用',
  researchFee: '研发费用', interest: '利息支出', operatingProfit: '营业利润', totalProfit: '利润总额',
  incomeTax: '所得税费用', netProfit: '净利润', profit: '归母净利润', cashFlow: '经营现金流净额',
  assets: '资产总计', currentAssets: '流动资产合计', nonCurrentAssets: '非流动资产合计',
  debt: '负债合计', equity: '所有者权益合计',
} as const
export type FinancialField = keyof typeof financialFields
export const operatingFees = ['salesFee', 'managementFee', 'researchFee'] as const

export const financialValue = (report: FinancialReport | undefined, field: FinancialField) =>
  report?.values[financialFields[field]] ?? null

export const difference = (a: number | null, b: number | null) => a == null || b == null ? null : a - b

export function singleQuarterStatements(points: readonly ResearchSeriesPoint[]): ResearchSeriesPoint[] {
  const byDate = new Map(points.map((point) => [point.date, point]))
  return points.map((point) => {
    if (financialQuarter(point.date) === 1) return point
    const previous = byDate.get(offsetFinancialPeriod(point.date, -1))
    const values = Object.fromEntries(Object.entries(point.values).map(([key, value]) => [
      key, difference(value, previous?.values[key] ?? null),
    ]))
    return { ...point, values }
  })
}

export const ratio = (a: number | null, b: number | null) => a == null || b == null || b <= 0 ? null : a / b * 100
export const growth = (a: number | null, b: number | null) => ratio(difference(a, b), b)

export function financialFlow(report: FinancialReport | undefined, balance: boolean) {
  const value = (field: FinancialField) => financialValue(report, field)
  const links: { source: string; target: string; value: number }[] = []
  const connect = (source: string, target: string, amount: number) => {
    if (amount > .01) links.push({ source, target, value: amount / 1e8 })
  }

  if (balance) {
    const assets = value('assets'), debt = value('debt'), equity = value('equity')
    if (assets == null || debt == null || equity == null || assets <= 0 || debt < 0 || equity < 0) return []
    if (Math.abs(assets - debt - equity) > 1) return []
    connect('assets', 'debt', debt)
    connect('assets', 'equity', equity)
    return links
  }

  const revenue = value('revenue'), cost = value('operatingCost'), net = value('netProfit')
  if (revenue == null || cost == null || net == null || revenue <= 0 || cost < 0 || net < 0) return []
  const gross = revenue - cost
  if (gross <= 0) return []
  connect('revenue', 'grossProfit', gross)
  connect('revenue', 'operatingCost', cost)

  const fees = operatingFees.map((field) => ({ field, amount: value(field) ?? 0 }))
    .filter(({ amount }) => amount > 0)
  const totalFees = fees.reduce((sum, { amount }) => sum + amount, 0)
  const splitFees = totalFees < gross
  if (splitFees) for (const { field, amount } of fees) connect('grossProfit', field, amount)

  const steps = [
    { source: 'grossProfit', from: splitFees ? gross - totalFees : gross, target: 'operatingProfit', to: value('operatingProfit'), adjust: 'operatingAdjustments' },
    { source: 'operatingProfit', from: value('operatingProfit'), target: 'totalProfit', to: value('totalProfit'), adjust: 'nonOperatingAdjustments' },
    { source: 'totalProfit', from: value('totalProfit'), target: 'netProfit', to: net, adjust: 'incomeTax' },
    { source: 'netProfit', from: net, target: 'profit', to: value('profit'), adjust: 'minorityInterest' },
  ]
  if (steps.some(({ from, to }) => from == null || to == null || from <= 0 || to < 0)) return []
  for (const step of steps) {
    const from = step.from!, to = step.to!
    const extra = to - from
    connect(step.source, step.target, Math.min(from, to))
    connect(step.adjust + 'In', step.target, extra)
    connect(step.source, step.adjust + 'Out', -extra)
  }
  return links
}
