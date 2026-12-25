import { valuationBand, transmission } from './researchEvidence.js'
import { above, below, researchBalance } from './researchBalance.js'
import type { Citation } from './researchBrief.js'
import { financialTypes, type IndustryAnalysis, type Method } from './researchModels.js'
import { offsetFinancialPeriod } from './financialPeriods.js'
import type { Values } from './financialDiagnosis.js'

const select = (rules: [boolean, string][], fallback: string) => rules.find(([match]) => match)?.[1] ?? fallback
const offsets: Record<string, string[]> = {
  demandRisk: ['revenue', 'profit', 'grossMargin'],
  earningsRisk: ['profit', 'adjustedProfit', 'grossMargin', 'roe', 'netInterestMargin', 'newBusinessValue'],
  conversionRisk: ['cashFlow', 'freeCash', 'cashRatio'],
  repaymentRisk: ['coverage', 'interestCover', 'cashFlow'],
  creditRiskGroup: ['badLoans', 'provisionCoverage', 'coreCapital'],
  capitalRisk: ['riskCoverage', 'liquidityCoverage', 'coreCapital', 'netCapital'],
  investmentRisk: ['investmentReturn'],
  valuationRisk: ['profit', 'adjustedProfit', 'roe'],
}
const drivers: Record<string, string[]> = {
  bank: ['netInterestMargin', 'badLoans', 'provisionCoverage', 'coreCapital'],
  broker: ['netCapital', 'riskCoverage', 'liquidityCoverage'],
  insurance: ['newBusinessValue', 'newBusinessMargin', 'investmentReturn'],
  otherFinance: ['roe', 'netMargin'],
}
function lossReview(v: Values, p: Values, older: Values, industrial: boolean, stress: boolean) {
  if (!below(v.profit, 0)) return []
  const persistent =
    below(p.profit, 0) && below(older.profit, 0) && below(v.adjustedProfit, 0) && below(p.adjustedProfit, 0)
  const hypotheses = [
    stress && 'solvencyWatch',
    persistent && 'structuralWatch',
    industrial &&
      above(v.revenueGrowth, 0) &&
      above(v.grossMargin, 0) &&
      (above(v.rdRate, p.rdRate) || above(v.capexRate, p.capexRate)) &&
      'expansionWatch',
    industrial &&
      above(p.profit, 0) &&
      below(v.grossMargin, p.grossMargin) &&
      below(v.revenueGrowth, 0) &&
      'cycleWatch',
  ].filter((x): x is string => !!x)
  return hypotheses.length ? hypotheses : ['lossUnclear']
}
export function assessResearch(
  items: Citation[],
  industry: IndustryAnalysis,
  method: Method,
  conflicted = false,
) {
  const { type, date, current: s, prior: t, priorDate } = industry
  const industrial = !financialTypes.includes(type)
  const lookup = (period: string, source = 'cumulative') =>
    items.find((e) => e.source === source && e.date === period)?.values ?? {}
  const v = lookup(date),
    p = lookup(priorDate),
    older = lookup(offsetFinancialPeriod(date, -8))
  const quarter = (period: string) =>
    items.find((e) => e.source === 'quarter' && e.date === period)?.values ?? {}
  const priorQuarter = offsetFinancialPeriod(date, -1)
  const q = quarter(date),
    last = quarter(priorQuarter)
  const balance = researchBalance(v, p, q, industry, lookup(date, 'ttm'), lookup(priorDate, 'ttm'))
  const loss = below(v.profit, 0)
  const falling = below(v.profit, p.profit)
  const improving = above(v.profit, p.profit)
  const growth = above(v.revenue, p.revenue)
  const fallingSales = below(v.revenue, p.revenue)
  const cashWeak = industrial && below(v.cashFlow, 0)
  const cashDrag = industrial && below(v.cashFlow, p.cashFlow)
  const debt = industrial && below(v.coverage, 1)
  const severe = industrial && below(v.coverage, 0.5) && (cashWeak || below(v.interestCover, 1))
  const credit =
    type === 'bank' && (above(s.badLoans, t.badLoans) || below(s.provisionCoverage, t.provisionCoverage))
  const buffers =
    type === 'broker' &&
    (below(s.riskCoverage, t.riskCoverage) || below(s.liquidityCoverage, t.liquidityCoverage))
  const underwriting =
    type === 'insurance' &&
    (below(s.newBusinessValue, t.newBusinessValue) || below(s.newBusinessMargin, t.newBusinessMargin))
  const risks: { group: string; metrics: string[]; material: boolean }[] = []
  const record = (group: string, metrics: string[], material: boolean) => {
    if (metrics.length) risks.push({ group, metrics, material })
  }
  const signs = (criteria: Record<string, boolean>) => Object.keys(criteria).filter((k) => criteria[k])
  record('demandRisk', fallingSales ? ['revenue'] : [], false)
  const earningsDrop = falling && (loss || below(v.profitGrowth, -10))
  record(
    'earningsRisk',
    signs({
      profit: loss || falling,
      adjustedProfit: below(v.adjustedProfit, p.adjustedProfit) || below(v.adjustedProfit, 0),
      grossMargin: industrial && below(v.grossMargin, p.grossMargin),
      netInterestMargin: type === 'bank' && below(s.netInterestMargin, t.netInterestMargin),
      newBusinessValue: underwriting && below(s.newBusinessValue, t.newBusinessValue),
      newBusinessMargin: underwriting && below(s.newBusinessMargin, t.newBusinessMargin),
    }),
    loss || earningsDrop || below(v.adjustedProfit, 0),
  )
  record(
    'conversionRisk',
    signs({
      cashFlow: cashWeak || cashDrag,
      cashRatio: industrial && below(v.cashRatio, 0.5),
      freeCash: industrial && below(v.freeCash, 0),
      rollingFreeCash: balance.barriers.includes('rollingBreak'),
      inventoryDays: industrial && above(v.inventoryDays, p.inventoryDays),
      receivableDays: industrial && above(v.receivableDays, p.receivableDays),
      cashCycle: industrial && above(v.cashCycle, p.cashCycle),
    }),
    balance.barriers.some((k) => ['cashBreak', 'conversionBreak', 'rollingBreak'].includes(k)),
  )
  record(
    'repaymentRisk',
    signs({ coverage: debt, interestCover: industrial && below(v.interestCover, 1) }),
    debt || (industrial && below(v.interestCover, 1)),
  )
  record(
    'creditRiskGroup',
    signs({
      badLoans: credit && above(s.badLoans, t.badLoans),
      provisionCoverage: credit && below(s.provisionCoverage, t.provisionCoverage),
      creditLoss: credit && above(Math.abs(s.creditLoss ?? 0), Math.abs(t.creditLoss ?? Infinity)),
    }),
    above(s.badLoans, t.badLoans) && below(s.provisionCoverage, t.provisionCoverage),
  )
  record(
    'capitalRisk',
    signs({
      riskCoverage: buffers && below(s.riskCoverage, t.riskCoverage),
      liquidityCoverage: buffers && below(s.liquidityCoverage, t.liquidityCoverage),
      coreCapital: type === 'bank' && below(s.coreCapital, t.coreCapital),
    }),
    buffers && below(s.riskCoverage, t.riskCoverage) && below(s.liquidityCoverage, t.liquidityCoverage),
  )
  const investmentDrag = type === 'insurance' && below(s.investmentReturn, t.investmentReturn)
  record(
    'investmentRisk',
    investmentDrag ? ['investmentReturn'] : [],
    investmentDrag && balance.barriers.includes('underwritingBreak'),
  )
  const positives = signs({
    profit: improving,
    adjustedProfit: above(v.adjustedProfit, p.adjustedProfit),
    cashFlow: industrial && above(v.cashFlow, p.cashFlow),
    revenue: growth,
    grossMargin: industrial && above(v.grossMargin, p.grossMargin),
    interestCover: industrial && above(v.interestCover, p.interestCover),
    coverage: industrial && above(v.coverage, p.coverage),
    cashRatio: industrial && above(v.cashRatio, p.cashRatio),
    freeCash: industrial && above(v.freeCash, 0) && above(v.freeCash, p.freeCash),
    roe: above(v.roe, p.roe),
    badLoans: type === 'bank' && below(s.badLoans, t.badLoans),
    ...Object.fromEntries(
      (drivers[type] ?? []).filter((k) => k !== 'badLoans').map((k) => [k, above(s[k], t[k])]),
    ),
  })
  const core = [v.revenue, p.revenue, v.profit, p.profit]
  const primary = industrial ? ['cashFlow', 'adjustedProfit', 'cashRatio', 'coverage'] : drivers[type]
  const current = industrial ? v : s,
    prior = industrial ? p : t
  const complete = core.every((n) => n != null)
  const coverage = primary.filter((k) => current[k] != null && prior[k] != null).length / primary.length
  const confidence = select(
    [
      [!complete || coverage < 0.5 || conflicted, 'weakEvidence'],
      [coverage === 1, 'strongEvidence'],
    ],
    'partialEvidence',
  )
  const trend = select(
    [
      [!complete, 'undetermined'],
      [falling && (loss || fallingSales), 'worsening'],
      [loss || falling || fallingSales, 'pressured'],
      [growth && improving, 'improving'],
    ],
    'steady',
  )
  const qualityWeak = industrial
    ? cashWeak || below(v.cashRatio, 0.5) || below(v.adjustedProfit, 0)
    : balance.barriers.some((k) => ['creditBreak', 'capitalBreak', 'underwritingBreak'].includes(k))
  const supported = industrial
    ? above(v.cashRatio, 0.8) &&
      (above(v.coreRatio, 75) || (balance.core && balance.returns && balance.cash && above(v.coreRatio, 50)))
    : primary.every((k) => (k === 'badLoans' ? !above(s[k], t[k]) : !below(s[k], t[k]))) && coverage === 1
  const quality = select(
    [
      [loss || qualityWeak, 'qualityWeak'],
      [!complete || coverage < 0.5, 'undetermined'],
      [supported && improving && (industrial ? above(v.freeCash, 0) : above(v.roe, p.roe)), 'excellent'],
      [supported, 'qualityGood'],
    ],
    'qualityFair',
  )
  const market = items.find(
    (e) => e.source === 'valuation' && e.id === { pe: 'peTtm', pb: 'pb', ps: 'ps' }[method],
  )
  const percentile = market?.values?.percentile
  const band = valuationBand(market)
  const comparable = band !== 'unknown' && percentile != null
  const attractive = band === 'low' && trend === 'improving' && supported && !qualityWeak
  const valuation = select(
    [
      [!comparable || (loss && method === 'pe'), 'undetermined'],
      [attractive, 'attractive'],
      [band === 'high', 'stretched'],
    ],
    'neutralValue',
  )
  if (valuation === 'stretched' && market) record('valuationRisk', [market.id], false)
  const material = risks.filter((r) => r.material).length
  const risk = select(
    [
      [severe, 'criticalRisk'],
      [material >= 2, 'highRisk'],
      [risks.length > 0, 'mediumRisk'],
      [confidence !== 'strongEvidence', 'undetermined'],
    ],
    'lowRisk',
  )
  const recovering =
    industrial &&
    loss &&
    improving &&
    above(v.adjustedProfit, p.adjustedProfit) &&
    above(q.profit, last.profit) &&
    above(q.cashFlow, 0) &&
    above(q.cashFlow, last.cashFlow)
  const contradiction =
    trend === 'improving' &&
    balance.barriers.some(
      (key) => key !== 'coreBreak' || below(v.adjustedGrowth, -10) || below(v.adjustedProfit, 0),
    )
  const priority = select(
    [
      [severe, 'defer'],
      [confidence === 'weakEvidence', 'verify'],
      [recovering, 'study'],
      [contradiction, 'verify'],
      [
        trend === 'improving' &&
          supported &&
          !qualityWeak &&
          balance.growth &&
          (!industrial ||
            (balance.barriers.length === 0 && (balance.core || balance.cash) && above(v.freeCash, 0))),
        'study',
      ],
      [loss || material >= 2 || qualityWeak, 'verify'],
    ],
    'monitor',
  )
  const losses = lossReview(v, p, older, industrial, severe || (loss && debt))
  const facts = (key: string) => ({
    key,
    current: key === 'rollingFreeCash' ? (lookup(date, 'ttm').freeCash ?? null) : (v[key] ?? s[key] ?? null),
    previous:
      key === 'rollingFreeCash' ? (lookup(priorDate, 'ttm').freeCash ?? null) : (p[key] ?? t[key] ?? null),
  })
  const rebounds = (industrial ? ['profit', 'cashFlow', 'freeCash'] : ['profit'])
    .filter((k) => above(q[k], last[k]) && below(last[k], 0))
    .map((key) => ({ key, current: q[key], previous: last[key] }))
  const repeated: Record<string, boolean> = {
    demandRisk: below(p.revenue, older.revenue),
    earningsRisk: (loss && below(p.profit, 0)) || (falling && below(p.profit, older.profit)),
    conversionRisk:
      (cashWeak && below(p.cashFlow, 0)) ||
      (cashDrag && below(p.cashFlow, older.cashFlow)) ||
      (below(v.freeCash, 0) && below(p.freeCash, 0)),
    repaymentRisk: (debt && below(p.coverage, 1)) || (below(v.interestCover, 1) && below(p.interestCover, 1)),
  }
  return {
    transmission: transmission(v, p, type, s, t, lookup(date, 'ttm'), lookup(priorDate, 'ttm')),
    recovering,
    balance,
    date,
    priorDate,
    trend,
    quality,
    valuation,
    risk,
    priority,
    confidence,
    method,
    percentile: comparable ? percentile : null,
    positives: positives.map(facts),
    rebounds,
    priorQuarter,
    conflict: industry.conflict ?? false,
    risks: risks
      .map((r) => ({
        ...r,
        repeated: repeated[r.group] ?? false,
        counter: positives.filter((k) => offsets[r.group].includes(k)),
        metrics: r.group === 'valuationRisk' ? [] : r.metrics.map(facts),
      }))
      .sort((a, b) => Number(b.material) - Number(a.material)),
    losses,
  }
}
export type ResearchAssessment = ReturnType<typeof assessResearch>
