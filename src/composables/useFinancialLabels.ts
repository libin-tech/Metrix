import { useI18n } from 'vue-i18n'
import { specialtyPercent } from '../../shared/researchModels'
import { units } from '../../shared/financialDiagnosis'

const formulas: Record<string, string> = {
  receivableShare: 'receivables ÷ revenue',
  grossMargin: '(revenue − operatingCost) ÷ revenue',
  operatingMargin: 'operatingProfit ÷ revenue',
  netMargin: 'netProfit ÷ revenue',
  salesRate: 'salesFee ÷ revenue',
  manageRate: 'managementFee ÷ revenue',
  rdRate: 'researchFee ÷ revenue',
  financeRate: 'financeFee ÷ revenue',
  cashRatio: 'cashFlow ÷ netProfit',
  salesCashRatio: 'cashSales ÷ revenue',
  coreRatio: 'adjustedProfit ÷ profit',
  freeCash: 'cashFlow − capitalExpenditure',
  freeRate: 'freeCash ÷ revenue',
  accrualRate: '(netProfit − cashFlow) ÷ avg(assets)',
  capexRate: 'capitalExpenditure ÷ revenue',
  receivableDays: 'avg(receivables) × daysInPeriod ÷ revenue',
  inventoryDays: 'avg(inventory) × daysInPeriod ÷ operatingCost',
  payableDays: 'avg(payables) × daysInPeriod ÷ operatingCost',
  cashCycle: 'receivableDays + inventoryDays − payableDays',
  turnover: 'revenue ÷ avg(assets)',
  debtRatio: 'debt ÷ assets',
  currentRatio: 'currentAssets ÷ currentLiabilities',
  quickRatio: '(currentAssets − inventory) ÷ currentLiabilities',
  shortDebt: 'shortBorrowing + currentNoncurrentDebt',
  coverage: 'cashAssets ÷ shortDebt',
  goodwillRate: 'goodwill ÷ equity',
  interestCover: '(totalProfit + interestExpense) ÷ interestExpense',
  interestDebt:
    'shortBorrowing + longBorrowing + bondsPayable + shortBondsPayable + leaseLiabilities + currentNoncurrentDebt',
  netDebt: 'interestDebt − cashAssets',
  interestDebtRatio: 'interestDebt ÷ assets',
  multiplier: 'avg(assets) ÷ avg(equity)',
  roe: 'netProfit ÷ avg(equity)',
  roa: 'netProfit ÷ avg(assets)',
  roic: 'roicMethod',
  paid: 'paymentMethod',
  dividendCover: 'freeCash ÷ paid',
}
const categories: Record<string, string> = {
  peTtm: 'times',
  pb: 'times',
  pcf: 'times',
  percentile: 'percent',
  revenueShare: 'percent',
  rank: 'number',
  count: 'number',
  ...units,
  ...Object.fromEntries(specialtyPercent.map((key) => [key, 'percent'])),
  scenarioMultiple: 'times',
  scenarioGrowth: 'percent',
  scenarioMargin: 'percent',
  impliedGrowth: 'percent',
}
export function useFinancialLabels() {
  const { t, te, locale } = useI18n()
  function label(key: string): string {
    if (key.endsWith('Median')) return label(key.slice(0, -6)) + ' · ' + t('brief.median')
    return t((te('brief.' + key) ? 'brief.' : 'deepResearch.') + key)
  }
  const unit = (key: string) => categories[key.replace(/Median$/, '')] ?? 'money'
  const numeric = (n: number, precision = 2) =>
    n.toLocaleString(locale.value, { maximumFractionDigits: precision })
  const format = (key: string, n: number | null | undefined) => {
    if (n == null || !Number.isFinite(n)) return '—'
    if (unit(key) === 'money')
      return Math.abs(n) < 1e6 && n !== 0
        ? numeric(n) + label('cny')
        : numeric(n / 1e8) + t('deepResearch.hundredMillion')
    const suffix: Record<string, string> = {
      pp: ' ' + label('pp'),
      days: label('days'),
      percent: '%',
      times: '×',
      number: '',
    }
    return numeric(n) + suffix[unit(key)]
  }
  function formula(key: string) {
    if (key.endsWith('Growth')) return label('yoyFormula')
    if (key.includes('Cagr')) return label('annualized')
    return formulas[key]?.replace(/[a-zA-Z]+/g, label) ?? label('direct')
  }
  return { label, format, numeric, formula, unit, t, locale }
}
