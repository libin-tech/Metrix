import { defaultStrategy, type BacktestParams } from '../../../shared/quant.ts'
export const fmt = (value: unknown, digits = 2) =>
  value == null || value === ''
    ? '—'
    : typeof value === 'number'
      ? value.toLocaleString(undefined, { maximumFractionDigits: digits })
      : String(value)
export const today = () => new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10)
export const yearsAgo = (years: number) => {
  const value = new Date(today())
  value.setUTCFullYear(value.getUTCFullYear() - years)
  return value.toISOString().slice(0, 10)
}
export const csv = (name: string, headers: string[], rows: unknown[][]) => {
  const cell = (value: unknown) => {
    const raw = value == null ? '' : String(value)
    const safe = /^[=+\-@\t\r]/.test(raw) && !Number.isFinite(Number(raw)) ? "'" + raw : raw
    return '"' + safe.replaceAll('"', '""') + '"'
  }
  const text = '\ufeff' + [headers, ...rows].map((row) => row.map(cell).join(',')).join('\r\n')
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = name + '.csv'
  link.click()
  URL.revokeObjectURL(url)
}
export const stockCodes = (input: string) =>
  input
    .split(/[，,\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)

export const defaultBacktest = (strategy = defaultStrategy(), years = 1): BacktestParams => ({
  strategy,
  start: yearsAgo(years),
  end: today(),
  initialCash: 100000,
  benchmark: '000300.SH',
  rebalanceDays: 5,
  holdingDays: 20,
  maxPositions: 10,
  allocation: 'equal',
  commission: 0.03,
  stampDuty: 0.05,
  slippage: 0.1,
  stopLoss: 0,
  takeProfit: 0,
  maxWeight: 20,
})
