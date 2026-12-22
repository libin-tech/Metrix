import { createConnection } from 'node:net'
import { crc32, inflateSync } from 'node:zlib'
import { beginExternal } from '../external.js'
import { date, Problem, requireValue } from '../core.js'
import { jitter } from '../sourceRetry.js'

let blockedUntil = 0
let failures = 0
export function pauseBaoStock(until: number) {
  blockedUntil = Math.max(blockedUntil, until)
}
export const baoStockPausedUntil = () => blockedUntil
export const baoStockAvailable = () => Date.now() >= blockedUntil
function checkAvailable() {
  if (!baoStockAvailable()) throw new Problem('BaoStock 数据源暂不可用，已暂停请求', 503, blockedUntil)
}

// BaoStock frames have a fixed 21-byte header. Only history replies are compressed.
export async function withBaoStock<T>(work: (query: (type: string, args: string[]) => Promise<string[][]>) => Promise<T>) {
  checkAvailable()
  const socket = createConnection({ host: 'public-api.baostock.com', port: 10030, family: 4 })
  const div = '\x01',
    end = '<![CDATA[]]>\n'
  const exchange = async (type: string, args: string[]): Promise<string[][]> => {
    checkAvailable()
    const data = args.join(div),
      message = ['00.9.30', type, data.length.toString().padStart(10, '0')].join(div) + data
    let bytes = Buffer.alloc(0)
    const result = await new Promise<Buffer>((resolve, reject) => {
      const timer = setTimeout(() => finish(new Error('timeout')), type === '98' ? 45000 : 12000)
      function finish(e?: Error) {
        clearTimeout(timer)
        socket.off('data', next)
        socket.off('error', finish)
        socket.off('close', closed)
        if (e) reject(e)
        else resolve(bytes)
      }
      function closed() {
        finish(new Error('BaoStock connection closed'))
      }
      function next(chunk: Buffer) {
        bytes = Buffer.concat([bytes, chunk])
        if (bytes.length > 2000000) return finish(new Error('oversized frame'))
        if (bytes.subarray(-end.length).toString() === end) finish()
      }
      socket.once('error', finish)
      socket.once('close', closed)
      socket.on('data', next)
      socket.write(message + div + crc32(message) + '\n')
    })
    const [, kind, length] = result.subarray(0, 21).toString().split(div)
    const compressed = kind === '96' || kind === '99'
    const body = compressed ? result.subarray(21, 21 + Number(length)) : result.subarray(21, -Buffer.byteLength(end))
    const fields = (compressed ? inflateSync(body, { maxOutputLength: 8000000 }) : body)
      .toString()
      .split(div)
    if (fields[0] === '10001011') pauseBaoStock(Date.now() + 86400000 + jitter(30_000))
    checkAvailable()
    requireValue(fields[0] === '0', 'BaoStock 查询失败', 502)
    const records = fields[kind === '99' ? 4 : 6]
    return records ? JSON.parse(records).record : []
  }
  const query = async (type: string, args: string[]) => {
    const finish = beginExternal('TCP', 'public-api.baostock.com:10030/' + args[0])
    try {
      const data = await exchange(type, args)
      finish(null)
      return data
    } catch (error) {
      finish(null, 'BaoStock 查询失败')
      if (baoStockAvailable()) {
        const delay = Math.min(30 * 60_000, 60_000 * 2 ** Math.min(failures++, 5))
        pauseBaoStock(Date.now() + jitter(delay))
      }
      throw error
    }
  }
  try {
    await query('00', ['login', 'anonymous', '123456', '0'])
    const result = await work(query)
    await query('02', ['logout', 'anonymous', new Date().toISOString().replace(/\D/g, '').slice(0, 14)]).catch(() => undefined)
    if (baoStockAvailable()) failures = 0
    return result
  } finally {
    socket.destroy()
  }
}

export function baoMarketDay(day: string) {
  return withBaoStock(query => query('98', ['query_daily_history_k_AStock', 'anonymous', day]))
}

async function readTradingCalendar(query: (type: string, args: string[]) => Promise<string[][]>, start: string, today: string) {
  const calendarQuery = (end: string) => query('33', ['query_trade_dates', 'anonymous', '1', '2000', start, end])
  const calendar = await calendarQuery(date(Date.parse(today) + 31 * 86400000)).catch(() => calendarQuery(today))
  const trading = calendar.filter(([day, v]) => day <= today && v === '1').map(r => r[0])
  const futureTrading = calendar.filter(([day, v]) => day > today && v === '1').map(r => r[0])
  const through = calendar.map(([day]) => day).sort().at(-1)
  requireValue(through && through >= today && trading.length, '交易日历不完整', 502)
  return { trading, day: today, futureTrading, through }
}

export function tradeCalendar() {
  return withBaoStock(query => readTradingCalendar(query, date(Date.now() - 180 * 86400000), date()))
}

export async function turnoverHistory() {
  return withBaoStock(async (query) => {
    const id = 'anonymous',
      start = date(Date.now() - 180 * 86400000),
      today = date()
    const calendar = await readTradingCalendar(query, start, today)
    const history = async (code: string) =>
      new Map(
        (
          await query('95', [
            'query_history_k_data_plus',
            id,
            '1',
            '2000',
            code,
            'date,volume,amount',
            start,
            date(Date.now() - 86400000),
            'd',
            '3',
          ])
        ).map(([day, v, a]) => [day, [+v, +a]]),
      )
    const sh = await history('sh.000001'),
      sz = await history('sz.399001')
    const rows = calendar.trading
      .filter((day) => day < today)
      .slice(-60)
      .map((day) => {
        const a = sh.get(day),
          b = sz.get(day)
        requireValue(a && b && [...a, ...b].every((v) => v > 0), '成交量额不完整', 502)
        return { date: day, volume: Math.round(a[0] + b[0]), amount: Math.round(a[1] + b[1]) }
      })
    requireValue(rows.length === 60, '成交历史不完整', 502)
    return { ...calendar, rows }
  })
}

export async function baoHistory(
  query: (type: string, args: string[]) => Promise<string[][]>,
  code: string, fields: string, start: string, end: string, frequency: 'd' | '5', adjust: '1' | '3' = '3',
) {
  const rows: string[][] = []
  for (let page = 1; page <= 200; page++) {
    const result = await query('95', [
      'query_history_k_data_plus', 'anonymous', String(page), '2000', code, fields, start, end, frequency, adjust,
    ])
    rows.push(...result)
    if (result.length < 2000) return rows
  }
  throw new Error('BaoStock 分页超限')
}

export async function baoStockBasics() {
  return withBaoStock(async (query) => {
    const rows: string[][] = []
    for (let page = 1; page <= 40; page++) {
      const items = await query('45', ['query_stock_basic','anonymous',String(page),'2000','',''])
      rows.push(...items)
      if (items.length < 2000) return rows
    }
    throw new Error('BaoStock 标的分页超限')
  })
}

export async function baoStockIndustryAt(day:string) {
  return withBaoStock(async query=>{
    const rows:string[][]=[]
    for(let page=1;page<=40;page++) {
      const items=await query('59',['query_stock_industry','anonymous',String(page),'2000','',day])
      rows.push(...items)
      if(items.length<2000) return rows
    }
    throw new Error('BaoStock 行业分页超限')
  })
}
