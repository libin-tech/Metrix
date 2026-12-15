import { date, remote, requireValue, type Row } from '../core.js'
import { symbol } from './fuyao.js'
import { LRUCache } from 'lru-cache'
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
async function report(reportName: string, params: Row, signal?: AbortSignal): Promise<Row[]> {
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
    const { result } = await json('https://datacenter-web.eastmoney.com/api/data/v1/get?' + query, { signal })
    requireValue(Array.isArray(result?.data), '东方财富未返回有效数据', 502)
    rows.push(...result.data)
    if (!params.filter || page >= result.pages || reportName !== 'RPT_DAILYBILLBOARD_DETAILSNEW') return rows
  }
  throw Error('Too many pages')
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
export async function valuation(code: string) {
  const rows = await report('RPT_VALUEANALYSIS_DET', {
    pageSize: 252,
    filter: '(SECURITY_CODE="' + code.slice(0, 6) + '")',
  })
  const latest = rows[0]
  requireValue(latest?.CLOSE_PRICE > 0, '估值数据不足', 502)
  const priceCutoffs = [0.25, 0.5, 0.75].map((p) => {
    const prices = ['PE_TTM', 'PB_MRQ']
      .filter((k) => latest[k] > 0)
      .map((k) => {
        const values = rows
          .map((r) => r[k])
          .filter((v) => v > 0)
          .sort((a, b) => a - b)
        const i = (values.length - 1) * p,
          lo = Math.floor(i)
        return (
          ((values[lo] + (values[Math.ceil(i)] - values[lo]) * (i - lo)) * latest.CLOSE_PRICE) / latest[k]
        )
      })
    return prices.length ? prices.reduce((s, v) => s + v, 0) / prices.length : null
  })
  return {
    date: latest.TRADE_DATE.slice(0, 10),
    peTtm: latest.PE_TTM,
    pb: latest.PB_MRQ,
    marketCap: latest.TOTAL_MARKET_CAP,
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
export async function intraday(thscode: string) {
  const code = symbol(thscode)
  const minutes: Map<string, Row> = new Map()
  const rows: string[][] = await json(
    'https://ifzq.gtimg.cn/appstock/app/kline/mkline?param=' + code + ',m1,,240',
  )
    .then((r) => r.data[code].m1)
    .catch(() => [])
  const day = date()
  const add = (key: string, price: number, volume: number) => {
    const time = key.slice(8, 10) + ':' + key.slice(10, 12)
    const timestamp = Date.parse(day + 'T' + time + ':00+08:00')
    const valid = (time >= '09:30' && time <= '11:30') || (time >= '13:00' && time <= '15:00')
    if (valid && price > 0 && timestamp <= Date.now() && key.startsWith(day.replaceAll('-', '')))
      minutes.set(time, { timestamp, time, price, volume: volume * 100 })
  }
  for (const row of rows ?? []) add(row[0], +row[2], +row[5])
  if (!minutes.size) {
    const line = await minuteData(code)
    let previous = 0
    for (const point of line.data) {
      const [time, price, volume] = point.split(' ')
      add(line.date + time, +price, volume - previous)
      previous = +volume
    }
  }
  const points = [...minutes.values()].sort((a, b) => a.timestamp - b.timestamp)
  return { thscode, date: day, points, source: '腾讯财经', dataTime: points.at(-1)?.time ?? null }
}
export async function news(code: string) {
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
        sort: 'default',
        pageIndex: 1,
        pageSize: 10,
        preTag: '<em>',
        postTag: '</em>',
      },
    },
  }
  const res = await remote(
    'https://search-api-web.eastmoney.com/search/jsonp?cb=callback&param=' +
      encodeURIComponent(JSON.stringify(param)),
  )
  const s = await res.text(),
    clean = (x: string) => x.replace(/<[^>]+>/g, '').trim()
  return JSON.parse(s.slice(s.indexOf('(') + 1, s.lastIndexOf(')'))).result.cmsArticleWebOld.map(
    (r: Row) => ({
      title: clean(r.title),
      summary: clean(r.content),
      publishTime: r.date,
      source: r.mediaName,
      url: 'https://finance.eastmoney.com/a/' + r.code + '.html',
    }),
  )
}
export async function holders(code: string) {
  const sym = symbol(code).toUpperCase()
  const now = new Date(date())
  for (let i = 0; i < 4; i++) {
    const last = new Date(Date.UTC(now.getUTCFullYear(), Math.floor(now.getUTCMonth() / 3) * 3 - i, 0))
    const res = await json(
      'https://emweb.securities.eastmoney.com/PC_HSF10/ShareholderResearch/PageSDLTGD?code=' +
        sym +
        '&date=' +
        date(+last),
    )
    if (res.sdltgd?.length)
      return res.sdltgd.map((r: Row) => ({
        date: r.END_DATE,
        rank: r.HOLDER_RANK,
        holder_name: r.HOLDER_NAME,
        holder_type: r.HOLDER_TYPE,
        share_type: r.SHARES_TYPE,
        hold_num: r.HOLD_NUM,
        free_holdnum_ratio: r.FREE_HOLDNUM_RATIO,
        change_num: r.HOLD_NUM_CHANGE,
        change_ratio: r.CHANGE_RATIO,
      }))
  }
  return []
}
export async function distribution(code: string) {
  const query = new URLSearchParams({
    secid: (code.endsWith('.SH') ? '1.' : '0.') + code.slice(0, 6),
    fields1: 'f1,f2,f3,f4,f5,f6',
    fields2: 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61',
    klt: '101',
    fqt: '1',
    end: date().replaceAll('-', ''),
    lmt: '210',
  })
  const rows: string[] = (await json('https://push2his.eastmoney.com/api/qt/stock/kline/get?' + query)).data
    .klines
  requireValue(
    rows?.length && rows.every((row) => Number.isFinite(Number(row.split(',')[10]))),
    '缺少换手率',
    502,
  )
  return chip(rows)
}
const fmt = (v: number) => +v.toFixed(2)
export function chip(rows: string[]) {
  const bars = rows.map((x) => x.split(',').map(Number))
  const min = Math.min(...bars.map((x) => x[4])),
    max = Math.max(...bars.map((x) => x[3])),
    step = Math.max(0.01, (max - min) / 149)
  const x = new Float64Array(150)
  for (const [, open, close, h, l, , , , , , rate] of bars) {
    const avg = (open + close + h + l) / 4,
      w = Math.min(1, rate / 100 || 0)
    for (let j = 0; j < 150; j++) x[j] *= 1 - w
    if (h === l) {
      x[Math.floor((avg - min) / step)] += (149 * w) / 2
      continue
    }
    for (let j = Math.ceil((l - min) / step); j <= Math.floor((h - min) / step); j++) {
      const p = min + j * step,
        base = p <= avg ? l : h
      const tri = Math.abs(avg - base) < 1e-8 ? 1 : (p - base) / (avg - base)
      x[j] += tri * (2 / (h - l)) * w
    }
  }
  const weights = x.map((v) => +v.toPrecision(12)),
    total = weights.reduce((s, v) => s + v, 0)
  const quantile = (p: number) => {
    let sum = 0
    for (let j = 0; j < 150; j++) {
      sum += weights[j]
      if (sum > total * p) return min + j * step
    }
    return 0
  }
  const win = total
    ? weights.reduce((s, v, i) => s + (min + i * step <= bars.at(-1)![2] ? v : 0), 0) / total
    : 0
  const record: Record<string, number | string> = {
    date: rows.at(-1)!.split(',')[0],
    avg_cost: fmt(quantile(0.5)),
    profit_ratio: fmt(win * 100),
    loss_ratio: fmt((1 - win) * 100),
  }
  for (const n of [70, 90]) {
    const a = quantile((1 - n / 100) / 2),
      b = quantile((1 + n / 100) / 2)
    record['cost_' + n + '_low'] = fmt(a)
    record['cost_' + n + '_high'] = fmt(b)
    record['concentration_' + n] = a + b === 0 ? 0 : (b - a) / (a + b)
  }
  return record
}
