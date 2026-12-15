export interface IndexQuote {
  code: string
  name: string
  change: number
  five: number
  price: number
  trend?: number[]
}
export interface Sector extends IndexQuote {
  net: number
  leader: string
  leaderCode: string
  leaderChange: number
  count: number
  active: number
}
export interface RotationSnapshot {
  codes: string[]
  version: string
  asOf: string
  tradeDate: string
  fundsFetchedAt: string
  turnover: number | null
  sectors: Sector[]
  indices: IndexQuote[]
  styles: IndexQuote[]
  north: { date: string; sh: number; sz: number; total: number }[]
}
