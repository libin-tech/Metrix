import type { EquityFundingRecord } from '../../shared/research.js'
import { date, requireValue, type Row } from '../core.js'
import { symbol } from './fuyao.js'
import { json } from './sources.js'

const kinds = new Map<string, EquityFundingRecord['kind']>([
  ['001', 'fundingIpo'], ['002', 'fundingAdditional'], ['003', 'fundingRights'],
])
const day = (value: unknown) => typeof value === 'string' ? value.slice(0, 10) : ''
const amount = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null

function rows(data: unknown, code: string) {
  requireValue(Array.isArray(data), '股权募资历史响应格式错误', 502)
  return (data as Row[]).filter((entry) => entry.SECUCODE === code)
}

export async function equityFunding(code: string): Promise<EquityFundingRecord[]> {
  const company = (section: string) => json('https://emweb.securities.eastmoney.com/PC_HSF10/' + section + '/PageAjax?code=' + symbol(code).toUpperCase())
  const [capital, financing, overview] = await Promise.all([
    company('CapitalOperation'), company('BonusFinancing'), company('CompanySurvey'),
  ])
  const ipo = rows(overview.fxxg, code)[0]
  const additional = new Map(rows(financing.zfmx, code).map((row) => [day(row.NOTICE_DATE), row]))
  const rights = new Map(rows(financing.pgmx, code).map((row) => [day(row.NOTICE_DATE), row]))
  const today = date()
  const seen = new Set<string>()
  const results: EquityFundingRecord[] = []
  for (const row of rows(capital.mjzjly, code)) {
    const kind = kinds.get(String(row.FINANCE_TYPE ?? '').slice(0, 3))
    const noticeDate = day(row.NOTICE_DATE)
    if (!kind || row.SECURITY_TYPE !== 'A股' || !noticeDate || noticeDate > today) continue
    const detail = kind === 'fundingIpo' ? ipo : (kind === 'fundingAdditional' ? additional : rights).get(noticeDate)
    const listingDate = day(detail?.LISTING_DATE)
    const received = day(detail?.RECEIVE_DATE)
    const recordDate = day(row.START_DATE) || day(detail?.ONLINE_ISSUE_DATE) || listingDate || noticeDate
    if (recordDate > today || received > today) continue
    // Some rows marked as additional issues are share-for-asset transactions.
    const netProceeds = kind === 'fundingAdditional' && !received ? null : amount(row.NET_RAISE_FUNDS)
    const key = [kind, recordDate, noticeDate, netProceeds].join(':')
    if (seen.has(key)) continue
    seen.add(key)
    results.push({
      kind, date: recordDate, noticeDate, listingDate,
      issuePrice: amount(detail?.ISSUE_PRICE),
      issueShares: amount(detail?.ISSUE_NUM ?? detail?.TOTAL_ISSUE_NUM),
      netProceeds,
    })
  }
  return results.sort((a, b) => b.date.localeCompare(a.date))
}
