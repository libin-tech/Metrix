import { date, type Row } from '../core.js'
import type { ResearchSeriesPoint } from '../../shared/research.js'
import { report } from './sources.js'

const cashFields = {
  operatingCashIn: 'TOTAL_OPERATE_INFLOW',
  investingCashIn: 'TOTAL_INVEST_INFLOW',
  financingCashIn: 'TOTAL_FINANCE_INFLOW',
  operatingCashOut: 'TOTAL_OPERATE_OUTFLOW',
  investingCashOut: 'TOTAL_INVEST_OUTFLOW',
  financingCashOut: 'TOTAL_FINANCE_OUTFLOW',
  operatingCashNet: 'NETCASH_OPERATE',
  investingCashNet: 'NETCASH_INVEST',
  financingCashNet: 'NETCASH_FINANCE',
  netCashChange: 'CCE_ADD',
  cashSales: 'SALES_SERVICES',
  cashPurchases: 'BUY_SERVICES',
  capitalExpenditure: 'CONSTRUCT_LONG_ASSET',
}

const borrowingFields = {
  shortBorrowing: 'SHORT_LOAN',
  longBorrowing: 'LONG_LOAN',
  bondsPayable: 'BOND_PAYABLE',
  shortBondsPayable: 'SHORT_BOND_PAYABLE',
  leaseLiabilities: 'LEASE_LIAB',
  currentNoncurrentDebt: 'NONCURRENT_LIAB_1YEAR',
}

const assetFields = {
  ...borrowingFields,
  cashAssets: ['MONETARYFUNDS', 'CASH_DEPOSIT_PBC'],
  tradingAssets: ['TRADE_FINASSET', 'TRADE_FINASSET_NOTFVTPL'],
  receivables: ['ACCOUNTS_RECE', 'RECEIVABLES'],
  otherReceivables: 'TOTAL_OTHER_RECE',
  inventory: 'INVENTORY',
  contractLiabilities: 'CONTRACT_LIAB',
  fixedAssets: 'FIXED_ASSET',
  constructionAssets: 'CIP',
  equityInvestments: 'LONG_EQUITY_INVEST',
  intangibleAssets: 'INTANGIBLE_ASSET',
  goodwill: 'GOODWILL',
  prepayments: 'PREPAYMENT',
  assets: 'TOTAL_ASSETS',
  currentAssets: 'TOTAL_CURRENT_ASSETS',
  nonCurrentAssets: 'TOTAL_NONCURRENT_ASSETS',
  currentLiabilities: 'TOTAL_CURRENT_LIAB',
  payables: 'ACCOUNTS_PAYABLE',
  debt: 'TOTAL_LIABILITIES',
  equity: 'TOTAL_EQUITY',
}

const incomeFields = {
  revenue: 'OPERATE_INCOME',
  operatingCost: 'OPERATE_COST',
  taxesAndSurcharges: 'OPERATE_TAX_ADD',
  salesFee: 'SALE_EXPENSE',
  managementFee: 'MANAGE_EXPENSE',
  interestExpense: 'FE_INTEREST_EXPENSE',
  researchFee: 'RESEARCH_EXPENSE',
  netProfit: 'NETPROFIT',
  profit: 'PARENT_NETPROFIT',
  financeFee: 'FINANCE_EXPENSE',
  totalProfit: 'TOTAL_PROFIT',
  incomeTax: 'INCOME_TAX',
  operatingProfit: 'OPERATE_PROFIT',
  adjustedProfit: 'DEDUCT_PARENT_NETPROFIT',
  netInterestIncome: 'INTEREST_NI',
  creditLoss: 'CREDIT_IMPAIRMENT_LOSS',
}

const expenseFields = {
  revenue: incomeFields.revenue,
  operatingCost: incomeFields.operatingCost,
  salesFee: incomeFields.salesFee,
  managementFee: incomeFields.managementFee,
  researchFee: incomeFields.researchFee,
  financeFee: incomeFields.financeFee,
  interestExpense: incomeFields.interestExpense,
}

async function statementRows(name: string, code: string) {
  const query = { filter: `(SECUCODE="${code}")`, sortColumns: 'REPORT_DATE,NOTICE_DATE', sortTypes: '-1,-1', pageSize: 44 }
  const general = await report('RPT_F10_FINANCE_G' + name, query)
  if (general.length) return general
  const specialized = await Promise.all(['B', 'I', 'S'].map((kind) => report('RPT_F10_FINANCE_' + kind + name, query)))
  return specialized.find((rows) => rows.length) ?? []
}

function fieldValue(row: Row, columns: string | string[]) {
  const column = [columns].flat().find((key) => Number.isFinite(row[key]))
  return column ? row[column] as number : null
}

async function statement(name: string, fields: Record<string, string | string[]>, code: string): Promise<ResearchSeriesPoint[]> {
  const rows = await statementRows(name, code)
  const today = date()
  const seen = new Set<string>()
  const results: ResearchSeriesPoint[] = []
  for (const row of rows) {
    const period = String(row.REPORT_DATE ?? '').slice(0, 10)
    const disclosed = String(row.NOTICE_DATE ?? '').slice(0, 10)
    if (row.SECUCODE !== code || row.CURRENCY !== 'CNY' || seen.has(period) ||
        !/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(period) ||
        !/^\d{4}-\d{2}-\d{2}$/.test(disclosed) || disclosed < period || disclosed > today) continue

    const values = Object.fromEntries(Object.entries(fields).map(([key, column]) => [
      key, fieldValue(row, column),
    ]))
    // Some bank rows in GINCOME carry the two legs but omit the net line.
    if (fields === incomeFields && values.netInterestIncome == null && Number.isFinite(row.INTEREST_INCOME) && Number.isFinite(row.INTEREST_EXPENSE))
      values.netInterestIncome = row.INTEREST_INCOME - row.INTEREST_EXPENSE
    if (Object.values(values).every((value) => value == null)) continue
    seen.add(period)
    results.push({ date: period, disclosed, values })
  }
  return results.sort((a, b) => a.date.localeCompare(b.date))
}

export const cashFlowHistory = (code: string) => statement('CASHFLOW', cashFields, code)
export const assetHistory = (code: string) => statement('BALANCE', assetFields, code)
export const profitabilityHistory = (code: string) => statement('INCOME', incomeFields, code)

export async function expenseHistory(code: string): Promise<ResearchSeriesPoint[]> {
  const [income, balance] = await Promise.all([statement('INCOME', expenseFields, code), statement('BALANCE', borrowingFields, code)])
  const debt = new Map(balance.map((point) => [point.date, point.values]))
  return income.map(({ date, values }) => ({ date, values: { ...values, ...debt.get(date) } }))
}
