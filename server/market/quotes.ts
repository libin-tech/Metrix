import { date, marketPeriod, remote, requireValue, stamp, type Row } from '../core.js'
import { symbol, type Data } from './fuyao.js'
import { cached, tencentVolumeMultiplier } from './sources.js'

type Quote = { row: Row; timestamp: number; source: string }
const positiveFields = new Set(['last_price', 'prev_price', 'open_price', 'high_price', 'low_price'])
const valid = (field: string, value: unknown) =>
  typeof value === 'number' && Number.isFinite(value) && (!positiveFields.has(field) || value > 0)
const numeric = (value?: string) => value?.trim() && Number.isFinite(Number(value)) ? Number(value) : null

async function tencentQuotes(codes: string[]) {
  const wanted = new Map(codes.map(code => [symbol(code), code]))
  const symbols = [...wanted.keys()].sort().join(',')
  const body = await cached('tencent-quotes:' + marketPeriod() + ':' + symbols, async () => {
    const response = await remote('https://qt.gtimg.cn/q=' + symbols, {}, 5)
    return new TextDecoder('gb18030').decode(await response.arrayBuffer())
  }, 10000)
  const result = new Map<string, Quote>()
  for (const [, key, payload] of body.matchAll(/v_(\w+)="([^"]*)"/g)) {
    const code = wanted.get(key)
    const fields = payload.split('~')
    if (!code || fields[2] !== code.slice(0, 6)) continue
    const clock = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(fields[30] ?? '')
    if (!clock) continue
    const [, year, month, day, hour, minute, second] = clock
    const asOf = year + '-' + month + '-' + day + ' ' + hour + ':' + minute + ':' + second
    const timestamp = Date.parse(asOf.replace(' ', 'T') + '+08:00')
    if (!Number.isFinite(timestamp) || stamp(timestamp) !== asOf || timestamp > Date.now() + 60000) continue
    const volume = numeric(fields[36])
    const row = {
      thscode: code, last_price: numeric(fields[3]), prev_price: numeric(fields[4]), open_price: numeric(fields[5]),
      high_price: numeric(fields[33]), low_price: numeric(fields[34]), price_change: numeric(fields[31]),
      price_change_ratio_pct: numeric(fields[32]), volume: volume == null ? null : volume * tencentVolumeMultiplier(code),
      turnover: numeric(fields[35]?.split('/')[2]),
    }
    if (valid('last_price', row.last_price)) result.set(code, { row, timestamp, source: 'Tencent' })
  }
  return result
}

export async function selectedQuotes(codes: string[], load: () => Promise<Data>, fields: string[]) {
  const result = new Map<string, Quote>()
  if (!codes.length) return result
  const requested = new Set(codes)
  const missing = (quote?: Quote) => fields.filter(field => !valid(field, quote?.row[field]))
  let primaryError: unknown
  let primaryDay: string | undefined
  try {
    const data = await load()
    requireValue(Number.isFinite(data.timestamp), '报价时间缺失', 502)
    primaryDay = date(data.timestamp)
    for (const row of data.item) {
      if (requested.has(row.thscode) && valid('last_price', row.last_price))
        result.set(row.thscode, { row, timestamp: data.timestamp, source: '同花顺 Fuyao' })
    }
  } catch (error) {
    primaryError = error
  }
  const gaps = [...requested].filter(code => missing(result.get(code)).length)
  for (let index = 0; index < gaps.length; index += 100) {
    const backup = await tencentQuotes(gaps.slice(index, index + 100)).catch(() => new Map<string, Quote>())
    for (const [code, quote] of backup) {
      const current = result.get(code)
      if (primaryDay && date(quote.timestamp) !== primaryDay) continue
      if (!current) {
        result.set(code, quote)
        continue
      }
      // Only the open and previous close are invariant across snapshots of one session.
      const fill = missing(current).filter(field => valid(field, quote.row[field]) &&
        (quote.timestamp === current.timestamp || field === 'prev_price' || field === 'open_price'))
      const values = Object.fromEntries(fill.map(field => [field, quote.row[field]]))
      if (fill.length) result.set(code, { ...current, source: '同花顺 Fuyao / Tencent', row: { ...current.row, ...values } })
      const remaining = missing(result.get(code))
      if (remaining.length && quote.timestamp >= current.timestamp && !missing(quote).length) result.set(code, quote)
    }
  }
  if (!result.size && primaryError) throw primaryError
  return result
}
