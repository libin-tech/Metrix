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

export const wyckoffLabels = {
  zh: {
    stages: {
      accumulation: '吸筹特征',
      distribution: '派发特征',
      reaccumulation: '再吸筹特征',
      redistribution: '再派发特征',
      undetermined: '阶段未确认',
      insufficient: '样本不足',
    },
    events: {
      spring: '春天（下探支撑回升）',
      upthrust: '上冲回落',
      strength: '强势突破',
      weakness: '弱势跌破',
      sellingClimax: '潜在卖出高潮',
      buyingClimax: '潜在买入高潮',
    },
  },
  en: {
    stages: {
      accumulation: 'Accumulation characteristics',
      distribution: 'Distribution characteristics',
      reaccumulation: 'Reaccumulation characteristics',
      redistribution: 'Redistribution characteristics',
      undetermined: 'Phase unconfirmed',
      insufficient: 'Insufficient samples',
    },
    events: {
      spring: 'Spring (support recovery)',
      upthrust: 'Upthrust',
      strength: 'Sign of strength',
      weakness: 'Sign of weakness',
      sellingClimax: 'Potential selling climax',
      buyingClimax: 'Potential buying climax',
    },
  },
}
