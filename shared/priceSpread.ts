export type SpreadAdjustment = 'forward' | 'none'

export interface PriceSpreadQuery {
  codeA: string
  codeB: string
  start: string
  end: string
  adjustment: SpreadAdjustment
}

export interface SpreadHistory {
  code: string
  name: string
  sessions: number
  firstDate: string | null
  lastDate: string | null
  source: 'warehouse' | 'onDemand' | 'partial' | 'missing'
  providers: string[]
}

export interface SpreadPoint {
  date: string
  priceA: number
  priceB: number
  spread: number
  ratio: number
}

export interface SpreadStatistics {
  current: number | null
  mean: number | null
  standardDeviation: number | null
  zScore: number | null
}

export interface PriceSpreadResult {
  query: PriceSpreadQuery
  effectiveEnd: string
  adjustmentBasis: 'raw' | 'corporateActions' | 'provider'
  history: [SpreadHistory, SpreadHistory]
  points: SpreadPoint[]
  spread: SpreadStatistics
  ratio: SpreadStatistics
}

export type SpreadStatus = 'unavailable' | 'normal' | 'high' | 'low' | 'extremeHigh' | 'extremeLow'

export function spreadStatus(zScore: number | null): SpreadStatus {
  if (zScore == null) return 'unavailable'
  if (zScore > 2) return 'extremeHigh'
  if (zScore < -2) return 'extremeLow'
  if (zScore > 1) return 'high'
  if (zScore < -1) return 'low'
  return 'normal'
}
