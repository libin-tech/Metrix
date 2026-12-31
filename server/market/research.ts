import type { FilingIssue } from '../../shared/researchBrief.js'
import { scheduledDisclosure, industryIndicators, filingEvidence, quarterReport } from './filings.js'
import { z } from 'zod'
import { date, requireValue, type Route, type Row } from '../core.js'
import { symbol, ticker } from './fuyao.js'
import { financialReports } from './financials.js'
import { holderCountPrices, json, latestFreeShareholders, news, report, strengthHistory } from './sources.js'
import { singleQuarterEarnings } from './earnings.js'
import { ResearchCache } from './researchCache.js'
import { assetHistory, cashFlowHistory, expenseHistory, profitabilityHistory } from './researchStatements.js'
import { capitalTrends, investmentHighlights, mainControl, marketHeat } from './researchScoring.js'
import { equityFunding } from './researchFunding.js'
import { industryPosition } from './researchIndustry.js'
import { closeTime } from './home.js'
import { fundHoldings, institutionHoldings, isShareholderPeriod, shareholderPeriods, shareUnlocks, topShareholders } from './researchShareholders.js'
import type { Market } from './market.js'
import type { Store } from '../store.js'
import type { BusinessComposition, BusinessDimension, DividendEvent, EarningsResults, InstitutionReport, ResearchData, ResearchEvent, ResearchFeed, ResearchStock } from '../../shared/research.js'

const f10 = 'https://emweb.securities.eastmoney.com/PC_HSF10/'
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const day = (value: unknown) => text(value).slice(0, 10)
const numeric = (value: unknown): number | null => {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value)) return Number(value)
  return null
}

function items(value: unknown): Row[] {
  requireValue(Array.isArray(value), '数据源响应格式错误', 502)
  return value
}

function yearAgo(years: number) {
  const today = new Date(date())
  today.setUTCFullYear(today.getUTCFullYear() - years)
  return today.toISOString().slice(0, 10)
}

function company(path: string, code: string) {
  return json(f10 + path + '/PageAjax?code=' + symbol(code).toUpperCase())
}

const businessTypes = new Map<string, BusinessDimension>([['1', 'industry'], ['2', 'product'], ['3', 'region']])

async function businessComposition(code: string): Promise<BusinessComposition | null> {
  const payload = await company('BusinessAnalysis', code)
  const today = date()
  const rows = items(payload.zygcfx).filter((row) => {
    const period = day(row.REPORT_DATE)
    return row.SECUCODE === code && /^\d{4}-(06-30|12-31)$/.test(period) && period <= today && businessTypes.has(String(row.MAINOP_TYPE))
  }).sort((a, b) => day(b.REPORT_DATE).localeCompare(day(a.REPORT_DATE)) || Number(a.RANK ?? 0) - Number(b.RANK ?? 0))
  if (!rows.length) return null

  const percentage = (value: unknown) => {
    const fraction = numeric(value)
    return fraction == null ? null : fraction * 100
  }
  const period = day(rows[0].REPORT_DATE)
  const dimensions: BusinessComposition['dimensions'] = { product: [], region: [], industry: [] }
  for (const row of rows) {
    if (day(row.REPORT_DATE) !== period) break
    const name = text(row.ITEM_NAME)
    if (!name) continue
    dimensions[businessTypes.get(String(row.MAINOP_TYPE))!].push({
      name,
      revenue: numeric(row.MAIN_BUSINESS_INCOME),
      revenueShare: percentage(row.MBI_RATIO),
      grossMargin: percentage(row.GROSS_RPOFIT_RATIO),
      subtotal: name.startsWith('其中') || /^(?:小计|合计|总计)$/.test(name),
    })
  }
  return { period, dimensions }
}

function stockReport(name: string, code: string, sortColumns: string, pageSize = 100) {
  return report(name, { filter: `(SECURITY_CODE="${code.slice(0, 6)}")`, sortColumns, pageSize })
}

function companyRows(filter: string, columns: string, pageSize: number) {
  return report('RPT_F10_ORG_BASICINFO', {
    filter, columns, pageSize, sortColumns: 'SECUCODE', source: 'HSF10', client: 'PC',
  })
}

async function profile(code: string): Promise<ResearchData['profile']> {
  const fields = 'SECUCODE,ORG_NAME,EM2016,TRADE_MARKET,ADDRESS,REG_ADDRESS,LISTING_DATE,MAIN_BUSINESS,ORG_PROFILE'
  const rows = await companyRows(`(SECUCODE="${code}")`, fields, 1)
  const row = rows.find((row) => row.SECUCODE === code)
  if (!row) return null
  return {
    name: text(row.ORG_NAME),
    industry: text(row.EM2016),
    exchange: text(row.TRADE_MARKET),
    headquarters: text(row.ADDRESS || row.REG_ADDRESS),
    listedOn: day(row.LISTING_DATE),
    business: text(row.MAIN_BUSINESS),
    description: text(row.ORG_PROFILE),
  }
}

async function executives(code: string) {
  const data = await company('CompanyManagement', code)
  return items(data.gglb).filter((row) => row.SECUCODE === code && row.PERSON_NAME).map((row, index) => ({
    id: `${row.PERSON_CODE}-${index}`,
    name: text(row.PERSON_NAME),
    position: text(row.POSITION),
    since: text(row.INCUMBENT_TIME),
    education: text(row.HIGH_DEGREE),
    shares: numeric(row.HOLD_NUM),
  }))
}

async function holderCounts(code: string) {
  const rows = await stockReport('RPT_HOLDERNUM_DET', code, 'END_DATE', 24)
  return rows.filter((row) => row.SECUCODE === code && day(row.END_DATE)).map((row) => ({
    date: day(row.END_DATE),
    count: numeric(row.HOLDER_NUM),
    previousDate: day(row.PRE_END_DATE),
    previousCount: numeric(row.PRE_HOLDER_NUM),
    changePct: numeric(row.HOLDER_NUM_RATIO),
  }))
}

async function holderChanges(code: string) {
  return (await stockReport('RPT_SHARE_HOLDER_INCREASE', code, 'NOTICE_DATE')).map((row) => ({
    date: day(row.NOTICE_DATE),
    start: day(row.START_DATE),
    end: day(row.END_DATE),
    name: text(row.HOLDER_NAME),
    direction: text(row.DIRECTION),
    shares: numeric(row.CHANGE_NUM),
    changePct: numeric(row.CHANGE_RATE),
    afterPct: numeric(row.AFTER_CHANGE_RATE),
  }))
}

async function earnings(code: string) {
  const eventLimit = 24
  const pageSize = eventLimit + 5
  const [rows, indicators] = await Promise.all([
    stockReport('RPT_LICO_FN_CPD', code, 'REPORTDATE', pageSize),
    report('RPT_F10_FINANCE_MAINFINADATA', {
      columns: 'SECUCODE,REPORT_DATE,KCFJCXSYJLR,KCFJCXSYJLRTZ,XSJLL',
      filter: `(SECUCODE="${code}")`,
      sortColumns: 'REPORT_DATE',
      pageSize,
      source: 'HSF10',
      client: 'PC',
    }).catch(() => null),
  ])
  const indicatorsByPeriod = new Map(
    (indicators ?? []).filter((row) => row.SECUCODE === code).map((row) => [day(row.REPORT_DATE), row]),
  )
  const events = rows.filter((row) => row.SECUCODE === code && day(row.NOTICE_DATE) && day(row.REPORTDATE)).map((row) => {
    const period = day(row.REPORTDATE)
    const metrics = indicatorsByPeriod.get(period)
    const results: EarningsResults = {
      revenue: numeric(row.TOTAL_OPERATE_INCOME),
      revenueGrowth: numeric(row.YSTZ),
      parentProfit: numeric(row.PARENT_NETPROFIT),
      profitGrowth: numeric(row.SJLTZ),
      adjustedProfit: numeric(metrics?.KCFJCXSYJLR),
      adjustedProfitGrowth: numeric(metrics?.KCFJCXSYJLRTZ),
      grossMargin: numeric(row.XSMLL),
      netMargin: numeric(metrics?.XSJLL),
    }
    return {
      id: period,
      date: day(row.NOTICE_DATE),
      title: text(row.DATATYPE) || text(row.PUBLISHNAME) || period,
      results,
    }
  })
  const quarters = singleQuarterEarnings(new Map(events.map((event) => [event.id, event.results])))
  const items: ResearchEvent[] = events.slice(0, eventLimit).map((event) => ({ ...event, quarterResults: quarters.get(event.id) }))
  return { items, cacheable: indicators !== null }
}

async function dividends(code: string): Promise<DividendEvent[]> {
  const rows = await report('RPT_SHAREBONUS_DET', {
    filter: `(SECUCODE="${code}")`,
    sortColumns: 'REPORT_DATE,EX_DIVIDEND_DATE',
    sortTypes: '-1,-1',
    pageSize: 100,
  })
  return rows.filter((row) => row.SECUCODE === code).map((row, index) => {
    const reportPeriod = day(row.REPORT_DATE)
    const exDividendDate = day(row.EX_DIVIDEND_DATE)
    const cashPerTenShares = numeric(row.PRETAX_BONUS_RMB)
    const shares = numeric(row.TOTAL_SHARES)
    const cashPerShare = cashPerTenShares != null && cashPerTenShares >= 0 ? cashPerTenShares / 10 : null
    return {
      id: `${reportPeriod}-${index}`,
      title: reportPeriod,
      date: day(row.PLAN_NOTICE_DATE || row.NOTICE_DATE),
      summary: [text(row.IMPL_PLAN_PROFILE), text(row.ASSIGN_PROGRESS)].filter(Boolean).join(' · '),
      dates: [
        { label: 'plan', date: day(row.PLAN_NOTICE_DATE) },
        { label: 'implementation', date: day(row.NOTICE_DATE) },
        { label: 'record', date: day(row.EQUITY_RECORD_DATE) },
        { label: 'exDividend', date: exDividendDate },
      ],
      reportPeriod,
      exDividendDate: text(row.ASSIGN_PROGRESS) === '实施分配' ? exDividendDate : '',
      cashPerShare,
      estimatedCashTotal: cashPerShare != null && shares != null && shares > 0 ? cashPerShare * shares : null,
      basicEps: numeric(row.BASIC_EPS),
    }
  })
}

async function announcements(code: string): Promise<ResearchEvent[]> {
  const query = new URLSearchParams({
    sr: '-1', page_size: '30', page_index: '1', ann_type: 'A', client_source: 'web',
    stock_list: code.slice(0, 6), f_node: '0', s_node: '0',
  })
  const data = await json('https://np-anotice-stock.eastmoney.com/api/security/ann?' + query)
  return items(data.data?.list).filter((row) => /^AN\d+$/.test(text(row.art_code)) && (!row.codes || items(row.codes).some(item=>item.stock_code===code.slice(0,6)))).map((row) => ({
    id: row.art_code,
    title: text(row.title),
    date: day(row.notice_date),
    url: 'https://data.eastmoney.com/notices/detail/' + code.slice(0, 6) + '/' + row.art_code + '.html',
  }))
}

async function reports(code: string): Promise<InstitutionReport[]> {
  const query = new URLSearchParams({
    industryCode: '*', industry: '*', pageSize: '100', pageNo: '1', rating: '', ratingChange: '',
    beginTime: yearAgo(3), endTime: date(), fields: '', qType: '0', orgCode: '', code: code.slice(0, 6),
  })
  const data = await json('https://reportapi.eastmoney.com/report/list?' + query)
  return items(data.data).filter((row) => row.stockCode === code.slice(0, 6)).map((row) => ({
    id: text(row.infoCode),
    title: text(row.title),
    source: text(row.orgSName || row.orgName),
    institutionId: text(row.orgCode) || text(row.orgSName || row.orgName),
    rating: text(row.emRatingName || row.sRatingName),
    targetLow: numeric(row.indvAimPriceL),
    targetHigh: numeric(row.indvAimPriceT),
    date: day(row.publishDate),
    url: /^AP\d+$/.test(text(row.infoCode)) ? 'https://data.eastmoney.com/report/info/' + row.infoCode + '.html' : undefined,
  })).filter((row) => row.date && row.date <= date()).sort((a, b) => b.date.localeCompare(a.date))
}

async function valuationHistory(code: string) {
  const rows = await report('RPT_VALUEANALYSIS_DET', {
    filter: `(SECUCODE="${code}")(TRADE_DATE>='${yearAgo(3)}')`,
    pageSize: 1000,
    columns: 'SECUCODE,TRADE_DATE,PE_TTM,PE_LAR,PB_MRQ,PCF_OCF_TTM,TOTAL_MARKET_CAP',
  })
  return rows.filter((row) => row.SECUCODE === code && day(row.TRADE_DATE)).reverse().map((row) => ({
    date: day(row.TRADE_DATE),
    peTtm: numeric(row.PE_TTM),
    pe: numeric(row.PE_LAR),
    pb: numeric(row.PB_MRQ),
    pcf: numeric(row.PCF_OCF_TTM),
    marketCap: numeric(row.TOTAL_MARKET_CAP),
  }))
}

async function companiesNamed(name: string): Promise<ResearchStock[]> {
  if (!/^[\p{L}\p{N} .·()（）&-]{3,80}$/u.test(name)) return []
  const fields = 'SECUCODE,SECURITY_NAME_ABBR'
  const rows = await companyRows(`(ORG_NAME="${name}")`, fields, 30)
  return rows.flatMap((row) => {
    const parsed = ticker.safeParse(row.SECUCODE)
    const stockName = text(row.SECURITY_NAME_ABBR)
    if (!parsed.success || !stockName) return []
    return [{ stockCode: parsed.data, stockName, market: parsed.data.slice(-2) }]
  })
}

export async function suggestStocks(term: string): Promise<ResearchStock[]> {
  const fullCode = ticker.safeParse(term)
  const params = new URLSearchParams({
    input: fullCode.success ? fullCode.data.slice(0, 6) : term, type: '14', count: '30', token: 'D43BF722C8E33BDC906FB84D85E326E8',
  })
  const { QuotationCodeTable: result } = await json('https://searchapi.eastmoney.com/api/suggest/get?' + params)
  requireValue(result?.Status === 0, '股票搜索暂不可用', 502)
  const stocks = items(result.Data ?? []).flatMap((row) => {
    const name = text(row.Name)
    const code = text(row.Code)
    const board = text(row.SecurityTypeName)
    if (!name || !/^\d{6}$/.test(code)) return []
    const market = {
      沪A: 'SH', 科创板: 'SH', 深A: 'SZ', 创业板: 'SZ', 北交所: 'BJ', 京A: 'BJ',
    }[board]
    return market ? [{ stockCode: code + '.' + market, stockName: name, market }] : []
  })
  if (fullCode.success) return stocks.filter((stock) => stock.stockCode === fullCode.data)
  return stocks.length ? stocks : companiesNamed(term)
}

async function recentNews(code: string): Promise<ResearchEvent[]> {
  const limit = 100
  const entries = await news(code, limit)
  return entries
    .sort((a, b) => b.publishTime.localeCompare(a.publishTime))
    .slice(0, limit)
    .map((entry) => ({ ...entry, id: entry.url, date: entry.publishTime }))
}

export function registerResearch(route: Route, market: Market, db: Store) {
  const { fu } = market
  const cache = new ResearchCache(db.sql)
  const snapshotVersions: Partial<Record<ResearchFeed, number>> = { holderCounts: 2, holderCountPrices: 3, assetStructure: 3, profitabilityHistory: 4, cashFlows: 2 }
  const dailyKey = (feed: ResearchFeed, code: string) => {
    const version = snapshotVersions[feed]
    return version ? `${feed}:${code}:${version}` : `${feed}:${code}`
  }
  const daily = <T>(feed: ResearchFeed, load: (code: string) => Promise<T>) =>
    (code: string) => cache.load(dailyKey(feed, code), () => load(code))
  const keyForPeriod = (feed: ResearchFeed, code: string, period: string) => `${feed}:${code}:${period}`
  const byPeriod = <T>(feed: ResearchFeed, load: (code: string, period: string) => Promise<T>) =>
    (code: string, period: string) => cache.load(keyForPeriod(feed, code, period), () => load(code, period))
  const periodFeeds = {
    topShareholders: byPeriod('topShareholders', topShareholders),
    institutionHoldings: byPeriod('institutionHoldings', institutionHoldings),
    fundHoldings: byPeriod('fundHoldings', fundHoldings),
  }
  const valuation = daily('valuation', valuationHistory)
  const holderCountHistory = daily('holderCounts', holderCounts)
  const holderPrices = async (code: string) => {
    const counts = await holderCountHistory(code)
    const dates = counts.flatMap(({ date, previousDate }) => [date, previousDate])
    const today = date()
    const hasToday = dates.includes(today)
    const countExpiration = cache.lookup(dailyKey('holderCounts', code))?.expiresAt
    const beforeClose = closeTime(today) > Date.now()
    const expiresAt = hasToday && beforeClose ? Math.min(countExpiration ?? Infinity, closeTime(today)) : countExpiration
    const waitingForClose = hasToday && market.researchClosingSession()?.day === today
    return cache.load(dailyKey('holderCountPrices', code), () => holderCountPrices(code, dates), {
      expiresAt,
      accept: (rows) => !waitingForClose || rows.some(({ tradingDate }) => tradingDate === today),
    })
  }
  const snapshotFeeds = {
    valuation,
    dividendHistory: daily('dividendHistory', dividends),
    equityFunding: daily('equityFunding', equityFunding),
    institutionReports: daily('institutionReports', reports),
    financials: daily('financials', (code) => financialReports(fu, code, date(), AbortSignal.timeout(70000))),
    cashFlows: daily('cashFlows', cashFlowHistory),
    businessComposition: daily('businessComposition', businessComposition),
    industryPosition: daily('industryPosition', industryPosition),
    assetStructure: daily('assetStructure', assetHistory),
    profitabilityHistory: daily('profitabilityHistory', profitabilityHistory),
    expenseHistory: daily('expenseHistory', expenseHistory),
    holderCounts: holderCountHistory,
    holderCountPrices: holderPrices,
    shareholderPeriods: daily('shareholderPeriods', shareholderPeriods),
    shareUnlocks: daily('shareUnlocks', shareUnlocks),
    investmentHighlights: daily('investmentHighlights', investmentHighlights),
    mainControl: daily('mainControl', mainControl),
    marketHeat: daily('marketHeat', marketHeat),
    capitalTrends: daily('capitalTrends', capitalTrends),
  }
  const closingKey = (feed: string, code: string, day: string) => `${feed}:${code}:${day}`
  const closing = <T extends { dataTime: string; bars: { date: string }[] }>(feed: string, fetch: (code: string, closingDay?: string) => Promise<T>) => (code: string) => {
    const session = market.researchClosingSession()
    const load = () => fetch(code, session?.day)
    if (!session) return load()
    return cache.load(closingKey(feed, code, session.day), load, {
      expiresAt: session.resumeAt,
      accept: (data) => data.dataTime.slice(0, 10) === session.day && data.dataTime >= session.day + ' 15:00:00' && data.bars.at(-1)?.date === session.day,
    })
  }
  const closingFeeds = {
    quote: closing('quote', async (code) => {
      const { dataTime, quote, bars, historySource, quoteSource } = await market.stockOverview(code)
      return { dataTime, quote, bars, historySource, quoteSource }
    }),
    strengthHistory: closing('strengthHistory', strengthHistory),
  }
  const feeds: { [K in ResearchFeed]: (code: string, period: string) => Promise<ResearchData[K]> } = {
    ...snapshotFeeds,
    ...periodFeeds,
    ...closingFeeds,
    profile: daily('profile', profile),
    executives: daily('executives', executives),
    holderChanges: daily('holderChanges', holderChanges),
    topFreeShareholders: daily('topFreeShareholders', latestFreeShareholders),
    earnings: async (code) => (await cache.load(`earnings:${code}`, () => earnings(code), {
      accept: (data) => data.cacheable,
    })).items,
    dividends: async (code) => (await snapshotFeeds.dividendHistory(code)).slice(0, 24),
    announcements: daily('announcements', announcements),
    reports: async (code) => (await snapshotFeeds.institutionReports(code)).slice(0, 30),
    news: daily('news', recentNews),
    valuationSnapshot: async (code) => (await valuation(code)).at(-1) ?? null,
  }
  route('GET', 'deep-research/search', async ({ query }) => {
    const term = z.string().trim().min(1).max(80).parse(query.keyword).toUpperCase()
    const local = fu.basics()
      .filter((row) => [row.tsCode, row.name, row.fullName, row.abbreviation].some((value) => text(value).toUpperCase().includes(term)))
      .map((row) => ({ stockCode: row.tsCode, stockName: row.name, market: row.market }))
    if (local.length) return local.slice(0, 30)
    return cache.load('search:' + term, () => suggestStocks(term))
  })
  const feedName = z.enum(Object.keys(feeds) as ResearchFeed[])
  const cacheMode = z.enum(['only', 'load'])
  const reportPeriod = z.string().refine(isShareholderPeriod, '请输入有效报告期')
  route('GET', 'deep-research/:feed', async ({ params, query }) => {
    const code = ticker.parse(query.thscode)
    const feed = feedName.parse(params.feed)
    const closes = Object.hasOwn(closingFeeds, feed)
    const period = Object.hasOwn(periodFeeds, feed) ? reportPeriod.parse(query.period) : ''
    if ((period || Object.hasOwn(snapshotFeeds, feed) || closes) && query.cacheMode !== undefined) {
      const mode = cacheMode.parse(query.cacheMode)
      const session = closes ? market.researchClosingSession() : undefined
      const key = closes ? session && closingKey(feed, code, session.day)
        : period ? keyForPeriod(feed, code, period) : dailyKey(feed, code)
      const lookup = () => key ? cache.lookup<ResearchData[typeof feed]>(key) : null
      if (mode === 'only') return lookup()
      const data = await feeds[feed](code, period)
      return lookup() ?? { data, expiresAt: Date.now() }
    }
    return feeds[feed](code, period)
  })
  const quarter = async (code:string,period:string,refresh=false) => {
    const events=await feeds.announcements(code,'').catch(()=>[])
    const key='quarterReport:2:'+code+':'+period+':'+(events[0]?.id??'')
    if(refresh)cache.evict(key)
    return cache.load(key,()=>quarterReport(code,events,period),{accept:r=>!!r.items.length || !!r.table})
  }
  return {
    quarter,
    feeds,
    schedule: (code: string, period: string) =>
      cache.load('scheduledDisclosure:' + code + ':' + period + ':' + date(), () => scheduledDisclosure(code, period)),
    indicators:(code:string,refresh:boolean)=>{
      const key='industryIndicators:2:'+code
      if(refresh)cache.evict(key)
      return cache.load(key,()=>industryIndicators(code))
    },
    documents:async(code:string,period:string)=>{
      const events=await feeds.announcements(code,'').catch(()=>[])
      const key='filingEvidence:3:'+code+':'+period+':'+(events[0]?.id??'')
      return cache.load(key,async()=>{
        const issues:FilingIssue[]=[]
        const current=period.endsWith('-09-30')?await quarter(code,period):undefined
        const items=await filingEvidence(code,events,period,issues,current)
        return {items,issues}
      },{accept:({items,issues})=>!issues.length && items.some(item=>item.source==='filingExcerpt')&&items.some(item=>item.source==='announcementBody')})
    },
    evict: (feed: ResearchFeed, code: string) => cache.evict(dailyKey(feed, code)),
    reset: () => {
      cache.invalidate('financials')
      cache.invalidate('quote')
    },
  }
}
