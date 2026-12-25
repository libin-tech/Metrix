import { cashDividendTotal, implementedDividends } from './dividendCash.js'
import { financialQuarter, offsetFinancialPeriod } from './financialPeriods.js'
import type { FinancialReport, ResearchData, ResearchSeriesPoint } from './research.js'

export const modes = ['cumulative', 'quarter', 'ttm'] as const
export type Mode = (typeof modes)[number]
type Amount = number | null
export type Values = Record<string, Amount>
export const financialFields = {
  revenue: '营业收入',
  operatingCost: '营业成本',
  salesFee: '销售费用',
  managementFee: '管理费用',
  researchFee: '研发费用',
  interest: '利息支出',
  operatingProfit: '营业利润',
  totalProfit: '利润总额',
  incomeTax: '所得税费用',
  netProfit: '净利润',
  profit: '归母净利润',
  cashFlow: '经营现金流净额',
  assets: '资产总计',
  currentAssets: '流动资产合计',
  nonCurrentAssets: '非流动资产合计',
  debt: '负债合计',
  equity: '所有者权益合计',
  receivables: '应收账款',
  cashAssets: '货币资金',
  capitalExpenditure: '购建长期资产支付的现金',
} as const

const flowFields = new Set([
  'revenue',
  'operatingCost',
  'salesFee',
  'managementFee',
  'researchFee',
  'interest',
  'operatingProfit',
  'totalProfit',
  'incomeTax',
  'netProfit',
  'profit',
  'cashFlow',
  'capitalExpenditure',
  'adjustedProfit',
  'cashSales',
  'financeFee',
  'interestExpense',
  'netInterestIncome',
  'creditLoss',
])
export const balanceFields = new Set([
  'contractLiabilities',
  'assets',
  'currentAssets',
  'nonCurrentAssets',
  'debt',
  'equity',
  'receivables',
  'prepayments',
  'cashAssets',
  'inventory',
  'goodwill',
  'constructionAssets',
  'fixedAssets',
  'shortBorrowing',
  'longBorrowing',
  'currentNoncurrentDebt',
  'currentLiabilities',
  'payables',
  'bondsPayable',
  'leaseLiabilities',
  'shortBondsPayable',
])
export const statementFeeds = [
  'financials',
  'profitabilityHistory',
  'cashFlows',
  'assetStructure',
  'dividendHistory',
] as const
type Statements = Partial<Pick<ResearchData, (typeof statementFeeds)[number]>>
export interface Statement {
  date: string
  disclosed: string
  values: Values
  filing?: { url: string; page: number; disclosed: string; original: number }
  secondary: string[]
  conflicts: Record<string, number>
  notices: Record<string, string>
  payments?: Record<Mode, Amount>
}
export interface Diagnosis {
  periods: Statement[]
  industry: string
  sector: 'general' | 'financial' | 'unknown'
  missing: string[]
}

export function mergeStatements(data: Statements) {
  const rows = new Map<string, Statement>()
  function period(date: string) {
    const row: Statement = rows.get(date) ?? {
      date,
      disclosed: '',
      values: {},
      secondary: [],
      conflicts: {},
      notices: {},
    }
    rows.set(date, row)
    return row
  }
  for (const item of data.financials ?? []) addPrimary(period(item.periodEnd), item)
  function supplement(point: ResearchSeriesPoint) {
    const row = period(point.date)
    for (const [source, amount] of Object.entries(point.values)) {
      const key = source === 'operatingCashNet' ? 'cashFlow' : source
      if (amount == null || !(flowFields.has(key) || balanceFields.has(key))) continue
      const primary = row.values[key]
      if (primary != null && Math.abs(primary - amount) > 0.01) row.conflicts[key] = amount
      if (primary != null) continue
      row.values[key] = amount
      row.secondary.push(key)
      row.notices[key] = point.disclosed ?? ''
    }
  }
  for (const feed of [data.profitabilityHistory, data.cashFlows, data.assetStructure]) feed?.forEach(supplement)
  for (const row of rows.values()) {
    const events = implementedDividends(data.dividendHistory ?? [], row.date)
    const payments = (mode: Mode) => {
      const start = basis[mode](row.date).opening
      const paid = events.filter((e) => e.exDividendDate > start)
      return paid.length ? cashDividendTotal(paid) : null
    }
    row.payments = { cumulative: payments('cumulative'), quarter: payments('quarter'), ttm: payments('ttm') }
  }
  return [...rows.values()]
    .filter((row) => Object.keys(row.values).length)
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 24)
}

function addPrimary(row: Statement, report: FinancialReport) {
  row.disclosed = report.disclosed
  for (const [key, name] of Object.entries(financialFields)) {
    const value = report.values[name]
    if (value != null) row.values[key] = value
  }
}

export const difference = (a: Amount, b: Amount) => (a == null || b == null ? null : a - b)
const divide = (a: Amount, b: Amount, scale = 1) => (a == null || b == null || b <= 0 ? null : (a / b) * scale)
export const ratio = (a: Amount, b: Amount) => divide(a, b, 100)
export const growth = (a: Amount, b: Amount) => ratio(difference(a, b), b)
const sum = (...values: Amount[]) =>
  values.some((n) => n == null) ? null : values.reduce<number>((s, n) => s + n!, 0)
// Suppress leverage from a tiny earnings base, without discarding the actual reported amount.
export function comparableProfit(value: Amount, revenue: Amount) {
  return value != null && revenue != null && revenue > 0 && value / revenue < 0.001 ? null : value
}
const mean = (a: Amount, b: Amount) => divide(sum(a, b), 2)

const basis = {
  cumulative: (date: string) => ({
    opening: offsetFinancialPeriod(date, -financialQuarter(date)),
    subtract: '',
    add: '',
  }),
  quarter: (date: string) => ({
    opening: offsetFinancialPeriod(date, -1),
    subtract: financialQuarter(date) === 1 ? '' : offsetFinancialPeriod(date, -1),
    add: '',
  }),
  ttm: (date: string) => ({
    opening: offsetFinancialPeriod(date, -4),
    subtract: financialQuarter(date) === 4 ? '' : offsetFinancialPeriod(date, -4),
    add: financialQuarter(date) === 4 ? '' : offsetFinancialPeriod(date, -financialQuarter(date)),
  }),
}

export const dimensions = {
  growth: [
    'revenue',
    'profit',
    'adjustedProfit',
    'operatingProfit',
    'netProfit',
    'revenueGrowth',
    'profitGrowth',
    'netProfitGrowth',
    'cashFlowGrowth',
    'cashSalesGrowth',
    'receivableShare',
    'adjustedGrowth',
    'revenueCagr3',
    'profitCagr3',
    'revenueCagr5',
    'profitCagr5',
  ],
  margins: ['grossMargin', 'operatingMargin', 'netMargin', 'salesRate', 'manageRate', 'rdRate', 'financeRate'],
  quality: [
    'cashFlow',
    'cashRatio',
    'salesCashRatio',
    'coreRatio',
    'capitalExpenditure',
    'freeCash',
    'freeRate',
    'accrualRate',
    'capexRate',
  ],
  efficiency: [
    'receivables',
    'receivablesGrowth',
    'inventory',
    'inventoryGrowth',
    'receivableDays',
    'inventoryDays',
    'payableDays',
    'cashCycle',
    'turnover',
  ],
  solvency: [
    'assets',
    'debt',
    'debtRatio',
    'currentRatio',
    'quickRatio',
    'cashAssets',
    'shortDebt',
    'coverage',
    'interestDebt',
    'interestDebtRatio',
    'netDebt',
    'goodwillRate',
    'constructionAssets',
    'fixedAssets',
    'interestCover',
  ],
  returns: ['netMargin', 'turnover', 'multiplier', 'roe', 'roa', 'roic', 'equity', 'paid', 'dividendCover'],
} as const
export const units: Record<string, string> = Object.fromEntries(
  Object.entries({
    pp: ['marginEffect', 'turnoverEffect', 'leverageEffect', 'roeChange'],
    percent: [
      'revenueGrowth',
      'profitGrowth',
      'netProfitGrowth',
      'cashFlowGrowth',
      'cashSalesGrowth',
      'receivableShare',
      'adjustedGrowth',
      'receivablesGrowth',
      'inventoryGrowth',
      'revenueCagr3',
      'profitCagr3',
      'revenueCagr5',
      'profitCagr5',
      'grossMargin',
      'operatingMargin',
      'netMargin',
      'salesRate',
      'manageRate',
      'rdRate',
      'financeRate',
      'salesCashRatio',
      'coreRatio',
      'freeRate',
      'accrualRate',
      'capexRate',
      'debtRatio',
      'interestDebtRatio',
      'goodwillRate',
      'roe',
      'roa',
      'roic',
    ],
    times: [
      'cashRatio',
      'turnover',
      'currentRatio',
      'quickRatio',
      'coverage',
      'interestCover',
      'multiplier',
      'dividendCover',
    ],
    days: ['receivableDays', 'inventoryDays', 'payableDays', 'cashCycle'],
  }).flatMap(([unit, keys]) => keys.map((key) => [key, unit])),
)

export function financialSeries(periods: Statement[], mode: Mode) {
  const byDate = new Map(periods.map((row) => [row.date, row]))
  function amounts(date: string) {
    const { add, subtract } = basis[mode](date)
    const get = (day: string, key: string) => byDate.get(day)?.values[key] ?? null
    const values: Values = {}
    for (const key of balanceFields) values[key] = get(date, key)
    for (const key of flowFields) {
      const current = get(date, key)
      values[key] = subtract ? sum(difference(current, get(subtract, key)), add ? get(add, key) : 0) : current
    }
    return values
  }
  const series = periods.map((row) => {
    const { date } = row
    const { opening, add, subtract } = basis[mode](date)
    const v = amounts(date)
    const prior = amounts(offsetFinancialPeriod(date, -4))
    const first = byDate.get(opening)
    const average = (key: string) => mean(v[key], first?.values[key] ?? null)
    const days = (Date.parse(date) - Date.parse(opening)) / 86400000
    const assets = average('assets')
    const equity = average('equity')
    const freeCash = difference(v.cashFlow, v.capitalExpenditure)
    const receivableDays = divide(average('receivables'), v.revenue, days)
    const inventoryDays = divide(average('inventory'), v.operatingCost, days)
    const payableDays = divide(average('payables'), v.operatingCost, days)
    const paid = row.payments?.[mode] ?? null
    const borrowings = (x: Values) =>
      sum(
        x.shortBorrowing,
        x.longBorrowing,
        x.bondsPayable,
        x.shortBondsPayable,
        x.leaseLiabilities,
        x.currentNoncurrentDebt,
      )
    const interestDebt = borrowings(v)
    const invested = (x: Values) => sum(x.equity, borrowings(x))
    const tax = divide(v.incomeTax, v.totalProfit)
    const ebit = sum(v.totalProfit, v.interestExpense)
    const nopat = ebit != null && tax != null && tax >= 0 && tax <= 1 ? ebit * (1 - tax) : null
    const roic = ratio(nopat, mean(invested(v), invested(first?.values ?? {})))
    const shortDebt = sum(v.shortBorrowing, v.currentNoncurrentDebt)
    const cagr = (key: string, years: number) => {
      const startValues = amounts(offsetFinancialPeriod(date, -4 * years))
      const start =
        key === 'profit' ? comparableProfit(startValues.profit, startValues.revenue) : startValues[key]
      const multiple = divide(v[key], start)
      return multiple != null && multiple > 0 ? (multiple ** (1 / years) - 1) * 100 : null
    }
    const delta = (field: string) => difference(v[field], prior[field])
    const grossProfitChange = difference(delta('revenue'), delta('operatingCost'))
    const profitChange = delta('profit')
    const values: Values = {
      ...v,
      profitChange,
      grossProfitChange,
      otherProfitChange: difference(profitChange, grossProfitChange),
      cashFlowChange: delta('cashFlow'),
      capexChange: delta('capitalExpenditure'),
      freeCashChange: difference(delta('cashFlow'), delta('capitalExpenditure')),
      cashSalesGrowth: growth(v.cashSales, prior.cashSales),
      cashFlowGrowth: growth(v.cashFlow, prior.cashFlow),
      receivableShare: ratio(v.receivables, v.revenue),
      netProfitGrowth: growth(v.netProfit, comparableProfit(prior.netProfit, prior.revenue)),
      revenueGrowth: growth(v.revenue, prior.revenue),
      profitGrowth: growth(v.profit, comparableProfit(prior.profit, prior.revenue)),
      adjustedGrowth: growth(v.adjustedProfit, comparableProfit(prior.adjustedProfit, prior.revenue)),
      receivablesGrowth: growth(v.receivables, prior.receivables),
      inventoryGrowth: growth(v.inventory, prior.inventory),
      revenueCagr3: cagr('revenue', 3),
      revenueCagr5: cagr('revenue', 5),
      profitCagr3: cagr('profit', 3),
      profitCagr5: cagr('profit', 5),
      grossMargin: ratio(difference(v.revenue, v.operatingCost), v.revenue),
      netMargin: ratio(v.netProfit, v.revenue),
      operatingMargin: ratio(v.operatingProfit, v.revenue),
      salesRate: ratio(v.salesFee, v.revenue),
      manageRate: ratio(v.managementFee, v.revenue),
      rdRate: ratio(v.researchFee, v.revenue),
      financeRate: ratio(v.financeFee, v.revenue),
      cashRatio: divide(v.cashFlow, comparableProfit(v.netProfit, v.revenue)),
      salesCashRatio: ratio(v.cashSales, v.revenue),
      coreRatio: ratio(v.adjustedProfit, comparableProfit(v.profit, v.revenue)),
      freeCash,
      freeRate: ratio(freeCash, v.revenue),
      accrualRate: ratio(difference(v.netProfit, v.cashFlow), assets),
      capexRate: ratio(v.capitalExpenditure, v.revenue),
      receivableDays,
      inventoryDays,
      payableDays,
      cashCycle: difference(sum(receivableDays, inventoryDays), payableDays),
      turnover: divide(v.revenue, assets),
      debtRatio: ratio(v.debt, v.assets),
      currentRatio: divide(v.currentAssets, v.currentLiabilities),
      quickRatio: divide(difference(v.currentAssets, v.inventory), v.currentLiabilities),
      interestDebt,
      netDebt: difference(interestDebt, v.cashAssets),
      interestDebtRatio: ratio(interestDebt, v.assets),
      shortDebt,
      coverage: divide(v.cashAssets, shortDebt),
      goodwillRate: ratio(v.goodwill, v.equity),
      interestCover: divide(sum(v.totalProfit, v.interestExpense), v.interestExpense),
      paid,
      dividendCover: divide(freeCash, paid),
      roic,
      multiplier: divide(assets, equity),
      roe: ratio(v.netProfit, equity),
      roa: ratio(v.netProfit, assets),
    }
    return { date, values, opening, add, subtract, days }
  })
  const valuesByDate = new Map(series.map((p) => [p.date, p.values]))
  for (const { date, values } of series)
    Object.assign(values, dupontEffects(values, valuesByDate.get(offsetFinancialPeriod(date, -4))))
  return series
}

// Chain substitution in margin, turnover, leverage order. Contributions are percentage points.
export function dupontEffects(v: Values, p?: Values) {
  const unavailable = { marginEffect: null, turnoverEffect: null, leverageEffect: null, roeChange: null }
  if (
    !p ||
    v.roe == null ||
    p.roe == null ||
    v.netMargin == null ||
    p.netMargin == null ||
    v.turnover == null ||
    p.turnover == null ||
    v.multiplier == null ||
    p.multiplier == null
  )
    return unavailable
  return {
    marginEffect: (v.netMargin - p.netMargin) * p.turnover * p.multiplier,
    turnoverEffect: v.netMargin * (v.turnover - p.turnover) * p.multiplier,
    leverageEffect: v.netMargin * v.turnover * (v.multiplier - p.multiplier),
    roeChange: v.roe - p.roe,
  }
}
export type FinancialPoint = ReturnType<typeof financialSeries>[number]

type Check = {
  id: string
  level: 'watch' | 'priority' | 'verify'
  fields: string[]
  years?: number
  test: (...values: number[]) => boolean
}
const rules: Check[] = [
  { id: 'divergence', level: 'priority', fields: ['cashRatio'], years: 2, test: (a, b) => a < 0.8 && b < 0.8 },
  {
    id: 'inventoryRisk',
    level: 'priority',
    fields: ['inventory', 'inventoryDays'],
    years: 3,
    test: (a, b, c, d, e) => a > c && c > e && b - d > 10,
  },
  { id: 'liquidity', level: 'priority', fields: ['coverage'], test: (a) => a < 1 },
  {
    id: 'collection',
    level: 'watch',
    fields: ['receivablesGrowth', 'revenueGrowth', 'receivableShare'],
    test: (a, b, share) => a - b > 20 + 1e-9 && share >= 1,
  },
  { id: 'compression', level: 'watch', fields: ['grossMargin'], years: 2, test: (a, b) => b - a > 3 + 1e-9 },
  { id: 'oneOff', level: 'watch', fields: ['coreRatio'], test: (a) => a < 70 },
  { id: 'impairment', level: 'watch', fields: ['goodwillRate'], test: (a) => a > 30 },
  {
    id: 'investment',
    level: 'verify',
    fields: ['freeCash'],
    years: 3,
    test: (a, b, c) => a < 0 && b < 0 && c < 0,
  },
  {
    id: 'leverage',
    level: 'verify',
    fields: ['roeChange', 'marginEffect', 'turnoverEffect', 'leverageEffect'],
    test: (change, margin, turnover, leverage) =>
      change > 0 && margin < 0 && leverage > 0 && leverage >= turnover,
  },
  { id: 'lag', level: 'watch', fields: ['revenueGrowth', 'profitGrowth'], test: (a, b) => a > 0 && b <= 0 },
]
export function diagnose(series: FinancialPoint[], date: string, mode: Mode, sector: Diagnosis['sector']) {
  const points = new Map(series.map((p) => [p.date, p.values]))
  const checks = rules.flatMap(({ id, level, fields, years = 1, test }) => {
    if (sector !== 'general' && !['oneOff', 'lag'].includes(id)) return []
    if (
      ['divergence', 'investment'].includes(id) &&
      (mode === 'quarter' || (mode === 'cumulative' && financialQuarter(date) !== 4))
    )
      return []
    const evidence = Array.from({ length: years }, (_, i) => offsetFinancialPeriod(date, -4 * i)).flatMap(
      (period) => fields.map((field) => ({ period, field, value: points.get(period)?.[field] })),
    )
    if (evidence.some((item) => item.value == null)) return []
    return [{ id, level, evidence, triggered: test(...evidence.map((item) => item.value!)) }]
  })
  return { checked: checks.length, flags: checks.filter((item) => item.triggered) }
}
