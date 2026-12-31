import { date, remote, requireValue, stamp, type Row } from '../core.js'
import { baoHistory, withBaoStock } from './baostock.js'
import { symbol } from './fuyao.js'
import { LRUCache } from 'lru-cache'
import type { FreeShareholder, HolderCountClose, ResearchQuote, ResearchPriceHistory } from '../../shared/research.js'
import { performanceYears, yearsBefore } from '../../shared/technical.js'
import { setTimeout as sleep } from 'node:timers/promises'
import { jitter, retryAfter, type SourceCooldown } from '../sourceRetry.js'
const cache = new LRUCache<string, Promise<any>>({ max: 128 })
export function cached<T>(key: string, load: () => Promise<T>, ttl = 60000): Promise<T> {
  const old = cache.get(key)
  if (old) return old
  const pending = load().catch((e) => {
    cache.delete(key)
    throw e
  })
  cache.set(key, pending, { ttl })
  return pending
}
export async function json(url: string, options?: RequestInit): Promise<Row> {
  return (await (await remote(url, options)).json()) as Row
}
const pagedReports = new Set(['RPT_DAILYBILLBOARD_DETAILSNEW', 'RPT_SHAREBONUS_DET', 'RPT_LIFT_STAGE', 'RPT_MAIN_ORGHOLDDETAIL'])

async function reportPage(query: URLSearchParams, signal?: AbortSignal, cooldown?: SourceCooldown) {
  cooldown?.check()
  try {
    const { result, code } = await json('https://datacenter-web.eastmoney.com/api/data/v1/get?' + query, { signal })
    if (code === 9201 && result == null) {
      cooldown?.success()
      return null
    }
    requireValue(Array.isArray(result?.data), '东方财富未返回有效数据', 502)
    cooldown?.success()
    return result
  } catch (error) {
    signal?.throwIfAborted()
    throw cooldown ? cooldown.fail(error) : error
  }
}

export async function report(reportName: string, params: Row, signal?: AbortSignal, cooldown?: SourceCooldown): Promise<Row[]> {
  const rows: Row[] = []
  for (let page = 1; page <= 20; page++) {
    const query = new URLSearchParams({
      reportName,
      columns: 'ALL',
      source: 'WEB',
      client: 'WEB',
      sortColumns: 'TRADE_DATE',
      sortTypes: '-1',
      pageNumber: String(page),
      ...params,
    })
    const result = await reportPage(query, signal, cooldown)
    if (!result) return rows
    rows.push(...result.data)
    if (!params.filter || page >= result.pages || !pagedReports.has(reportName)) return rows
  }
  throw Error('Too many pages')
}

export async function marketReport(reportName: string, params: Row, signal: AbortSignal, cooldown?: SourceCooldown): Promise<Row[]> {
  const rows: Row[] = []
  const load = async (page: number) => {
    const query = new URLSearchParams({
      reportName, columns: 'ALL', source: 'WEB', client: 'WEB',
      pageNumber: String(page), ...params,
    })
    let error: unknown
    for (let attempt = 0; attempt < 3; attempt++) {
      signal.throwIfAborted()
      try {
        return await reportPage(query, signal, cooldown) ?? { data: [], pages: 1, count: 0 }
      } catch (cause) {
        error = cause
        signal.throwIfAborted()
        if (cooldown || retryAfter(cause) > Date.now() || /HTTP (?:403|429)\b|风控|限流/.test(String(cause))) throw cause
        if (attempt < 2) await sleep(jitter(1000 * 2 ** attempt), undefined, { signal })
      }
    }
    throw error
  }
  const first = await load(1)
  requireValue(first.pages <= 250, '东方财富报表分页超限', 502)
  rows.push(...first.data)
  for (let page = 2; page <= first.pages; page++) {
    signal.throwIfAborted()
    await new Promise(resolve => setTimeout(resolve, 120))
    const next = await load(page)
    rows.push(...next.data)
  }
  requireValue(rows.length === first.count, '东方财富报表分页不完整', 502)
  return rows
}
export async function disclosureDates(code: string, signal: AbortSignal) {
  const symbolCode = code.slice(0, 6)
  const rows = await report(
    'RPT_LICO_FN_CPD',
    {
      columns: 'SECURITY_CODE,REPORTDATE,NOTICE_DATE',
      filter: `(SECURITY_CODE="${symbolCode}")`,
      sortColumns: 'REPORTDATE',
      pageSize: 24,
    },
    signal,
  )
  const dates = new Map<string, string>()
  for (const row of rows) {
    if (row.SECURITY_CODE !== symbolCode || !row.REPORTDATE || !row.NOTICE_DATE) continue
    const end = row.REPORTDATE.slice(0, 10)
    const day = row.NOTICE_DATE.slice(0, 10)
    if (Number.isFinite(Date.parse(day)) && day >= end && day <= date()) dates.set(end, day)
  }
  return dates
}

export async function northbound(signal: AbortSignal) {
  const rows = await report(
    'RPT_MUTUAL_DEAL_HISTORY',
    { columns: 'TRADE_DATE,MUTUAL_TYPE,DEAL_AMT', pageSize: 130 },
    signal,
  )
  const dates: Record<string, Row> = {}
  const field: Record<string, string> = { '001': 'sh', '003': 'sz', '005': 'total' }
  for (const r of rows) {
    const d = r.TRADE_DATE.slice(0, 10),
      key = field[r.MUTUAL_TYPE]
    if (!key || r.DEAL_AMT == null) continue
    dates[d] ??= { date: d }
    dates[d][key] = r.DEAL_AMT / 100
  }
  return Object.values(dates)
    .filter((r) => [r.total, r.sh, r.sz].every(Number.isFinite))
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(-20)
}
function valuationFields(row: Row) {
  return {
    date: row.TRADE_DATE.slice(0, 10) as string,
    peTtm: row.PE_TTM ?? null,
    pe: row.PE_LAR ?? null,
    industry: row.BOARD_NAME ?? null,
    marketCap: row.TOTAL_MARKET_CAP ?? null,
  }
}
async function valuationRows(code: string) {
  return report('RPT_VALUEANALYSIS_DET', {
    pageSize: 252, filter: `(SECURITY_CODE="${code.slice(0, 6)}")`,
  })
}

async function baoValuations(code: string) {
  const start = date(Date.now() - 550 * 86400000)
  const id = code.slice(-2).toLowerCase() + '.' + code.slice(0, 6)
  return withBaoStock(async query => {
    const rows = await baoHistory(query, id,
      'date,code,close,peTTM,pbMRQ,tradestatus', start, date(), 'd')
    const number = (v: string) => v?.trim() && Number.isFinite(Number(v)) ? Number(v) : null
    return rows.filter(([, symbol, , , , traded]) => traded === '1' && symbol === id)
      .map(([day, , close, pe, pb]) => ({ TRADE_DATE: day, CLOSE_PRICE: number(close), PE_TTM: number(pe), PB_MRQ: number(pb) }))
  })
}

export async function valuation(code: string, primary = valuationRows, backup = baoValuations) {
  const days = new Map<string, Row>()
  let usedBackup = false
  const merge = (rows: Row[], supplement: boolean) => {
    for (const row of rows) {
      const day = String(row.TRADE_DATE ?? '').slice(0, 10)
      if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day > date() ||
        (row.SECURITY_CODE && row.SECURITY_CODE !== code.slice(0, 6))) continue
      const existing = days.get(day)
      if (!existing) {
        days.set(day, { ...row, TRADE_DATE: day })
        usedBackup ||= supplement
        continue
      }
      for (const field of ['CLOSE_PRICE', 'PE_TTM', 'PB_MRQ']) {
        if ((!Number.isFinite(existing[field]) || (field === 'CLOSE_PRICE' && existing[field] <= 0)) && Number.isFinite(row[field])) {
          existing[field] = row[field]
          usedBackup ||= supplement
        }
      }
    }
  }
  let failure: unknown
  try { merge(await primary(code), false) } catch (error) { failure = error }
  const hasPrimary = days.size > 0
  if (days.size < 252 || [...days.values()].some(row => !Number.isFinite(row.PE_TTM) || !Number.isFinite(row.PB_MRQ) || !(row.CLOSE_PRICE > 0))) {
    try { merge(await backup(code), true) } catch (error) { failure ??= error }
  }
  if (!days.size && failure) throw failure
  const rows = [...days.values()].sort((a, b) => b.TRADE_DATE.localeCompare(a.TRADE_DATE)).slice(0, 252)
  const latest = rows[0]
  requireValue(latest?.CLOSE_PRICE > 0, '估值数据不足', 502)
  const multiples = ['PE_TTM', 'PB_MRQ']
    .filter(key => latest[key] > 0)
    .map(key => ({
      scale: latest.CLOSE_PRICE / latest[key],
      values: rows.map(row => Number(row[key])).filter(value => Number.isFinite(value) && value > 0).sort((a, b) => a - b),
    }))
    .filter(series => series.values.length >= 60)
  const priceCutoffs = [0.25, 0.5, 0.75].map(percentile => {
    const prices = multiples.map(({ scale, values }) => {
      const index = (values.length - 1) * percentile
      const lower = Math.floor(index)
      return (values[lower] + (values[Math.ceil(index)] - values[lower]) * (index - lower)) * scale
    })
    return prices.length ? prices.reduce((sum, value) => sum + value, 0) / prices.length : null
  })
  return {
    ...valuationFields(latest),
    source: usedBackup ? (hasPrimary ? 'Eastmoney / BaoStock' : 'BaoStock') : 'Eastmoney',
    pb: latest.PB_MRQ ?? null,
    priceCutoffs,
  }
}
export async function leaders(day: string) {
  const previous = date(Date.parse(day) - 30 * 86400000)
  const rows = await report('RPT_DAILYBILLBOARD_DETAILSNEW', {
    sortColumns: 'SECURITY_CODE,TRADE_DATE',
    sortTypes: '1,-1',
    pageSize: 500,
    filter: `(TRADE_DATE<='${day}')(TRADE_DATE>='${previous}')`,
  })
  return rows
    .map((r) => ({
      code: r.SECURITY_CODE,
      name: r.SECURITY_NAME_ABBR,
      listedDate: r.TRADE_DATE.slice(0, 10),
      reason: r.EXPLANATION || '',
      changePct: r.CHANGE_RATE || 0,
      netAmount: r.BILLBOARD_NET_AMT || 0,
    }))
    .sort((a, b) => b.listedDate.localeCompare(a.listedDate) || b.netAmount - a.netAmount)
}
export const pools = {
  limitUp: ['ZT', 'fbt:asc', 'lbc'],
  limitDown: ['DT', 'fund:asc', 'days'],
  strong: ['QS', 'zdp:desc', 'cc'],
  broken: ['ZB', 'fbt:asc', 'zbc'],
}
export async function pool([kind, sort, key]: string[], day: string) {
  const query = new URLSearchParams({
    ut: '7eea3edcaed734bea9cbfc24409ed989',
    dpt: 'wz.ztzt',
    Pageindex: '0',
    pagesize: '10000',
    sort,
    date: day.replaceAll('-', ''),
  })
  const data = await json('https://push2ex.eastmoney.com/getTopic' + kind + 'Pool?' + query)
  const reasons = ['', '60日新高', '近期多次涨停', '60日新高且近期多次涨停']
  return (data.data.pool as Row[]).map((r) => ({
    code: r.c,
    name: r.n,
    industry: r.hybk || '',
    price: r.p / 1000,
    changePct: r.zdp,
    detail: kind === 'QS' ? reasons[r.cc] : String(r[key]),
  }))
}
export async function popularity() {
  const { data } = await json('https://emappdata.eastmoney.com/stockrank/getAllCurrentList', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      appId: 'appId01',
      globalId: '786e4c21-70dc-435a-93bb-38',
      marketType: '',
      pageNo: 1,
      pageSize: 100,
    }),
  })
  const codes = data.map((r: Row) => r.sc.toLowerCase())
  const quotes = await remote('https://qt.gtimg.cn/q=' + codes.join(','))
    .then((r) => r.arrayBuffer())
    .then((b) => new TextDecoder('gb18030').decode(b))
    .catch(() => '')
  const prices = new Map([...quotes.matchAll(/v_(\w+)="([^"]*)"/g)].map((m) => [m[1], m[2].split('~')]))
  return data.map(({ sc, rk }: Row) => {
    const q = prices.get(sc.toLowerCase())
    return {
      rank: rk,
      code: sc,
      name: q?.[1] ?? sc,
      price: q?.[3] ? +q[3] : null,
      changePct: q?.[32] ? +q[32] : null,
    }
  })
}
async function minuteData(code: string, signal?: AbortSignal) {
  const result = await json('https://web.ifzq.gtimg.cn/appstock/app/minute/query?code=' + code, { signal })
  return result.data[code].data
}
export async function minuteTrend(code: string, signal: AbortSignal) {
  const result = await minuteData(code, signal)
  return result.date === date().replaceAll('-', '')
    ? result.data.map((line: string) => +line.split(' ')[1])
    : []
}

type IntradayPoint = { timestamp: number; time: string; price: number; volume: number | null; averagePrice: number | null }
export const tencentVolumeMultiplier = (code: string) => (/^68[89]\d{3}\.SH$/.test(code) ? 1 : 100)

function missingMinutes(points: Map<string, IntradayPoint>, day: string) {
  const last = stamp().slice(11, 16)
  if (day !== date() || last < '09:30') return false
  for (const [first, end] of [[571, 690], [781, 900]]) {
    for (let minute = first; minute <= end; minute++) {
      const time = String(Math.floor(minute / 60)).padStart(2, '0') + ':' + String(minute % 60).padStart(2, '0')
      if (time < last && !points.has(time)) return true
    }
  }
  return !points.size
}

async function eastmoneyTrend(code: string, day: string) {
  const params = new URLSearchParams({ secid: eastmoneySecurityId(code), fields1: 'f1,f2,f3,f4,f5,f6,f7,f8',
    fields2: 'f51,f52,f53,f54,f55,f56,f57,f58', ndays: '1' })
  const { data } = await json('https://push2his.eastmoney.com/api/qt/stock/trends2/get?' + params)
  requireValue(data?.code === code.slice(0, 6) && Array.isArray(data.trends), '备用分时行情缺失', 502)
  const points = new Map<string, IntradayPoint>()
  for (const line of data.trends) {
    if (typeof line !== 'string') continue
    const [when, , close, , , lots, , average] = line.split(',')
    const [session, time] = when.split(' ')
    const timestamp = Date.parse(when.replace(' ', 'T') + ':00+08:00')
    const regular = (time >= '09:30' && time <= '11:30') || (time >= '13:00' && time <= '15:00')
    const price = Number(close)
    if (session !== day || !regular || !Number.isFinite(timestamp) || timestamp > Date.now() || !(price > 0) || !Number.isFinite(price)) continue
    points.set(time, { timestamp, time, price, volume: lots?.trim() && Number.isFinite(+lots) && +lots >= 0 ? +lots * 100 : null,
      averagePrice: Number(average) > 0 && Number.isFinite(+average) ? +average : null })
  }
  return { points, prevClose: Number(data.preClose) > 0 ? Number(data.preClose) : null }
}

export async function intraday(thscode: string) {
  const code = symbol(thscode)
  const volumeMultiplier = tencentVolumeMultiplier(thscode)
  let minutes = new Map<string, IntradayPoint>()
  let source = '腾讯财经'
  let previousClose: number | null = null
  let loadError: unknown
  const day = date()
  const add = (key: string, price: number, volume: number | null, averagePrice: number | null = null) => {
    const time = key.slice(8, 10) + ':' + key.slice(10, 12)
    const timestamp = Date.parse(day + 'T' + time + ':00+08:00')
    const valid = (time >= '09:30' && time <= '11:30') || (time >= '13:00' && time <= '15:00')
    if (valid && Number.isFinite(price) && price > 0 && timestamp <= Date.now() && key.startsWith(day.replaceAll('-', '')))
      minutes.set(time, {
        timestamp,
        time,
        price,
        volume: volume != null && Number.isFinite(volume) && volume >= 0 ? volume * volumeMultiplier : null,
        averagePrice,
      })
  }
  const line = await minuteData(code).catch(() => null)
  if (line?.date === day.replaceAll('-', '') && Array.isArray(line.data)) {
    let previousVolume = 0
    for (const point of line.data) {
      if (typeof point !== 'string') continue
      const [time, price, volumeText, amountText] = point.trim().split(/\s+/)
      const volume = Number(volumeText),
        amount = Number(amountText)
      const validVolume = Number.isFinite(volume) && volume >= 0
      // Tencent minute data supplies cumulative volume and turnover in CNY.
      const averagePrice = validVolume && volume > 0 && Number.isFinite(amount) && amount > 0
        ? amount / (volume * volumeMultiplier)
        : null
      add(line.date + time, Number(price), validVolume ? volume - previousVolume : null, averagePrice)
      if (validVolume) previousVolume = volume
    }
  }
  if (!minutes.size) {
    const rows: string[][] = await json('https://ifzq.gtimg.cn/appstock/app/kline/mkline?param=' + code + ',m1,,240')
      .then((r) => r.data[code].m1)
      .catch((error) => {
        if (!line) loadError = error
        return []
      })
    for (const row of rows ?? []) add(row[0], +row[2], +row[5])
  }
  if (missingMinutes(minutes, day) || (!minutes.size && loadError)) {
    const backup = await eastmoneyTrend(thscode, day).catch(error => { loadError ??= error; return null })
    // Pick a coherent series: Tencent cumulative volumes cannot be spliced into a different minute feed.
    if (backup && backup.points.size > minutes.size && [...minutes.keys()].every(time => backup.points.has(time))) {
      source = 'Eastmoney'
      minutes = backup.points
      previousClose = backup.prevClose
    }
  }
  if (!minutes.size && loadError && !line) throw loadError
  const points = [...minutes.values()].sort((a, b) => a.timestamp - b.timestamp)
  const actualAverage = points.some((point) => point.averagePrice != null)
  if (!actualAverage) {
    let volume = 0,
      amount = 0
    for (const point of points) {
      if (point.volume == null) continue
      volume += point.volume
      amount += point.price * point.volume
      point.averagePrice = volume > 0 ? amount / volume : null
    }
  }
  return {
    thscode,
    date: day,
    points,
    source,
    previousClose,
    averagePriceBasis: actualAverage ? 'actual' : 'estimated',
    dataTime: points.at(-1)?.time ?? null,
  }
}
export async function news(code: string, pageSize: number) {
  const param = {
    uid: '',
    keyword: code.slice(0, 6),
    type: ['cmsArticleWebOld'],
    client: 'web',
    clientType: 'web',
    clientVersion: 'curr',
    param: {
      cmsArticleWebOld: {
        searchScope: 'default',
        sort: 'time',
        pageIndex: 1,
        pageSize,
        preTag: '<em>',
        postTag: '</em>',
      },
    },
  }
  const res = await remote(
    'https://search-api-web.eastmoney.com/search/jsonp?cb=callback&param=' +
      encodeURIComponent(JSON.stringify(param)),
  )
  const s = await res.text()
  const clean = (x: string) => x.replace(/<[^>]+>/g, '').trim()
  const articles: unknown = JSON.parse(s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'))).result?.cmsArticleWebOld
  requireValue(Array.isArray(articles), '个股资讯响应格式错误', 502)
  return articles.map(
    (r: Row) => ({
      title: clean(r.title),
      summary: clean(r.content),
      publishTime: typeof r.date === 'string' ? r.date.trim() : '',
      source: r.mediaName,
      url: 'https://finance.eastmoney.com/a/' + r.code + '.html',
    }),
  )
}
export function latestFreeShareholders(code: string) {
  return cached('owners:' + code, () => loadFreeShareholders(code), 3600000)
}

export async function freeShareholdersAt(code: string, period: string): Promise<(FreeShareholder & { disclosed: string })[]> {
  const res = await json('https://emweb.securities.eastmoney.com/PC_HSF10/ShareholderResearch/PageSDLTGD?' +
    new URLSearchParams({ code: symbol(code).toUpperCase(), date: period }))
  if (res.sdltgd == null) return []
  requireValue(Array.isArray(res.sdltgd), '东方财富未返回有效流通股东数据', 502)
  return res.sdltgd.filter((r: Row) => typeof r.HOLDER_NAME === 'string' && String(r.END_DATE).slice(0,10) === period)
    .slice(0,10).map((r: Row) => ({
      date: r.END_DATE, rank: r.HOLDER_RANK, holder_name: r.HOLDER_NAME, holder_type: r.HOLDER_TYPE,
      share_type: r.SHARES_TYPE, hold_num: r.HOLD_NUM, free_holdnum_ratio: r.FREE_HOLDNUM_RATIO,
      change_num: r.HOLD_NUM_CHANGE, change_ratio: r.CHANGE_RATIO, disclosed: String(r.NOTICE_DATE ?? '').slice(0,10),
    }))
}

async function loadFreeShareholders(code: string): Promise<FreeShareholder[]> {
  const now = new Date(date())
  for (let i = 0; i < 4; i++) {
    const last = new Date(Date.UTC(now.getUTCFullYear(), (Math.floor(now.getUTCMonth() / 3) - i) * 3, 0))
    const rows = await freeShareholdersAt(code, date(+last))
    if (rows.length) return rows.map(({ disclosed: _disclosed, ...row }) => row)
  }
  return []
}
const eastmoneySecurityId = (code: string) => (code.endsWith('.SH') ? '1.' : '0.') + code.slice(0, 6)

async function eastmoneyDailyKlines(code: string, end: string, params: Record<string, string>) {
  const query = new URLSearchParams({
    secid: eastmoneySecurityId(code),
    fields1: 'f1,f2,f3,f4,f5,f6',
    klt: '101',
    fqt: '1',
    end: end.replaceAll('-', ''),
    ...params,
  })
  return (await json('https://push2his.eastmoney.com/api/qt/stock/kline/get?' + query)).data
}

export async function dailyPriceHistory(code: string, start: string, end: string, adjustment: 'forward' | 'none') {
  const data = await eastmoneyDailyKlines(code, end, { beg: start.replaceAll('-', ''), fqt: adjustment === 'forward' ? '1' : '0', fields2: 'f51,f52,f53,f54,f55,f56,f57' })
  requireValue(data?.code === code.slice(0, 6) && Array.isArray(data.klines), '东方财富日线数据缺失', 502)
  const rows = new Map<string, ResearchQuote['bars'][number]>()
  for (const line of data.klines) {
    if (typeof line !== 'string') continue
    const [day, ...fields] = line.split(',')
    if (day < start || day > end || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue
    const [open, close, high, low, volume, amount] = fields.map(value => value.trim() ? Number(value) : NaN)
    if (![open, close, high, low].every(v => Number.isFinite(v) && v > 0)) continue
    rows.set(day, { timestamp: Date.parse(day + 'T00:00:00+08:00'), date: day, open, close, high, low,
      volume: Number.isFinite(volume) && volume >= 0 ? volume * 100 : null,
      amount: Number.isFinite(amount) && amount >= 0 ? amount : null })
  }
  return [...rows.values()].sort((a, b) => a.date.localeCompare(b.date))
}

export async function strengthHistory(code: string, closingDay?: string): Promise<ResearchPriceHistory> {
  const end = closingDay ?? date()
  // The comparison date can fall in a multi-month trading suspension.
  const start = yearsBefore(end, performanceYears.at(-1)! + 1)
  const response = await eastmoneyDailyKlines(code, end, {
    beg: start.replaceAll('-', ''),
    fields2: 'f51,f52,f53,f54,f55,f56',
    lmt: '3000',
  })
  requireValue(response?.code === code.slice(0, 6) && Array.isArray(response.klines), '前复权历史日线格式无效', 502)
  const bars = new Map<string, ResearchPriceHistory['bars'][number]>()
  for (const row of response.klines) {
    if (typeof row !== 'string') continue
    const [day, , close, , , volume] = row.split(',')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || day < start || day > end || !close || !Number.isFinite(Number(close))) continue
    bars.set(day, { date: day, close: Number(close), volume: volume && Number.isFinite(Number(volume)) ? Number(volume) : null })
  }
  const sorted = [...bars.values()].sort((a, b) => a.date.localeCompare(b.date))
  const last = sorted.at(-1)
  const dataTime = closingDay && last?.date === closingDay ? await verifiedClosingTime(code, last) : ''
  return { bars: sorted, dataTime }
}

export async function holderCountPrices(code: string, dates: string[]): Promise<HolderCountClose[]> {
  const days = [...new Set(dates.filter((day) => /^\d{4}-\d{2}-\d{2}$/.test(day)))].sort()
  const end = days.at(-1)
  if (!end) return []

  // Leave room to find the last available close during a suspension.
  const start = yearsBefore(days[0], 2)
  const response = await eastmoneyDailyKlines(code, end, {
    beg: start.replaceAll('-', ''),
    fqt: '0',
    fields2: 'f51,f53',
    lmt: '10000',
  })
  requireValue(response?.code === code.slice(0, 6) && Array.isArray(response.klines), '未复权历史收盘价格式无效', 502)
  const bars = (response.klines as unknown[]).flatMap((row) => {
    if (typeof row !== 'string') return []
    const [day, rawClose] = row.split(',')
    const close = Number(rawClose)
    return /^\d{4}-\d{2}-\d{2}$/.test(day) && day >= start && day <= end && Number.isFinite(close) && close > 0
      ? [{ date: day, close }] : []
  }).sort((a, b) => a.date.localeCompare(b.date))

  const last = bars.at(-1)
  const today = date()
  if (last?.date === today) {
    const closed = stamp() >= today + ' 15:00:00' && await verifiedClosingTime(code, last) >= today + ' 15:00:00'
    if (!closed) bars.pop()
  }
  let next = 0
  return days.flatMap((asOf) => {
    while (next < bars.length && bars[next].date <= asOf) next++
    const bar = bars[next - 1]
    return bar ? [{ date: asOf, tradingDate: bar.date, close: bar.close }] : []
  })
}

async function verifiedClosingTime(code: string, last: { date: string; close: number }) {
  const query = new URLSearchParams({ secid: eastmoneySecurityId(code), fields: 'f43,f57,f59,f86' })
  const quote = (await json('https://push2.eastmoney.com/api/qt/stock/get?' + query).catch(() => null))?.data
  if (quote?.f57 !== code.slice(0, 6) || !Number.isInteger(quote.f59) || quote.f59 < 0 || quote.f59 > 6 ||
      !Number.isSafeInteger(quote.f86) || Math.round(last.close * 10 ** quote.f59) !== quote.f43) return ''
  const dataTime = stamp(quote.f86 * 1000)
  return dataTime.slice(0, 10) === last.date ? dataTime : ''
}
