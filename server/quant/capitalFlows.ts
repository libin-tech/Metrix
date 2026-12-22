import { cached, marketReport } from '../market/sources.js'
import type { Row } from '../core.js'
import type {
  CapitalFlowQuery,
  CapitalFlowResult,
  ConnectFlow,
  MarginFlow,
} from '../../shared/capitalFlows.js'

const disclosureChange = '2024-08-19'
const number = (value: unknown) => {
  if (value == null || value === '' || typeof value === 'boolean') return null
  const numeric = Number(value)
  return Number.isFinite(numeric) ? numeric : null
}
const scaled = (value: unknown, unit: number) => {
  const numeric = number(value)
  return numeric == null ? null : numeric / unit
}
const inRange = (date: string, query: CapitalFlowQuery) => date >= query.start && date <= query.end
const sort = <T extends { date: string; market: string }>(rows: T[]) =>
  [...new Map(rows.map((row) => [row.date + '/' + row.market, row])).values()].sort(
    (a, b) => a.date.localeCompare(b.date) || a.market.localeCompare(b.market),
  )

export function connectFlows(rows: Row[], query: CapitalFlowQuery): ConnectFlow[] {
  const markets = { '001': 'SH', '003': 'SZ', '005': 'total' } as const
  return sort(
    rows.flatMap((row): ConnectFlow[] => {
      const date = String(row.TRADE_DATE ?? '').slice(0, 10)
      const market = markets[row.MUTUAL_TYPE as keyof typeof markets]
      if (!market || !inRange(date, query)) return []
      const buyValue = date < disclosureChange ? scaled(row.BUY_AMT, 100) : null
      const sellValue = date < disclosureChange ? scaled(row.SELL_AMT, 100) : null
      const netBuyValue =
        date < disclosureChange
          ? (scaled(row.NET_DEAL_AMT, 100) ??
            (buyValue != null && sellValue != null ? buyValue - sellValue : null))
          : null
      return [{ date, market, tradedValue: scaled(row.DEAL_AMT, 100), buyValue, sellValue, netBuyValue }]
    }),
  )
}

const marginFields = [
  'financingBalance',
  'securitiesBalance',
  'combinedBalance',
  'financingBuy',
  'financingRepayment',
  'financingNetBuy',
  'securitiesShares',
] as const

export function marginFlows(rows: Row[], query: CapitalFlowQuery): MarginFlow[] {
  const markets = { '001': 'SZ', '002': 'BJ', '007': 'SH' } as const
  const details = sort(
    rows.flatMap((row): MarginFlow[] => {
      const date = String(row.DIM_DATE ?? row.DATE ?? '').slice(0, 10)
      const market = query.code
        ? row.SECUCODE === query.code
          ? query.code
          : null
        : markets[String(row.SCDM) as keyof typeof markets]
      if (!market || !inRange(date, query)) return []
      return [
        {
          date,
          market,
          financingBalance: scaled(row.RZYE, 1e8),
          securitiesBalance: scaled(row.RQYE, 1e8),
          combinedBalance: scaled(row.RZRQYE, 1e8),
          financingBuy: scaled(row.RZMRE, 1e8),
          financingRepayment: scaled(row.RZCHE, 1e8),
          financingNetBuy: scaled(row.RZJME, 1e8),
          securitiesShares: number(row.RQYL),
        },
      ]
    }),
  )
  if (query.code) return details
  const byDay = new Map<string, MarginFlow[]>()
  for (const row of details) {
    const day = byDay.get(row.date) ?? []
    day.push(row)
    byDay.set(row.date, day)
  }
  const totals = [...byDay.entries()].flatMap(([date, records]): MarginFlow[] => {
    const markets = new Set(records.map((record) => record.market))
    if (!markets.has('SH') || !markets.has('SZ')) return []
    const values = Object.fromEntries(
      marginFields.map((field) => [
        field,
        records.every((row) => row[field] != null)
          ? records.reduce((sum, row) => sum + row[field]!, 0)
          : null,
      ]),
    ) as Pick<MarginFlow, (typeof marginFields)[number]>
    return [{ date, market: 'total', ...values }]
  })
  return sort([...details, ...totals])
}
export function capitalFlows(query: CapitalFlowQuery): Promise<CapitalFlowResult> {
  return cached(
    'quant-capital-flows:' + JSON.stringify(query),
    async () => {
      const dateFilter = (field: string) => `(${field}>='${query.start}')(${field}<='${query.end}')`
      const signal = AbortSignal.timeout(100000)
      const marginDate = query.code ? 'DATE' : 'DIM_DATE'
      const [connect, margin] = await Promise.allSettled([
        marketReport(
          'RPT_MUTUAL_DEAL_HISTORY',
          {
            columns: 'TRADE_DATE,MUTUAL_TYPE,DEAL_AMT,BUY_AMT,SELL_AMT,NET_DEAL_AMT',
            filter: dateFilter('TRADE_DATE'),
            sortColumns: 'TRADE_DATE,MUTUAL_TYPE',
            sortTypes: '1,1',
            pageSize: 500,
          },
          signal,
        ),
        marketReport(
          query.code ? 'RPTA_WEB_RZRQ_GGMX' : 'RPTA_WEB_RZRQ_LSSH',
          {
            columns: query.code
              ? 'DATE,SECUCODE,RZYE,RQYE,RZRQYE,RZMRE,RZCHE,RZJME,RQYL'
              : 'DIM_DATE,SCDM,RZYE,RQYE,RZRQYE,RZMRE,RZCHE,RZJME,RQYL',
            filter: dateFilter(marginDate) + (query.code ? `(SECUCODE="${query.code}")` : ''),
            sortColumns: marginDate,
            sortTypes: '1',
            pageSize: 500,
          },
          signal,
        ),
      ])
      return {
        query,
        connect: connect.status === 'fulfilled' ? connectFlows(connect.value, query) : [],
        margin: margin.status === 'fulfilled' ? marginFlows(margin.value, query) : [],
        errors: [
          ...(connect.status === 'rejected' ? ['connect' as const] : []),
          ...(margin.status === 'rejected' ? ['margin' as const] : []),
        ],
      }
    },
    300000,
  )
}
