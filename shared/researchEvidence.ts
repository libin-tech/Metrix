import { workingCapital, outpacesRevenue } from './researchBalance.js'
import type { Citation } from './researchBrief.js'
import type { Values } from './financialDiagnosis.js'

export function valuationBand(item?: Citation) {
  const n = item?.values?.percentile,
    count = item?.values?.count,
    multiple = item?.values?.[item.id]
  if (
    !item ||
    item.source !== 'valuation' ||
    multiple == null ||
    !Number.isFinite(multiple) ||
    multiple <= 0 ||
    n == null ||
    !Number.isFinite(n) ||
    n < 0 ||
    n > 100 ||
    count == null ||
    !Number.isFinite(count) ||
    count < 60
  )
    return 'unknown'
  if (n <= 25) return 'low'
  return n >= 75 ? 'high' : 'middle'
}

export const riskLevels = ['undetermined', 'lowRisk', 'mediumRisk', 'highRisk', 'criticalRisk'] as const
export type RiskLevel = (typeof riskLevels)[number]
export const elevated = (level: string) => level === 'highRisk' || level === 'criticalRisk'

const common = ['profit', 'adjustedProfit', 'roe']
const measures: Record<string, string[]> = {
  bank: ['netInterestMargin', 'badLoans', 'provisionCoverage', 'coreCapital', 'creditLoss'],
  broker: ['netCapital', 'riskCoverage', 'liquidityCoverage', 'capitalLeverage'],
  insurance: ['newBusinessValue', 'newBusinessMargin', 'investmentReturn'],
  otherFinance: ['roe', 'netMargin'],
}
// Describe observable channels without attributing the changes to a particular cause.
export function transmission(
  v: Values,
  p: Values,
  type: string,
  s: Values,
  t: Values,
  rolling: Values,
  lastRolling: Values,
) {
  const industrial = !measures[type]
  const channels: Record<string, string[]> = industrial
    ? {
        earningsChannel: common,
        cashChannel: ['cashSales', 'cashFlow', 'freeCash'],
        workingCapitalChannel: workingCapital,
        investmentChannel: ['capitalExpenditure'],
        rollingChannel: ['cashFlow', 'freeCash'],
        debtChannel: ['coverage', 'interestCover'],
      }
    : { earningsChannel: common, sectorChannel: measures[type] }
  return Object.entries(channels).map(([channel, keys]) => {
    const [now, prior] =
      channel === 'sectorChannel' ? [s, t] : channel === 'rollingChannel' ? [rolling, lastRolling] : [v, p]
    const changes = keys.flatMap((key) => {
      const current = now[key],
        previous = prior[key]
      if (current == null || previous == null || !Number.isFinite(current) || !Number.isFinite(previous))
        return []
      if (channel === 'workingCapitalChannel') {
        const adverse = outpacesRevenue(now, prior, key)
        return adverse === undefined ? [] : [{ key, current, previous, adverse }]
      }
      if (channel === 'investmentChannel') return [{ key, current, previous, adverse: false }]
      const sign = key === 'badLoans' ? previous - current : current - previous
      const change = key === 'creditLoss' ? Math.abs(previous) - Math.abs(current) : sign
      return [{ key, current, previous, adverse: change < 0 }]
    })
    const adverse = changes.filter((c) => c.adverse)
    const state =
      channel === 'investmentChannel' && changes.length
        ? 'investmentChange'
        : adverse.length
          ? 'observedPressure'
          : changes.length === keys.length
            ? 'noDeterioration'
            : 'incompleteChannel'
    return { channel, state, changes }
  })
}
