import assert from 'node:assert/strict'
import test from 'node:test'
import type { DividendEvent, ValuationPoint } from '../../shared/research.ts'
import { cashDividendTotal, dividendFunding, dividendPayouts, dividendYields, implementedDividends } from './researchDividends.ts'

function event(exDividendDate: string, reportPeriod: string, cashPerShare = .75): DividendEvent {
  return {
    id: exDividendDate, date: exDividendDate, title: reportPeriod, reportPeriod, exDividendDate,
    cashPerShare, basicEps: 2.5, estimatedCashTotal: cashPerShare * 100_000_000,
  }
}

function value(date: string, marketCap = 2_500_000_000): ValuationPoint {
  return { date, marketCap, peTtm: null, pe: null, pb: null, pcf: null }
}

test('dividend yield separates prior calendar year from the latest twelve months and preserves a genuine zero', () => {
  const paid = event('2025-05-26', '2024-12-31')
  const futurePayment = event('2026-06-26', '2025-12-31', 1)
  const proposal = event('', '2025-12-31', 3)
  const dividends = implementedDividends([paid, { ...paid, id: 'duplicate' }, futurePayment, proposal], '2026-06-26')
  assert.equal(dividends.length, 2)
  const points = dividendYields(dividends, [
    value('2026-05-25'), value('2026-05-26'), value('2026-06-26'), value('2026-06-29', 0),
  ])
  assert.deepEqual(points.map(({ annualYield, trailingYield }) => [annualYield, trailingYield]), [
    [3, 3], [3, 0], [3, 4], [null, null],
  ])
  assert.equal(implementedDividends([futurePayment], '2026-06-25').length, 0)
  const [missing] = dividendYields([{ ...paid, estimatedCashTotal: null }], [value('2026-05-25')])
  assert.equal(missing.annualYield, null)
  assert.equal(missing.trailingYield, null)
})

test('payout uses the report period and adds declared per-share amounts before dividing by EPS', () => {
  const annual = event('2026-06-26', '2025-12-31')
  const extra = event('2026-07-01', '2025-12-31', .25)
  const interim = { ...event('2026-01-16', '2025-06-30'), basicEps: 0 }
  const dividends = implementedDividends([interim, annual, extra, event('2026-07-02', '2025-12-31', 0)], '2026-07-10')
  assert.deepEqual(dividendPayouts(dividends), [
    { period: '2025-06-30', cashPerShare: .75, basicEps: 0, payout: null },
    { period: '2025-12-31', cashPerShare: 1, basicEps: 2.5, payout: 40 },
  ])
  assert.equal(cashDividendTotal(dividends), 175_000_000)
})

test('dividends to equity proceeds uses confirmed net amounts and does not divide by zero', () => {
  const paid = event('2026-06-26', '2025-12-31', 1.5)
  const common = { date: '2025-01-01', noticeDate: '2024-12-30', listingDate: '', issuePrice: null, issueShares: null }
  const totals = dividendFunding([paid], [
    { ...common, kind: 'fundingIpo', netProceeds: 60_000_000 },
    { ...common, kind: 'fundingAdditional', netProceeds: null },
    { ...common, kind: 'fundingRights', netProceeds: 40_000_000 },
  ])
  assert.equal(totals.funding, 100_000_000)
  assert.equal(totals.percentage, 150)
  assert.deepEqual(totals.byKind.map(({ amount }) => amount), [60_000_000, null, 40_000_000])
  assert.equal(dividendFunding([paid], []).percentage, null)
})
