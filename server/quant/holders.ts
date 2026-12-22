import type { HolderRecord, HolderType } from '../../shared/quant.js'
import type { QuantRepository } from './repository.js'

export interface HolderQuery {
  period?: string
  keyword?: string
  type?: HolderType
  types?: HolderType[]
  status?: HolderRecord['status']
  statuses?: HolderRecord['status'][]
  minRatio?: number
  maxRatio?: number
  minValue?: number
  maxValue?: number
  minCount?: number
  industry?: string
  industries?: string[]
  minMarketCap?: number
  maxMarketCap?: number
  minDeclinePeriods?: number
  sort?: 'changes' | 'decreased' | 'marketValue' | 'changeValue' | 'count' | 'ratio' | 'marketCap'
  performance?: boolean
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
    const facts = new Map(
      (period ? await this.repository.holderStockFacts(period) : []).map((row) => [row.code, row]),
    )
    const rates = period && params.performance ? await this.repository.ownerWinRates(period) : []
    const performance = new Map(rates.map((row) => [row.holder, row]))
    const changeValue = (row: HolderRecord) => {
      const shares = row.status === 'new' ? row.shares : row.change
      const price =
        facts.get(row.code)?.price ??
        (row.marketValue != null && row.shares && row.shares > 0
          ? (row.marketValue * 1e8) / row.shares
          : null)
      return shares != null && price != null && ['new', 'increase', 'decrease'].includes(row.status)
        ? (shares * price) / 1e8
        : null
    }
    const matches = rows.filter(
      (row) =>
        (!keyword ||
          row.holder.toLowerCase().includes(keyword) ||
          row.name.includes(keyword) ||
          row.code.includes(keyword)) &&
        (!params.type || row.type === params.type) &&
        (!params.types?.length || params.types.includes(row.type)) &&
        (!params.status || row.status === params.status) &&
        (!params.statuses?.length || params.statuses.includes(row.status)) &&
        (!params.industry || meta.get(row.code)?.industry === params.industry) &&
        (!params.industries?.length || params.industries.includes(meta.get(row.code)?.industry ?? '')),
    )
    const holders = [...group(matches, (row) => row.holder)]
      .map(([name, records]) => ({
        name,
        type: records[0].type,
        count: records.filter((r) => r.status !== 'exit').length,
        marketValue: sum(records.map((r) => r.marketValue)),
        period,
        winRate: performance.get(name)?.winRate ?? null,
        samples: performance.get(name)?.samples ?? null,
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
          count:
            params.status === 'exit' || params.statuses?.includes('exit') ? records.length : active.length,
          marketCap: facts.get(code)?.marketCap ?? null,
          holderDeclinePeriods: facts.get(code)?.holderDeclinePeriods ?? null,
          changeValue: sum(records.map(changeValue)),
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
          (params.maxValue == null || (row.marketValue != null && row.marketValue <= params.maxValue)) &&
          (params.minMarketCap == null || (row.marketCap != null && row.marketCap >= params.minMarketCap)) &&
          (params.maxMarketCap == null || (row.marketCap != null && row.marketCap <= params.maxMarketCap)) &&
          (params.minDeclinePeriods == null ||
            (row.holderDeclinePeriods != null && row.holderDeclinePeriods >= params.minDeclinePeriods)),
      )
      .sort((a, b) => {
        const key = params.sort ?? 'changes'
        if (
          key === 'changeValue' &&
          (params.status === 'decrease' || params.statuses?.join(',') === 'decrease')
        )
          return (a.changeValue ?? Infinity) - (b.changeValue ?? Infinity)
        return (b[key] ?? -Infinity) - (a[key] ?? -Infinity) || (b.marketValue ?? 0) - (a.marketValue ?? 0)
      })
    const smart = (
      type: HolderType | undefined,
      status: HolderRecord['status'][],
      order: 'count' | 'value' | 'increase' | 'decrease' = 'count',
    ) =>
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
          ratio: sum(records.map((r) => r.ratio)),
          changeValue: sum(records.map(changeValue)),
          holders: records.map((r) => r.holder).join('、'),
        }))
        .sort((a, b) => {
          const rank = (row: typeof a) =>
            ({
              count: row.count,
              value: row.marketValue ?? -Infinity,
              increase: row.changeValue ?? -Infinity,
              decrease: row.changeValue == null ? -Infinity : -row.changeValue,
            })[order]
          return rank(b) - rank(a) || b.count - a.count || (b.marketValue ?? 0) - (a.marketValue ?? 0)
        })
        .slice(0, 100)
    return {
      period,
      periods,
      holders,
      stocks,
      investorRankings: {
        value: holders.slice(0, 10),
        notable: holders
          .filter((row) =>
            /葛卫东|赵建平|冯柳|高毅|景林|社会保障基金|社保基金|中央汇金|UBS|香港中央结算/i.test(row.name),
          )
          .slice(0, 10),
        individualCount: holders
          .filter((row) => row.type === 'individual')
          .sort((a, b) => b.count - a.count)
          .slice(0, 10),
        winRate: holders
          .filter((row) => row.winRate != null)
          .sort((a, b) => b.winRate! - a.winRate! || (b.samples ?? 0) - (a.samples ?? 0))
          .slice(0, 10),
      },
      industries: [...new Set([...meta.values()].map((r) => r.industry).filter(Boolean))],
      rankings: {
        increase: smart(params.type, ['increase', 'new'], 'increase'),
        new: smart(undefined, ['new']),
        decrease: smart(undefined, ['decrease', 'exit'], 'decrease'),
        national: smart('national', ['increase', 'new', 'decrease', 'unchanged', 'unknown'], 'value'),
        individual: smart('individual', ['increase', 'new']).filter((r) => r.count >= 2),
        institution: smart('institution', ['increase', 'new']).filter((r) => r.count >= 2),
      },
    }
  }
  async detail(holder: string) {
    const history = await this.repository.ownerPositionHistory(holder)
    const returns = await this.repository.ownerReturns(holder)
    type Position = (typeof history)[number] & {
      estimatedCost: number | null
      estimatedReturn: number | null
      changePct: number | null
      latestValue: number | null
    }
    const previousByCode = new Map<string, Position>()
    const records = [...history]
      .sort((a, b) => a.period.localeCompare(b.period) || a.code.localeCompare(b.code))
      .map((row): Position => {
        const previous = previousByCode.get(row.code)
        const previousQuarter = new Date(row.period)
        previousQuarter.setUTCDate(1)
        previousQuarter.setUTCMonth(previousQuarter.getUTCMonth() - 2)
        previousQuarter.setUTCDate(0)
        const comparable =
          previous != null &&
          previous.status !== 'exit' &&
          !row.shareAction &&
          previous.period === previousQuarter.toISOString().slice(0, 10) &&
          previous.shares != null &&
          previous.shares > 0
        const changePct = comparable && row.shares != null ? (row.shares / previous.shares! - 1) * 100 : null
        const cost = () => {
          if (row.status === 'new') return row.intervalVwap
          if (!comparable || previous?.estimatedCost == null || row.shares == null || row.shares <= 0)
            return null
          if (row.status === 'unchanged' || row.status === 'decrease') return previous.estimatedCost
          const increase = row.shares - previous.shares!
          return row.status === 'increase' && increase > 0 && row.intervalVwap != null
            ? (previous.shares! * previous.estimatedCost + increase * row.intervalVwap) / row.shares
            : null
        }
        const estimatedCost = cost()
        const position = {
          ...row,
          changePct,
          estimatedCost,
          estimatedReturn:
            estimatedCost && row.latestPrice != null ? (row.latestPrice / estimatedCost - 1) * 100 : null,
          latestValue:
            row.shares != null && row.latestPrice != null ? (row.shares * row.latestPrice) / 1e8 : null,
        }
        previousByCode.set(row.code, position)
        return position
      })
      .reverse()
    const trend = [...group(records, (row) => row.period)]
      .map(([period, rows]) => ({
        period,
        marketValue: sum(rows.map((r) => r.marketValue)),
        count: rows.filter((r) => r.status !== 'exit').length,
      }))
      .reverse()
    const latestPeriod = records[0]?.period
    const positions = records.filter((row) => row.period === latestPeriod && row.status !== 'exit')
    const priced = positions.filter(
      (row) => row.estimatedCost != null && row.latestPrice != null && row.shares != null,
    )
    const capital = priced.reduce((total, row) => total + row.estimatedCost! * row.shares!, 0)
    const gain = priced.reduce(
      (total, row) => total + (row.latestPrice! - row.estimatedCost!) * row.shares!,
      0,
    )
    const eventStats = [20, 60, '1M', '3M', '6M', '12M'].map((horizon) => {
      const results = returns
        .map((row) => row[('return' + horizon) as keyof typeof row])
        .filter((value): value is number => typeof value === 'number' && Number.isFinite(value))
      return {
        horizon,
        samples: results.length,
        winRate: results.length ? (results.filter((n) => n > 0).length / results.length) * 100 : null,
        averageReturn: results.length ? results.reduce((n, v) => n + v, 0) / results.length : null,
        bestReturn: results.length ? Math.max(...results) : null,
        worstReturn: results.length ? Math.min(...results) : null,
      }
    })
    return {
      records,
      trend,
      returns,
      eventStats,
      summary: {
        latestPeriod,
        count: positions.length,
        marketValue: sum(positions.map((row) => row.latestValue)),
        estimatedReturn: capital > 0 ? (gain / capital) * 100 : null,
        costCoverage: priced.length,
        events: returns.length,
        industries: [...group(positions, (row) => row.industry ?? '')].map(([industry, rows]) => ({
          industry,
          marketValue: sum(rows.map((row) => row.latestValue)),
        })),
      },
    }
  }
}
