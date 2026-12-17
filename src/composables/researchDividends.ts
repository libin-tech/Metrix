import { equityFundingKinds, type DividendEvent, type EquityFundingRecord, type ValuationPoint } from '../../shared/research'
import { yearsBefore } from '../../shared/technical'
import { ratio } from './researchCharts'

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

export function dividendPayouts(dividends: readonly DividendEvent[]) {
  const periods = new Map<string, DividendEvent[]>()
  for (const entry of dividends) {
    if (!entry.reportPeriod) continue
    const group = periods.get(entry.reportPeriod)
    if (group) group.push(entry)
    else periods.set(entry.reportPeriod, [entry])
  }
  return [...periods.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([period, events]) => {
    const eps = events[0].basicEps
    const basicEps = events.every((event) => event.basicEps === eps) ? eps : null
    const cashPerShare = events.every((event) => event.cashPerShare != null)
      ? events.reduce((sum, event) => sum + event.cashPerShare!, 0) : null
    return { period, cashPerShare, basicEps, payout: ratio(cashPerShare, basicEps) }
  })
}

export function dividendYields(dividends: readonly DividendEvent[], valuation: readonly ValuationPoint[]) {
  return valuation.map(({ date, marketCap }) => {
    const priorYear = String(Number(date.slice(0, 4)) - 1)
    const cutoff = yearsBefore(date, 1)
    const annualCash = cashDividendTotal(dividends.filter((event) => event.exDividendDate.startsWith(priorYear + '-')))
    const trailingCash = cashDividendTotal(dividends.filter((event) => event.exDividendDate > cutoff && event.exDividendDate <= date))
    return { date, marketCap, annualCash, trailingCash, annualYield: ratio(annualCash, marketCap), trailingYield: ratio(trailingCash, marketCap) }
  })
}

export function dividendFunding(dividends: readonly DividendEvent[], records: readonly EquityFundingRecord[]) {
  const byKind = equityFundingKinds.map((kind) => {
    const entries = records.filter((record) => record.kind === kind)
    const known = entries.flatMap(({ netProceeds }) => netProceeds == null ? [] : [netProceeds])
    const amount = entries.length && !known.length ? null : known.reduce((sum, value) => sum + value, 0)
    return { kind, amount }
  })
  const funding = byKind.reduce((sum, { amount }) => sum + (amount ?? 0), 0)
  const distributed = cashDividendTotal(dividends)
  return { byKind, funding, distributed, percentage: ratio(distributed, funding) }
}
