import type { ResearchSeriesPoint } from '../../shared/research'
import { difference, ratio } from './researchCharts'

const operating = '#5097d3'
const investing = '#d6953d'
const financing = '#5ba07c'
const colors = ['#5097d3', '#7d76cb', '#d6953d', '#47a596', '#ae6eb0', '#6a9c59', '#d67360', '#4a99a9', '#9b803e', '#657ebe', '#c17495', '#8691a3']
const cashCategories = ['operating', 'investing', 'financing']
const cashColors = [operating, investing, financing]

export const cashViews = ['cashIn', 'cashOut', 'netCash', 'freeCash', 'cashProfile', 'cashPurchaseSales', 'capex'] as const
export const assetParts = [
  'cashAssets', 'tradingAssets', 'receivables', 'otherReceivables', 'inventory', 'fixedAssets',
  'constructionAssets', 'equityInvestments', 'intangibleAssets', 'goodwill', 'prepayments', 'otherAssets',
] as const
export const assetRatios = [...assetParts, 'currentAssets', 'nonCurrentAssets', 'liabilityRatio', 'equityRatio', 'debtEquityRatio'] as const

export type CashView = typeof cashViews[number]
export interface BreakdownSeries {
  key: string
  color: string
  values: (number | null)[]
}
export interface Breakdown {
  unit: 'money' | 'pct'
  chart: 'bar' | 'stack' | 'area' | 'line'
  series: BreakdownSeries[]
  totals?: BreakdownSeries
}

export function cashBreakdown(points: ResearchSeriesPoint[], view: CashView): Breakdown {
  const field = (point: ResearchSeriesPoint, key: string) => point.values[key] ?? null
  const columns = (keys: string[], paint = cashColors) => keys.map((key, index) => ({
    key, color: paint[index], values: points.map((point) => field(point, key)),
  }))

  if (view === 'cashIn' || view === 'cashOut') {
    const keys = cashCategories.map((activity) => activity + (view === 'cashIn' ? 'CashIn' : 'CashOut'))
    const total = (point: ResearchSeriesPoint) => {
      const values = keys.map((key) => field(point, key))
      return values.every((value) => value != null && value >= 0) ? values.reduce<number>((sum, value) => sum + (value ?? 0), 0) : null
    }
    return {
      unit: 'pct', chart: 'stack',
      series: keys.map((key, index) => ({ key, color: cashColors[index], values: points.map((point) => ratio(field(point, key), total(point))) })),
    }
  }
  if (view === 'freeCash') return {
    unit: 'money', chart: 'bar', series: [{
      key: 'freeCash', color: operating,
      values: points.map((point) => difference(field(point, 'operatingCashNet'), field(point, 'capitalExpenditure'))),
    }],
  }
  if (view === 'cashPurchaseSales') return {
    unit: 'pct', chart: 'line', series: [{
      key: 'cashPurchaseSales', color: operating,
      values: points.map((point) => ratio(field(point, 'cashPurchases'), field(point, 'cashSales'))),
    }],
  }
  if (view === 'capex') return { unit: 'money', chart: 'bar', series: columns(['capitalExpenditure']) }
  const types = cashCategories.map((activity) => activity + 'CashNet')
  const profile = view === 'cashProfile'
  return {
    unit: 'money',
    chart: profile ? 'stack' : 'bar',
    series: columns(types),
    totals: profile ? columns(['netCashChange'], ['#8090a4'])[0] : undefined,
  }
}

export function assetBreakdown(points: ResearchSeriesPoint[], view: string): Breakdown {
  const total = (point: ResearchSeriesPoint) => point.values.assets ?? null
  const asset = (point: ResearchSeriesPoint, key: string) => {
    if (key !== 'otherAssets') return point.values[key] ?? null
    const parts = assetParts.slice(0, -1).map((item) => point.values[item] ?? null)
    if (parts.every((value) => value == null)) return null
    const remaining = difference(total(point), parts.reduce<number>((sum, value) => sum + (value ?? 0), 0))
    return remaining != null && remaining >= -1 ? Math.max(0, remaining) : null
  }
  if (view === 'assetComposition') return {
    unit: 'money', chart: 'area',
    series: assetParts.map((key, index) => ({ key, color: colors[index], values: points.map((point) => asset(point, key)) })),
    totals: { key: 'assets', color: '#657ebe', values: points.map(total) },
  }
  const key = { liabilityRatio: 'debt', equityRatio: 'equity', debtEquityRatio: 'debt' }[view] ?? view
  return {
    unit: 'pct', chart: 'line',
    series: [{ key: view, color: colors.find((_, index) => assetParts[index] === key) ?? operating,
      values: points.map((point) => ratio(asset(point, key), view === 'debtEquityRatio' ? asset(point, 'equity') : total(point))) }],
  }
}
