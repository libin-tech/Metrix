import type { Statement } from '../../shared/financialDiagnosis.js'

const factors: Record<string, number> = { 元: 1, 千元: 1000, 万元: 10000, 百万元: 1000000 }
const items = {
  revenue: /营业收入/,
  profit: /归属于(?:上市公司|本行)股东的净利润/,
  adjustedProfit: /归属于上市公司股东的扣除非经常性损益的净利润|扣除非经常性损益后归属于本行股东的净利润/,
}
const columns =
  /^(?:[（(](?:人民币)?(百万元|万元|千元|元)[）)])?\s*(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s+-?\d+(?:\.\d+)?%?\s+(-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s+-?\d+(?:\.\d+)?%?(?=\s|$)/

export function filingAmounts(pages: string[], period: string) {
  if (!period.endsWith('-09-30')) return
  const year = period.slice(0, 4)
  for (const [i, page] of pages.slice(0, 5).entries()) {
    const text = page
      .replace(/\s+/g, ' ')
      .replace(/(?<=[一-龥]) +(?=[一-龥])/g, '')
      .replace(/ (?=[（(](?:人民币)?(?:百万元|千元|万元|元)[）)])/g, '')
    const start = text.indexOf('营业收入')
    const header = text.slice(0, start)
    const compact = header.replace(/ /g, '')
    if (
      start < 0 ||
      !(
        /本报告期.*年初至报告期末/.test(compact) ||
        (compact.includes(year + '年7-9月') && compact.includes(year + '年1-9月'))
      )
    )
      continue
    if (/调整前|调整后|外币|美元|港元/.test(header)) continue
    const tableUnit = [...compact.matchAll(/(?:单位[：:](?:人民币)?|人民币)(百万元|万元|千元|元)/g)].at(-1)?.[1]
    const rows = text.slice(start, start + 650)
    const read = (pattern: RegExp) => {
      const found = pattern.exec(rows)
      if (!found) return
      const match = columns.exec(rows.slice(found.index + found[0].length))
      const unit = match?.[1] ?? tableUnit
      if (!match || !unit || (tableUnit && unit !== tableUnit)) return
      const amount = Number(match[3].replaceAll(',', '')) * factors[unit]
      return Number.isFinite(amount) ? { amount, unit: factors[unit] } : undefined
    }
    const revenue = read(items.revenue),
      profit = read(items.profit),
      adjustedProfit = read(items.adjustedProfit)
    if (revenue != null && profit != null && adjustedProfit != null)
      return {
        period,
        page: i + 1,
        revenue: revenue.amount,
        profit: profit.amount,
        adjustedProfit: adjustedProfit.amount,
        unit: adjustedProfit.unit,
      }
  }
}

export type VerifiedTable = NonNullable<ReturnType<typeof filingAmounts>> & { url: string; disclosed: string }
export function reconcileFiling(row: Statement, table?: VerifiedTable) {
  if (
    !table ||
    table.period !== row.date ||
    row.notices.adjustedProfit !== table.disclosed ||
    (row.disclosed && row.disclosed !== table.disclosed) ||
    !row.secondary.includes('adjustedProfit')
  )
    return
  const matches = (key: 'profit' | 'revenue') =>
    row.values[key] != null && Math.abs(row.values[key] - table[key]) < 0.01
  if (!matches('profit') || !matches('revenue')) return
  const original = row.values.adjustedProfit
  if (
    original == null ||
    row.conflicts.adjustedProfit != null ||
    Math.abs(original - table.adjustedProfit) > table.unit + 0.001
  )
    return
  row.filing = {
    url: table.url + '#page=' + table.page,
    page: table.page,
    disclosed: table.disclosed,
    original,
  }
  if (Math.abs(original - table.adjustedProfit) < 0.01) return
  row.conflicts.adjustedProfit = original
  row.values.adjustedProfit = table.adjustedProfit
}
