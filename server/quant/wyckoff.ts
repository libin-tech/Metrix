import type {
  WyckoffAnalysis,
  WyckoffEvent,
  WyckoffPoint,
  WyckoffSignal,
  WyckoffStage,
} from '../../shared/wyckoff.js'

const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const levels = (points: WyckoffPoint[]) => ({
  support: Math.min(...points.map((point) => point.low)),
  resistance: Math.max(...points.map((point) => point.high)),
})
const ratio = (value: number, reference: number) => (reference > 0 ? value / reference : null)

function event(
  point: WyckoffPoint,
  previous: WyckoffPoint,
  support: number,
  resistance: number,
  volumeRatio: number | null,
  typicalSpread: number,
): WyckoffEvent | null {
  const spread = point.high - point.low
  const closeLocation = spread > 0 ? (point.close - point.low) / spread : 0.5
  if (point.low < support && point.close > support && point.close > previous.close && closeLocation >= 0.5)
    return 'spring'
  if (
    point.high > resistance &&
    point.close < resistance &&
    point.close < previous.close &&
    closeLocation <= 0.5
  )
    return 'upthrust'
  if (volumeRatio == null || volumeRatio < 1.5) return null
  if (point.close > resistance) return 'strength'
  if (point.close < support) return 'weakness'
  if (
    volumeRatio >= 2 &&
    spread >= typicalSpread * 1.5 &&
    point.close < previous.close &&
    closeLocation >= 0.35
  )
    return 'sellingClimax'
  if (
    volumeRatio >= 2 &&
    spread >= typicalSpread * 1.5 &&
    point.close > previous.close &&
    closeLocation <= 0.65
  )
    return 'buyingClimax'
  return null
}

export function analyzeWyckoff(points: WyckoffPoint[]): WyckoffAnalysis {
  const signals: WyckoffSignal[] = []
  for (let i = 40; i < points.length; i++) {
    const preceding = points.slice(i - 40, i)
    const { support, resistance } = levels(preceding)
    const recent = preceding.slice(-20)
    const volumeRatio = ratio(points[i].volume, average(recent.map((point) => point.volume)))
    const candidate = event(
      points[i],
      points[i - 1],
      support,
      resistance,
      volumeRatio,
      average(recent.map((point) => point.high - point.low)),
    )
    if (candidate)
      signals.push({
        date: points[i].date,
        event: candidate,
        price: points[i].close,
        volumeRatio,
        support,
        resistance,
      })
  }
  const last = points.at(-1)
  if (!last || points.length < 101)
    return {
      stage: 'insufficient',
      support: null,
      resistance: null,
      position: null,
      priorReturn: null,
      rangeWidth: null,
      volumeBalance: null,
      volumeRatio: null,
      signals,
    }
  // The latest observation is excluded from the 60-session range and preceding 40-session trend.
  const range = points.slice(-61, -1)
  const { support, resistance } = levels(range)
  const before = points.at(-101)!
  const priorReturn = (range[0].close / before.close - 1) * 100
  const rangeWidth = (resistance / support - 1) * 100
  const position = resistance > support ? (last.close - support) / (resistance - support) : null
  const recent = points.slice(-21)
  let upVolume = 0,
    downVolume = 0
  for (let i = 1; i < recent.length; i++) {
    if (recent[i].close > recent[i - 1].close) upVolume += recent[i].volume
    if (recent[i].close < recent[i - 1].close) downVolume += recent[i].volume
  }
  const volumeBalance =
    upVolume + downVolume > 0 ? (100 * (upVolume - downVolume)) / (upVolume + downVolume) : null
  const volumeRatio = ratio(last.volume, average(recent.slice(0, -1).map((point) => point.volume)))
  const latestSignals = signals.filter((signal) => signal.date >= recent[0].date)
  const supporting = latestSignals.filter((signal) =>
    ['spring', 'strength', 'sellingClimax'].includes(signal.event),
  ).length
  const weakening = latestSignals.filter((signal) =>
    ['upthrust', 'weakness', 'buyingClimax'].includes(signal.event),
  ).length
  const demand = (volumeBalance ?? 0) >= 10 && supporting >= weakening
  const supply = (volumeBalance ?? 0) <= -10 && weakening >= supporting
  let stage: WyckoffStage = 'undetermined'
  if (rangeWidth <= 30 && Math.abs(priorReturn) >= 8) {
    if (demand && (position ?? 0.5) >= 0.4) stage = priorReturn < 0 ? 'accumulation' : 'reaccumulation'
    else if (supply && (position ?? 0.5) <= 0.6) stage = priorReturn > 0 ? 'distribution' : 'redistribution'
  }
  return {
    stage,
    support,
    resistance,
    position,
    priorReturn,
    rangeWidth,
    volumeBalance,
    volumeRatio,
    signals,
  }
}
