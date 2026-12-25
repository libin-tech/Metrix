import { date, requireValue, type Row } from '../core.js'
import { financialQuarter } from '../../shared/financialPeriods.js'
import type { IndustryPeer, IndustryPosition } from '../../shared/research.js'
import { json, report } from './sources.js'

const classificationLevels = [1, 2, 3]
const classificationFields = classificationLevels.flatMap((level) => [`BOARD_CODE_BK_${level}LEVEL`, `BOARD_NAME_${level}LEVEL`])
const indicatorReport = 'RPT_F10_FINANCE_MAINFINADATA'
const indicatorFields = 'SECUCODE,REPORT_DATE,NOTICE_DATE,CURRENCY,TOTAL_ASSETS_PK,OPERATE_INCOME_PK,XSJLL,XSMLL,ROEJQ'
const hsf10 = { source: 'HSF10', client: 'PC' }
const day = (value: unknown) => typeof value === 'string' ? value.slice(0, 10) : ''
const number = (value: unknown) => typeof value === 'number' && Number.isFinite(value) ? value : null

async function industryClassification(code: string) {
  const [row] = await report('RPT_F10_ORG_BASICINFO', {
    ...hsf10, columns: ['SECUCODE', ...classificationFields].join(','), pageSize: 1, sortColumns: 'SECUCODE',
    filter: `(SECUCODE="${code}")`,
  })
  if (row?.SECUCODE !== code) return null
  const classification: string[] = []
  let board = ''
  for (const level of classificationLevels) {
    const nextBoard = row[`BOARD_CODE_BK_${level}LEVEL`]
    const name = row[`BOARD_NAME_${level}LEVEL`]
    if (typeof nextBoard !== 'string' || !/^BK\d+$/.test(nextBoard) || typeof name !== 'string' || !name.trim()) break
    classification.push(name.trim())
    board = nextBoard
  }
  return board ? { board, classification } : null
}

function member(row: Row) {
  const code = String(row.f12 ?? '')
  const name = typeof row.f14 === 'string' ? row.f14.trim() : ''
  if (!/^\d{6}$/.test(code) || !name) return null
  const market = row.f13 === 1 && /^6/.test(code) ? 'SH'
    : row.f13 === 0 && /^[03]/.test(code) ? 'SZ'
      : row.f13 === 0 && /^(?:[48]|92)/.test(code) ? 'BJ' : ''
  if (!market) return null
  const marketCap = number(row.f20)
  const values: IndustryPeer['values'] = {
    marketCap: marketCap != null && marketCap > 0 ? marketCap : null,
    assets: null, revenue: null, netProfit: null, grossMargin: null, netMargin: null, roe: null,
  }
  return { code: `${code}.${market}`, name, values }
}

async function industryMembers(board: string, signal: AbortSignal) {
  const members = new Map<string, Row>()
  for (let pn = 1; pn <= 20; pn++) {
    const query = new URLSearchParams({
      fs: `b:${board}`, fields: 'f12,f13,f14,f20,f124', pz: '100', pn: String(pn), fid: 'f12', po: '0', fltt: '2',
      ut: 'bd1d9ddb04089700cf9c27f6f7426281',
    })
    const { rc, data } = await json('https://push2.eastmoney.com/api/qt/clist/get?' + query, {
      signal, headers: { Referer: 'https://quote.eastmoney.com/' },
    })
    requireValue(rc === 0 && Number.isInteger(data?.total) && data.total >= 0, '东方财富未返回有效行业成分', 502)
    if (!data.total) return []
    requireValue(data.diff && typeof data.diff === 'object', '东方财富未返回有效行业成分', 502)
    for (const row of Object.values(data.diff) as Row[]) members.set(`${row.f13}:${row.f12}`, row)
    if (members.size >= data.total) return [...members.values()]
  }
  throw Error('行业成分股分页未完成')
}

// A board directory can supply membership when the quote endpoint is unavailable.
// Keep market caps and the quote date empty, since this source provides neither.
async function directoryMembers(board:string,level:number,signal:AbortSignal){
 const column='BOARD_CODE_BK_'+level+'LEVEL'
 const members=new Map<string,Row>()
 for(let page=1;page<=20;page++){
   const rows=await report('RPT_F10_ORG_BASICINFO',{
    ...hsf10,columns:'SECUCODE,SECURITY_NAME_ABBR,'+column,filter:'('+column+'="'+board+'")',
    sortColumns:'SECUCODE',sortTypes:'1',pageSize:100,pageNumber:String(page),
   },signal)
   for(const row of rows){
    const code=String(row.SECUCODE)
    if(row[column]!==board||!/^([036]\d{5}\.(SH|SZ)|[489]\d{5}\.BJ)$/.test(code))continue
    members.set(code,{f12:code.slice(0,6),f13:code.endsWith('.SH')?1:0,f14:row.SECURITY_NAME_ABBR})
   }
   if(rows.length<100)return [...members.values()]
 }
 throw Error('行业分类目录分页未完成')
}

function disclosedPeriod(row: Row, today: string) {
  const period = day(row.REPORT_DATE)
  const notice = day(row.NOTICE_DATE)
  return row.CURRENCY === 'CNY' && /^\d{4}-\d{2}-\d{2}$/.test(period) && financialQuarter(period)
    && /^\d{4}-\d{2}-\d{2}$/.test(notice) && notice >= period && notice <= today ? period : null
}

function byDisclosedStock(rows: Row[], period: string, today: string) {
  const byCode = new Map<string, Row>()
  for (const row of rows) {
    if (disclosedPeriod(row, today) !== period || day(byCode.get(row.SECUCODE)?.NOTICE_DATE) >= day(row.NOTICE_DATE)) continue
    byCode.set(row.SECUCODE, row)
  }
  return byCode
}

async function samePeriodIndicators(filter: string, period: string, signal: AbortSignal) {
  const collected: Row[] = []
  const pageSize = 20
  for (let pageNumber = 1; pageNumber <= 50; pageNumber++) {
    const rows = await report(indicatorReport, {
      ...hsf10, columns: indicatorFields, filter, sortColumns: 'REPORT_DATE,SECUCODE,NOTICE_DATE',
      sortTypes: '-1,1,-1', pageSize, pageNumber: String(pageNumber),
    }, signal)
    collected.push(...rows.filter((row) => day(row.REPORT_DATE) === period))
    if (rows.length < pageSize || day(rows.at(-1)?.REPORT_DATE) < period) return collected
  }
  throw Error('同行财务指标分页未完成')
}

function netProfitRows(kind: string, filter: string, period: string, signal: AbortSignal) {
  return report(`RPT_F10_FINANCE_${kind}INCOME`, {
    ...hsf10, columns: 'SECUCODE,REPORT_DATE,NOTICE_DATE,CURRENCY,NETPROFIT',
    filter: filter + `(REPORT_DATE='${period}')`, sortColumns: 'SECUCODE', pageSize: 50,
  }, signal)
}

const stockFilter = (peers: IndustryPeer[]) => `(SECUCODE in (${peers.map(({ code }) => `"${code}"`).join(',')}))`

async function peerIndicators(peers: IndustryPeer[], period: string, today: string, signal: AbortSignal) {
  const batchSize = 16
  return mapBatches(peers, batchSize, async (batch) => {
    const filter = stockFilter(batch)
    const [indicators, profits] = await Promise.all([
      samePeriodIndicators(filter, period, signal),
      netProfitRows('G', filter, period, signal),
    ])
    const byCode = byDisclosedStock(indicators, period, today)
    const profitByCode = byDisclosedStock(profits, period, today)
    const specialized = batch.filter(({ code }) => byCode.has(code) && !profitByCode.has(code))
    if (specialized.length) {
      const fallback = stockFilter(specialized)
      const alternatives = await Promise.all(['B', 'I', 'S'].map((kind) => netProfitRows(kind, fallback, period, signal)))
      for (const [code, row] of byDisclosedStock(alternatives.flat(), period, today)) profitByCode.set(code, row)
    }
    for (const peer of batch) {
      const row = byCode.get(peer.code)
      peer.values.assets = number(row?.TOTAL_ASSETS_PK)
      peer.values.revenue = number(row?.OPERATE_INCOME_PK)
      peer.values.netProfit = number(profitByCode.get(peer.code)?.NETPROFIT)
      peer.values.grossMargin = number(row?.XSMLL)
      peer.values.netMargin = number(row?.XSJLL)
      peer.values.roe = number(row?.ROEJQ)
    }
  })
}

async function mapBatches<T>(items: T[], size: number, load: (batch: T[]) => Promise<void>) {
  const parallel = 4
  for (let index = 0; index < items.length; index += size * parallel) {
    const group = items.slice(index, index + size * parallel)
    await Promise.all(Array.from({ length: Math.ceil(group.length / size) }, (_, i) => load(group.slice(i * size, (i + 1) * size))))
  }
}

export async function industryPosition(code: string): Promise<IndustryPosition | null> {
  const industry = await industryClassification(code)
  if (!industry) return null
  const signal = AbortSignal.timeout(60000)
  const today = date()
  const [members, latest] = await Promise.all([
    industryMembers(industry.board, signal).catch(()=>directoryMembers(industry.board,industry.classification.length,signal)),
    report(indicatorReport, {
      ...hsf10, columns: indicatorFields, sortColumns: 'REPORT_DATE', pageSize: 8, filter: `(SECUCODE="${code}")`,
    }, signal),
  ])
  const peers = members.flatMap((row) => member(row) ?? [])
  requireValue(peers.some((peer) => peer.code === code), '行业成分中找不到当前标的', 502)
  const reportPeriod = latest.filter((row) => row.SECUCODE === code).map((row) => disclosedPeriod(row, today)).find(Boolean) ?? null
  const latestQuote = Math.max(0, ...members.map((row) => number(row.f124) ?? 0))
  if (reportPeriod) await peerIndicators(peers, reportPeriod, today, signal)
  return {
    classification: industry.classification, reportPeriod, quoteDate: latestQuote ? date(latestQuote * 1000) : null, peers,
  }
}
