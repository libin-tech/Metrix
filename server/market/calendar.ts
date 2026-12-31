import { remote, requireValue, type Row } from '../core.js'

export const calendarThrough = (calendar?: Row): string | undefined =>
  Array.isArray(calendar?.trading) ? calendar.through ?? calendar.day : undefined

export const tradingDays = (calendar?: Row) =>
  new Set<string>([...(calendar?.trading ?? []), ...(calendar?.futureTrading ?? [])])

const dayMs = 86400000
const dayAt = (ms: number) => new Date(ms).toISOString().slice(0, 10)

async function exchangeMonth(month: string) {
  const query = 'https://www.szse.cn/api/report/exchange/onepersistenthour/monthList?month=' + month
  const response = await remote(query, {}, 5)
  const { data } = await response.json() as { data?: Row[] }
  requireValue(Array.isArray(data), '深交所交易日历缺失', 502)
  return data.map(row => [row.jyrq, row.jybz] as string[])
}

export async function completeCalendar(start: string, today: string, end: string, primary: string[][], monthCalendar = exchangeMonth) {
  const sessions = new Map<string, string>()
  const add = (rows: string[][], month?: string) => {
    for (const [day, flag] of rows) {
      if ((flag === '0' || flag === '1') && day >= start && day <= end &&
        (!month || day.startsWith(month + '-')) && !sessions.has(day)) sessions.set(day, flag)
    }
  }
  add(primary)
  const days: string[] = []
  for (let ms = Date.parse(start); ms <= Date.parse(end); ms += dayMs) days.push(dayAt(ms))
  const months = new Set(days.filter(day => !sessions.has(day)).map(day => day.slice(0, 7)))
  for (const month of months) add(await monthCalendar(month).catch(() => []), month)
  const gap = days.findIndex(day => !sessions.has(day))
  const confirmed = gap < 0 ? days : days.slice(0, gap)
  const through = confirmed.at(-1)
  requireValue(through && through >= today, '交易日历不完整，待数据源恢复', 502)
  const open = confirmed.filter(day => sessions.get(day) === '1')
  return { day: today, trading: open.filter(day => day <= today), futureTrading: open.filter(day => day > today), through }
}
