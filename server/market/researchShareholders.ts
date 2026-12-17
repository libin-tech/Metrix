import { date, requireValue, type Row } from '../core.js'
import { financialQuarter } from '../../shared/financialPeriods.js'
import type { FundHolding, InstitutionHolding, ShareholderPeriods, ShareUnlock, TopShareholder } from '../../shared/research.js'
import { symbol } from './fuyao.js'
import { json, report } from './sources.js'

const root = 'https://emweb.securities.eastmoney.com/PC_HSF10/ShareholderResearch/'
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const day = (value: unknown) => text(value).slice(0, 10)
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null

function records(value: unknown): Row[] {
  requireValue(Array.isArray(value), '东方财富未返回有效股东数据', 502)
  return value
}

function shareholderPage(path: string, code: string, period?: string) {
  const query = new URLSearchParams({ code: symbol(code).toUpperCase() })
  if (period) query.set('date', period)
  return json(root + path + '?' + query)
}

export function isShareholderPeriod(period: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(period) && financialQuarter(period) > 0 && period <= date()
}

export async function shareholderPeriods(code: string): Promise<ShareholderPeriods> {
  const data = await shareholderPage('PageAjax', code)
  const periods = (rows: Row[], field: string) => [...new Set(rows
    .filter((row) => row.SECUCODE === code)
    .map((row) => day(row[field]))
    .filter(isShareholderPeriod))].sort((a, b) => b.localeCompare(a))
  return {
    topShareholders: periods(records(data.sdgd_date).filter((row) => String(row.IS_REPORTDATE) === '1'), 'END_DATE'),
    institutionHoldings: periods(records(data.jgcc_date), 'REPORT_DATE'),
    fundHoldings: periods(records(data.jjcg_date), 'REPORT_DATE'),
  }
}

export async function topShareholders(code: string, period: string): Promise<TopShareholder[]> {
  const data = await shareholderPage('PageSDGD', code, period)
  return records(data.sdgd)
    .filter((row) => row.SECUCODE === code && day(row.END_DATE) === period && text(row.HOLDER_NAME))
    .map((row) => ({
      date: period,
      rank: number(row.HOLDER_RANK) ?? '',
      holder_name: text(row.HOLDER_NAME),
      share_type: text(row.SHARES_TYPE),
      hold_num: number(row.HOLD_NUM),
      total_holdnum_ratio: number(row.HOLD_NUM_RATIO),
      change_num: number(row.HOLD_NUM_CHANGE) ?? (text(row.HOLD_NUM_CHANGE) || null),
      change_ratio: number(row.CHANGE_RATIO),
    }))
    .sort((a, b) => Number(a.rank || 99) - Number(b.rank || 99))
    .slice(0, 10)
}

export async function institutionHoldings(code: string, period: string): Promise<InstitutionHolding[]> {
  const rows = await report('RPT_MAIN_ORGHOLD', {
    filter: `(SECURITY_CODE="${code.slice(0, 6)}")(REPORT_DATE='${period}')`,
    sortColumns: 'ORG_TYPE', sortTypes: '1', pageSize: 30,
  })
  return rows.filter((row) => row.SECUCODE === code && day(row.REPORT_DATE) === period && text(row.ORG_TYPE)).map((row) => ({
    type: text(row.ORG_TYPE),
    name: text(row.ORG_TYPE_NAME),
    count: number(row.HOULD_NUM),
    shares: number(row.FREE_SHARES),
    floatRatio: number(row.FREESHARES_RATIO),
    totalRatio: number(row.TOTALSHARES_RATIO),
  }))
}

export async function fundHoldings(code: string, period: string): Promise<FundHolding[]> {
  const rows = await report('RPT_MAIN_ORGHOLDDETAIL', {
    filter: `(SECURITY_CODE="${code.slice(0, 6)}")(REPORT_DATE='${period}')(ORG_TYPE="01")`,
    columns: 'SECUCODE,REPORT_DATE,HOLDER_CODE,HOLDER_NAME,FUND_CODE,TOTAL_SHARES,HOLD_VALUE,TOTALSHARES_RATIO,FREESHARES_RATIO,NETVALUE_RATIO',
    sortColumns: 'HOLD_VALUE,HOLDER_CODE', sortTypes: '-1,1', pageSize: 500,
  })
  return rows.filter((row) => row.SECUCODE === code && day(row.REPORT_DATE) === period && text(row.HOLDER_NAME)).map((row) => ({
    code: text(row.FUND_CODE || row.HOLDER_CODE),
    name: text(row.HOLDER_NAME),
    shares: number(row.TOTAL_SHARES),
    marketValue: number(row.HOLD_VALUE),
    floatRatio: number(row.FREESHARES_RATIO),
    totalRatio: number(row.TOTALSHARES_RATIO),
    netAssetRatio: number(row.NETVALUE_RATIO),
  }))
}

export async function shareUnlocks(code: string): Promise<ShareUnlock[]> {
  const rows = await report('RPT_LIFT_STAGE', {
    filter: `(SECURITY_CODE="${code.slice(0, 6)}")`, sortColumns: 'FREE_DATE', pageSize: 100,
  })
  return rows.filter((row) => row.SECUCODE === code && day(row.FREE_DATE)).map((row) => {
    const shares = number(row.CURRENT_FREE_SHARES)
    const floatRatio = number(row.FREE_RATIO)
    const totalRatio = number(row.TOTALSHARES_RATIO)
    return {
      date: day(row.FREE_DATE),
      type: text(row.FREE_SHARES_TYPE),
      shares: shares == null ? null : Math.round(shares * 10000),
      floatRatio: floatRatio == null ? null : floatRatio * 100,
      totalRatio: totalRatio == null ? null : totalRatio * 100,
    }
  })
}
