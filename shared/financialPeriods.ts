export const quarterEnds = ['03-31', '06-30', '09-30', '12-31']

export function financialQuarter(period: string) {
  return quarterEnds.indexOf(period.slice(5)) + 1
}

export function offsetFinancialPeriod(period: string, quarters: number) {
  const year = Number(period.slice(0, 4))
  const quarter = financialQuarter(period)
  if (!Number.isInteger(year) || !quarter) return ''
  const index = year * 4 + quarter - 1 + quarters
  return `${Math.floor(index / 4)}-${quarterEnds[index % 4]}`
}
