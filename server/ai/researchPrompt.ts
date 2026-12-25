import { displayedPriority, type Chapter, type Citation, type Perspective } from '../../shared/researchBrief.js'
import type { Review } from '../../shared/briefReview.js'
import { financialTypes, specialties, type Specialty } from '../../shared/researchModels.js'
import { modes, units } from '../../shared/financialDiagnosis.js'
import { modelEvidence, metricGuide, type FactBook } from './researchFacts.js'

const common = [
  'revenue',
  'revenueGrowth',
  'profit',
  'profitGrowth',
  'netProfit',
  'netProfitGrowth',
  'adjustedProfit',
  'adjustedGrowth',
  'roe',
  'netMargin',
]
const cash = [
  'cashFlow',
  'cashFlowGrowth',
  'cashSalesGrowth',
  'cashRatio',
  'freeCash',
  'grossMargin',
  'capitalExpenditure',
]
const drivers = [
  'profitChange',
  'grossProfitChange',
  'otherProfitChange',
  'cashFlowChange',
  'freeCashChange',
  'capexChange',
  'marginEffect',
  'turnoverEffect',
  'leverageEffect',
  'roeChange',
]
const chapters: Partial<Record<Chapter, string[]>> = {
  financial: [
    ...drivers,
    'coreRatio',
    'turnover',
    'multiplier',
    'salesRate',
    'manageRate',
    'rdRate',
    'financeRate',
    'inventoryDays',
    'receivableDays',
    'payableDays',
    'salesCashRatio',
    'cashSales',
    'cashCycle',
    'shortBorrowing',
  ],
  risks: [
    'prepayments',
    'cashAssets',
    'receivables',
    'receivablesGrowth',
    'receivableShare',
    'inventory',
    'inventoryGrowth',
    'coverage',
    'interestCover',
    'debtRatio',
    'shortDebt',
    'contractLiabilities',
    'goodwillRate',
  ],
  valuation: ['dividendCover', 'roic', 'freeRate', 'paid'],
  business: ['revenueCagr3', 'profitCagr3'],
}
const lenses: Partial<Record<Perspective, string[]>> = {
  growth: ['researchFee', 'constructionAssets', 'capexRate', 'revenueCagr5', 'profitCagr5'],
  value: ['netDebt', 'cashAssets', 'interestDebt', 'dividendCover', 'paid'],
  risk: ['cashAssets', 'netDebt', 'interestDebt', 'accrualRate', 'currentRatio', 'quickRatio', 'creditLoss'],
}
const nonFinancial = new Set([
  ...cash,
  'cashAssets',
  'prepayments',
  'coverage',
  'dividendCover',
  'inventory',
  'inventoryGrowth',
  'inventoryDays',
  'cashCycle',
  'salesCashRatio',
  'receivableDays',
  'payableDays',
  'receivablesGrowth',
  'contractLiabilities',
  'goodwillRate',
  'shortDebt',
  'shortBorrowing',
  'grossProfitChange',
  'otherProfitChange',
  'freeRate',
  'roic',
  'pcf',
  'interestCover',
  'cashSales',
  'receivables',
  'receivableShare',
])
export function briefInputs(
  items: Citation[],
  type: Specialty,
  view: Perspective,
  requested: readonly Chapter[],
) {
  const latest = items.find((e) => e.source === 'cumulative')?.date
  const financial = financialTypes.includes(type)
  const selected = [...common, ...cash, ...specialties[type], ...(lenses[view] ?? [])]
  const detailed = [...selected, ...requested.flatMap((k) => chapters[k] ?? [])]
  const fields = new Set<string>()
  const evidence = modelEvidence(items, type).flatMap((item) => {
    if (item.source === 'institutionReports' || item.source === 'announcements') return []
    if (!item.values || !modes.some((m) => m === item.source)) return [item]
    const primary = item.source === 'cumulative' && item.date === latest
    const comparable =
      item.source === 'cumulative'
        ? [
            'shortBorrowing',
            'prepayments',
            'cashAssets',
            'shortDebt',
            'inventory',
            'receivables',
            'contractLiabilities',
            'coverage',
            'cashSales',
            'salesCashRatio',
          ]
        : []
    const allowed = new Set(primary ? detailed : [...selected, ...comparable])
    const values = Object.fromEntries(
      Object.entries(item.values).filter(([key]) => allowed.has(key) && !(financial && nonFinancial.has(key))),
    )
    return [{ ...item, values }]
  })
  for (const item of evidence) for (const key of Object.keys(item.values ?? {})) fields.add(key)
  const trim = (data: Record<string, string>) =>
    Object.fromEntries(Object.entries(data).filter(([key]) => fields.has(key)))
  return { evidence, metricGuide: trim(metricGuide), units: trim(units) }
}
export function reviewInput(review?: Review) {
  if (!review) return
  const { period, summary, risks, tracking, previous, current, sameInputs } = review
  const changed = (key: string) => previous.values[key] !== current.values[key]
  const facts = (v: typeof previous) => ({
    ...v,
    values: Object.fromEntries(Object.entries(v.values).filter(([k]) => changed(k))),
  })
  return {
    period,
    tests: review.tests,
    quarter: review.quarter,
    conclusion: displayedPriority(review),
    summary: summary.split('\n')[0],
    risks: risks.split('\n')[0],
    tracking: tracking.split('\n')[0],
    sameInputs,
    previous: facts(previous),
    current: facts(current),
  }
}
export function answerInputs(items: Citation[], type: Specialty, book: FactBook) {
  const evidence = modelEvidence(items, type)
  return { evidence, metricGuide, factBook: Object.keys(book) }
}
