import type { DividendEvent } from './research.js'

export function implementedDividends(events: readonly DividendEvent[], asOf: string) {
  const seen = new Set<string>()
  return events.filter((event) => {
    const { cashPerShare, exDividendDate, reportPeriod } = event
    if (!/^\d{4}-\d{2}-\d{2}$/.test(exDividendDate) || exDividendDate > asOf || cashPerShare === 0) return false
    const key = [reportPeriod, exDividendDate, cashPerShare].join(':')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function cashDividendTotal(dividends: readonly DividendEvent[]) {
  if (dividends.some(({ estimatedCashTotal }) => estimatedCashTotal == null)) return null
  return dividends.reduce((sum, event) => sum + event.estimatedCashTotal!, 0)
}
