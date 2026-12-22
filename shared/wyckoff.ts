import type { SpreadHistory } from './priceSpread.js'

export interface WyckoffQuery {
  code: string
  start: string
  end: string
}

export interface WyckoffPoint {
  date: string
  open: number
  high: number
  low: number
  close: number
  volume: number
}

export type WyckoffStage =
  'accumulation' | 'distribution' | 'reaccumulation' | 'redistribution' | 'undetermined' | 'insufficient'
export type WyckoffEvent = 'spring' | 'upthrust' | 'strength' | 'weakness' | 'sellingClimax' | 'buyingClimax'
export interface WyckoffSignal {
  date: string
  event: WyckoffEvent
  price: number
  volumeRatio: number | null
  support: number
  resistance: number
}
export interface WyckoffAnalysis {
  stage: WyckoffStage
  support: number | null
  resistance: number | null
  position: number | null
  priorReturn: number | null
  rangeWidth: number | null
  volumeBalance: number | null
  volumeRatio: number | null
  signals: WyckoffSignal[]
}
export interface WyckoffResult extends WyckoffAnalysis {
  query: WyckoffQuery
  coverage: SpreadHistory
  adjustmentBasis: 'corporateActions' | 'provider'
  points: WyckoffPoint[]
}
