import type { HolderRecord, HolderType } from '../../shared/quant.js'
import type { QuantRepository } from './repository.js'

export interface HolderQuery {
  period?: string
  keyword?: string
  type?: HolderType
  status?: HolderRecord['status']
  minRatio?: number
  maxRatio?: number
  minValue?: number
  maxValue?: number
  minCount?: number
  industry?: string
}
const sum = (values: (number | null)[]) =>
  values.some((v) => v != null) ? values.reduce<number>((total, v) => total + (v ?? 0), 0) : null
function group<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>()
  for (const row of rows) {
    const name = key(row),
      list = groups.get(name) ?? []
    list.push(row)
    groups.set(name, list)
  }
  return groups
}
export class Holders {
  constructor(private repository: QuantRepository) {}
  async query(params: HolderQuery) {
    const periods = (await this.repository.ownerPeriods()).map((row) => row.period)
    const period = params.period ?? periods[0]
    const meta = new Map((await this.repository.meta()).map((row) => [row.code, row]))
    const rows = period ? await this.repository.ownerRows(period) : []
    const keyword = params.keyword?.toLowerCase()
    const matches = rows.filter(
      (row) =>
        (!keyword ||
          row.holder.toLowerCase().includes(keyword) ||
          row.name.includes(keyword) ||
          row.code.includes(keyword)) &&
        (!params.type || row.type === params.type) &&
        (!params.status || row.status === params.status) &&
        (!params.industry || meta.get(row.code)?.industry === params.industry),
    )
    const holders = [...group(matches, (row) => row.holder)]
      .map(([name, records]) => ({
        name,
        type: records[0].type,
        count: records.filter((r) => r.status !== 'exit').length,
        marketValue: sum(records.map((r) => r.marketValue)),
        period,
        increases: records.filter((r) => r.status === 'increase' || r.status === 'new').length,
        decreases: records.filter((r) => r.status === 'decrease' || r.status === 'exit').length,
      }))
      .sort((a, b) => (b.marketValue ?? -1) - (a.marketValue ?? -1) || a.name.localeCompare(b.name))
    const stocks = [...group(matches, (row) => row.code)]
      .map(([code, records]) => {
        const active = records.filter((r) => r.status !== 'exit'),
          ratio = sum(active.map((r) => r.ratio)),
          marketValue = sum(active.map((r) => r.marketValue))
        const changes = records.filter((r) => r.status === 'increase' || r.status === 'new').length
        const decreased = records.filter((r) => r.status === 'decrease' || r.status === 'exit').length
        return {
          code,
          name: records[0].name,
          industry: meta.get(code)?.industry ?? null,
          count: params.status === 'exit' ? records.length : active.length,
          ratio,
          marketValue,
          changes,
          decreased,
          holders: records.map((r) => r.holder).join('、'),
        }
      })
      .filter(
        (row) =>
          row.count >= (params.minCount ?? 0) &&
          (params.minRatio == null || (row.ratio != null && row.ratio >= params.minRatio)) &&
          (params.maxRatio == null || (row.ratio != null && row.ratio <= params.maxRatio)) &&
          (params.minValue == null || (row.marketValue != null && row.marketValue >= params.minValue)) &&
          (params.maxValue == null || (row.marketValue != null && row.marketValue <= params.maxValue)),
      )
      .sort((a, b) => b.changes - a.changes || (b.marketValue ?? 0) - (a.marketValue ?? 0))
    const smart = (type: HolderType | undefined, status: HolderRecord['status'][]) =>
      [
        ...group(
          rows.filter((row) => (!type || row.type === type) && status.includes(row.status)),
          (row) => row.code,
        ),
      ]
        .map(([code, records]) => ({
          code,
          name: records[0].name,
          count: records.length,
          marketValue: sum(records.map((r) => r.marketValue)),
          holders: records.map((r) => r.holder).join('、'),
        }))
        .sort((a, b) => b.count - a.count || (b.marketValue ?? 0) - (a.marketValue ?? 0))
        .slice(0, 100)
    return {
      period,
      periods,
      holders,
      stocks,
      industries: [...new Set([...meta.values()].map((r) => r.industry).filter(Boolean))],
      rankings: {
        increase: smart(undefined, ['increase', 'new']),
        new: smart(undefined, ['new']),
        decrease: smart(undefined, ['decrease', 'exit']),
        national: smart('national', ['increase', 'new', 'decrease', 'unchanged', 'unknown']),
        individual: smart('individual', ['increase', 'new']).filter((r) => r.count >= 2),
        institution: smart('institution', ['increase', 'new']).filter((r) => r.count >= 2),
      },
    }
  }
  async detail(holder: string) {
    const records = await this.repository.ownerHistory(holder)
    const returns = await this.repository.ownerReturns(holder)
    const trend = [...group(records, (row) => row.period)]
      .map(([period, rows]) => ({
        period,
        marketValue: sum(rows.map((r) => r.marketValue)),
        count: rows.filter((r) => r.status !== 'exit').length,
      }))
      .reverse()
    return { records, trend, returns }
  }
}
