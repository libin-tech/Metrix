import type { ChatDataset, ChatSource, ChatStock } from '../../shared/chat.js'
import type { Row } from '../core.js'
export type Snapshot = Pick<ChatSource, 'asOf' | 'facts' | 'warning' | 'datasets' | 'collectedAt'>
export const format = (n: number | null | undefined, unit = '') =>
  n == null || !Number.isFinite(n) ? '—' : Number(n.toFixed(2)) + unit
export const money = (n: number | null | undefined) => format(n, ' CNY')

export function columns(rows: Row[], keys: string[]) {
  return {
    dates: rows.map((row) => row.date as string),
    series: Object.fromEntries(
      keys.map((key) => [key, rows.map((row) => (Number.isFinite(row[key]) ? (row[key] as number) : null))]),
    ),
  }
}
export function dataset(stock: ChatStock, rows: Row[], keys: string[]): ChatDataset {
  const { dates, series } = columns(rows, keys)
  return {
    ...stock,
    asOf: dates.at(-1)!,
    dates,
    series,
    metrics: Object.fromEntries(keys.map((key) => [key, series[key].at(-1) ?? null])),
  }
}
