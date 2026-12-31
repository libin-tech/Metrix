export interface WatchGroup {
  id: number
  name: string
}

export interface WatchStock {
  id: number
  stockCode: string
  stockName: string
  groupId: number | null
  addedOn: string
  addedPrice: number | null
  addedPriceTime: string | null
}

export interface Watchlist {
  groups: WatchGroup[]
  stocks: WatchStock[]
}

export interface WatchQuote {
  lastPrice: number
  open: number | null
  high: number | null
  low: number | null
  changePct: number | null
  asOf: string
  provider?: string
  source: 'snapshot' | 'daily'
}

export interface StockValuation {
  source?: string
  date: string
  pb: number | null
  peTtm: number | null
  marketCap: number | null
  priceCutoffs: (number | null)[]
}

export const valuationTiers = ['undervalued', 'fair', 'optimistic', 'overvalued'] as const

export function validCutoffs(values?: (number | null)[]): values is number[] {
  return values?.length === 3 && values.every((v, i) =>
    v != null && Number.isFinite(v) && v > (i ? Number(values[i - 1]) : 0))
}

export function priceTier(price?: number, cutoffs?: (number | null)[]) {
  if (!Number.isFinite(price) || !price || price <= 0 || !validCutoffs(cutoffs)) return null
  return valuationTiers[cutoffs.filter(limit => price >= limit).length]
}
