import { financialSeries, ratio, type Diagnosis, type Values } from './financialDiagnosis.js'
import { offsetFinancialPeriod } from './financialPeriods.js'
import type { ValuationPoint } from './research.js'

export const specialties = {
  bank: [
    'netInterestMargin',
    'badLoans',
    'provisionCoverage',
    'capitalAdequacy',
    'coreCapital',
    'netInterestIncome',
    'creditLoss',
    'grossLoans',
    'badLoanBalance',
    'deposits',
    'loanProvision',
  ],
  insurance: ['newBusinessValue', 'newBusinessMargin', 'investmentReturn', 'earnedPremium'],
  broker: ['netCapital', 'riskCoverage', 'capitalLeverage', 'liquidityCoverage'],
  manufacturing: ['grossMargin', 'inventoryDays', 'capexRate', 'roic', 'cashCycle', 'freeCash'],
  consumer: [
    'grossMargin',
    'salesRate',
    'inventoryDays',
    'salesCashRatio',
    'cashSalesGrowth',
    'contractLiabilities',
    'receivableShare',
  ],
  pharmaceutical: ['rdRate', 'researchFee', 'grossMargin', 'salesRate'],
  chips: ['inventoryDays', 'rdRate', 'capexRate', 'grossMargin'],
  property: ['contractLiabilities', 'inventory', 'salesCashRatio', 'shortDebt'],
  resources: ['grossMargin', 'inventoryDays', 'freeCash', 'capexRate'],
  utility: ['cashFlow', 'interestCover', 'capexRate', 'dividendCover'],
  general: ['revenueGrowth', 'profitGrowth', 'netMargin', 'roe'],
  otherFinance: ['revenueGrowth', 'profitGrowth', 'netMargin', 'roe'],
} as const
export type Specialty = keyof typeof specialties
const patterns: [Specialty, RegExp][] = [
  ['bank', /(?<!非)银行/],
  ['insurance', /保险/],
  ['broker', /券商|证券/],
  ['otherFinance', /非银行金融|多元金融|非银金融|信托|期货|金融服务|金融业|^金融$|金融控股/],
  ['chips', /半导体|芯片|集成电路/],
  ['property', /房地产|地产开发/],
  ['pharmaceutical', /制药|医药|生物制品|医疗器械|创新药|中药/],
  ['consumer', /食品|饮料|白酒|酿酒|零售|家电|家用电器|消费品|服装|乳品|消费服务/],
  ['utility', /公用事业|电力供应|水务|燃气|火力发电|电力行业|水力发电|电力、热力|^电力$/],
  ['resources', /钢铁|煤炭|采矿|有色金属|石油|油气|贵金属|能源金属|基础化工/],
  ['manufacturing', /制造|设备|机械|汽车|工业|电子元件/],
]
export function classifyIndustry(names: string[], institution = ''): { type: Specialty; conflict: boolean } {
  const paths = [...names, institution].filter(Boolean).map((name) =>
    name
      .split(/[-—/＞>]/)
      .map((x) => x.trim().replace(/[ⅠⅡⅢ]+$/, ''))
      .reverse(),
  )
  const matches = (labels: string[]) =>
    patterns.filter(([, pattern]) => labels.some((name) => pattern.test(name))).map(([key]) => key)
  const leaves = matches(paths.map((p) => p[0]))
  const all = matches(paths.flat())
  const specific = leaves.filter((k) => ['bank', 'insurance', 'broker'].includes(k))
  const conflict =
    specific.length > 1 ||
    (specific.includes('bank') && paths.flat().some((name) => /非银(?:行)?金融/.test(name)))
  if (conflict) return { type: 'otherFinance', conflict }
  return { type: specific[0] ?? all[0] ?? 'general', conflict }
}
export function industryType(names: string[]) {
  return classifyIndustry(names).type
}
export const specialtyPercent = [
  'netInterestMargin',
  'loanProvision',
  'badLoans',
  'provisionCoverage',
  'capitalAdequacy',
  'coreCapital',
  'newBusinessMargin',
  'investmentReturn',
  'riskCoverage',
  'capitalLeverage',
  'liquidityCoverage',
]
export const financialTypes: Specialty[] = ['bank', 'insurance', 'broker', 'otherFinance']
export interface IndicatorPeriod {
  date: string
  disclosed: string
  type: string
  values: Values
}
export interface IndustryAnalysis {
  type: Specialty
  conflict?: boolean
  date: string
  priorDate: string
  current: Values
  prior: Values
  disclosed: string
}
export function industryAnalysis(
  diagnosis: Diagnosis,
  type: Specialty,
  indicators: IndicatorPeriod[],
  date = diagnosis.periods[0].date,
): IndustryAnalysis {
  const series = financialSeries(diagnosis.periods, 'cumulative')
  const get = (period: string) => {
    const point = series.find((row) => row.date === period)
    const extra = indicators.find((row) => row.date === period)
    return Object.fromEntries(
      specialties[type].map((key) => [key, extra?.values[key] ?? point?.values[key] ?? null]),
    )
  }
  const priorDate = offsetFinancialPeriod(date, -4)
  return {
    type,
    date,
    priorDate,
    current: get(date),
    prior: get(priorDate),
    disclosed: indicators.find((row) => row.date === date)?.disclosed ?? '',
  }
}

export const methods = ['pe', 'pb', 'ps'] as const
export type Method = (typeof methods)[number]
export const cases = ['bear', 'base', 'bull'] as const
export type Scenario = { growth: number; margin: number; multiple: number }
export type Assumptions = { method: Method; rows: Scenario[] }
export interface ValuationBase {
  date: string
  marketDate: string
  marketCap: number | null
  book: number | null
  sales: number | null
  margin: number | null
  growth: number | null
  benchmarks: Record<Method, number | null>
  method: Method
}
function median(values: (number | null)[]) {
  const sample = values.flatMap((v) => (v != null && v > 0 ? [v] : [])).sort((a, b) => a - b)
  if (!sample.length) return null
  return (sample[Math.floor(sample.length / 2)] + sample[Math.floor((sample.length - 1) / 2)]) / 2
}
export function valuationBase(
  diagnosis: Diagnosis,
  history: ValuationPoint[],
  indicators: IndicatorPeriod[],
): ValuationBase {
  const series = financialSeries(diagnosis.periods, 'ttm')
  const { date, values: v } = series[0]
  const market = history.toSorted((a, b) => b.date.localeCompare(a.date))[0]
  const indicator = indicators.find((row) => row.date === date)
  const book = indicator?.values.book ?? null
  const sales = v.revenue
  const margin = ratio(v.profit, sales)
  const marketCap = market?.marketCap && market.marketCap > 0 ? market.marketCap : null
  const benchmarks = {
    pe: median(history.map((row) => row.peTtm)),
    pb: median(history.map((row) => row.pb)),
    ps: marketCap != null && sales != null && sales > 0 ? marketCap / sales : null,
  }
  const method = diagnosis.sector === 'financial' ? 'pb' : margin != null && margin > 0 ? 'pe' : 'ps'
  return {
    date,
    marketDate: market?.date ?? '',
    marketCap,
    book,
    sales,
    margin,
    growth: v.revenueGrowth,
    benchmarks,
    method,
  }
}
export function defaultAssumptions(input: ValuationBase, method = input.method): Assumptions {
  const round = (n: number) => Number(n.toFixed(4))
  const margin = method === 'pe' ? Math.max(-98, Math.min(98, input.margin ?? 0)) : 0
  return {
    method,
    rows: [-1, 0, 1].map((i) => ({
      growth: i * 5,
      margin: method === 'pe' ? round(margin + i * 2) : 0,
      multiple: round(Math.min(10000, Math.max(0.0001, (input.benchmarks[method] ?? 1) * (1 + i * 0.1)))),
    })),
  }
}
export function scenarioValue(input: ValuationBase, method: Method, s: Scenario) {
  const baseline = method === 'pb' ? input.book : input.sales
  if (
    baseline == null ||
    baseline <= 0 ||
    ![s.growth, s.margin, s.multiple].every(Number.isFinite) ||
    s.multiple <= 0 ||
    s.growth <= -100
  )
    return null
  const projected = baseline * (1 + s.growth / 100)
  const profit = method === 'pe' ? (projected * s.margin) / 100 : null
  const basis = profit ?? projected
  const equity = basis > 0 ? basis * s.multiple : null
  const impliedGrowth =
    input.marketCap != null && equity != null
      ? (input.marketCap / (baseline * s.multiple * (method === 'pe' ? s.margin / 100 : 1)) - 1) * 100
      : null
  return {
    projected,
    profit,
    equity,
    impliedGrowth,
    perTurn: equity != null ? basis : null,
    perPoint: profit != null && equity != null ? (projected * s.multiple) / 100 : null,
  }
}
