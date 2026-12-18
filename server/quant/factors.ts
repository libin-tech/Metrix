import { macdHistory } from '../../shared/technical.js'
import {
  defaultTailConfig,
  type DailyBar,
  type FactorRow,
  type FactorScoreDetail,
  type FactorValues,
  type StockMeta,
  type MinuteBar,
  type TailConfig,
  type TailResult,
} from '../../shared/quant.js'

export const numeric = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null
const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
const percent = (current: number, previous: number | null) =>
  previous != null && previous > 0 ? (current / previous - 1) * 100 : null
const clamp = (value: number) => Math.max(0, Math.min(100, value))
const average = (values: number[], n: number) => (values.length >= n ? mean(values.slice(-n)) : null)
function ema(values: number[], n: number) {
  if (values.length < n) return null
  return values.reduce((previous, value) => previous + ((value - previous) * 2) / (n + 1))
}
function rsi(values: number[], n: number) {
  if (values.length <= n) return null
  const moves = values.slice(1).map((value, i) => value - values[i])
  let gain = mean(moves.slice(0, n).map((value) => Math.max(value, 0)))
  let loss = mean(moves.slice(0, n).map((value) => Math.max(-value, 0)))
  for (const move of moves.slice(n)) {
    gain = (gain * (n - 1) + Math.max(move, 0)) / n
    loss = (loss * (n - 1) + Math.max(-move, 0)) / n
  }
  return gain + loss === 0 ? 50 : (100 * gain) / (gain + loss)
}
function kdj(bars: DailyBar[]) {
  if (bars.length < 10) return null
  let k = 50,
    d = 50,
    previous = false
  for (let i = 8; i < bars.length; i++) {
    const last = bars.slice(i - 8, i + 1)
    const high = Math.max(...last.map((b) => (b.high * b.adjusted) / b.close))
    const low = Math.min(...last.map((b) => (b.low * b.adjusted) / b.close))
    const rsv = high === low ? 50 : ((bars[i].adjusted - low) / (high - low)) * 100
    previous = k > d
    k = (k * 2) / 3 + rsv / 3
    d = (d * 2) / 3 + k / 3
  }
  return { k, d, j: 3 * k - 2 * d, cross: !previous && k > d }
}

function macdBottomDivergence(closes: number[], macd: ReturnType<typeof macdHistory>) {
  if (macd.length < 35) return null
  const lows: number[] = []
  for (let i = Math.max(2, closes.length - 60); i < closes.length - 2; i++) {
    if (
      closes[i] <= closes[i - 2] &&
      closes[i] <= closes[i - 1] &&
      closes[i] < closes[i + 1] &&
      closes[i] < closes[i + 2]
    )
      lows.push(i)
  }
  const [previous, latest] = lows.slice(-2)
  return (
    previous != null &&
    latest != null &&
    closes[latest] < closes[previous] &&
    macd[latest].dif > macd[previous].dif &&
    closes.at(-1)! >= closes[latest]
  )
}

export function dailyPatternFactors(
  closes: number[],
  bullishCandles: boolean[],
  macd = closes.length >= 35 ? macdHistory(closes) : [],
) {
  const close = closes.at(-1)
  const ma6 = average(closes, 6)
  let bullishCandleDays = 0
  for (let i = bullishCandles.length - 1; i >= 0 && bullishCandles[i]; i--) bullishCandleDays++
  return {
    bullishCandleDays,
    bias6: close == null ? null : percent(close, ma6),
    macdBottomDivergence: macdBottomDivergence(closes, macd),
  }
}

export function dailyFactors(history: DailyBar[], meta?: StockMeta): FactorRow {
  const bar = history.at(-1)!
  const closes = history.map((row) => row.adjusted)
  const volumes = history.map((row) => row.volume)
  const scale = bar.close / bar.adjusted
  const values: FactorValues = {
    market: bar.code.slice(-2),
    close: bar.close,
    open: bar.open,
    high: bar.high,
    low: bar.low,
    changePct: percent(bar.close, bar.prevClose),
    openPct: percent(bar.open, bar.prevClose),
    amplitude: bar.prevClose ? ((bar.high - bar.low) / bar.prevClose) * 100 : null,
    volume: bar.volume,
    amount: bar.amount == null ? null : bar.amount / 1e8,
    pe: bar.pe,
    pb: bar.pb,
    ps: bar.ps,
    pcf: bar.pcf,
    floatCap: bar.floatCap,
    marketCap: bar.marketCap,
    turnoverRate: bar.turnoverRate,
    isSt: bar.isSt,
    industry: meta?.industry || null,
    concept: meta?.concept || null,
    listingYears:
      meta?.listed && meta.listed <= bar.date
        ? (Date.parse(bar.date) - Date.parse(meta.listed)) / 31557600000
        : null,
  }
  for (const n of [5, 10, 20, 60])
    values['return' + n] = history.length > n ? percent(bar.adjusted, closes.at(-1 - n)!) : null
  for (const n of [5, 10, 20, 30, 60, 120, 250]) {
    const ma = average(closes, n)
    values['ma' + n] = ma == null ? null : ma * scale
  }
  for (const n of [5, 10, 20, 60]) {
    const value = ema(closes, n)
    values['ema' + n] = value == null ? null : value * scale
  }
  for (const n of [6, 12, 24]) values['rsi' + n] = rsi(closes, n)
  for (const n of [5, 10, 20]) values['volumeMa' + n] = average(volumes, n)
  const previousVolume = average(volumes.slice(0, -1), 5)
  values.volumeRatio = previousVolume && previousVolume > 0 ? bar.volume / previousVolume : null
  const ma5 = numeric(values.ma5),
    ma10 = numeric(values.ma10),
    ma20 = numeric(values.ma20)
  values.bullishMa = ma5 == null || ma10 == null || ma20 == null ? null : ma5 > ma10 && ma10 > ma20
  values.breakout20 =
    history.length < 21
      ? null
      : bar.adjusted > Math.max(...history.slice(-21, -1).map((row) => (row.high * row.adjusted) / row.close))
  let positive = 0
  for (let i = history.length - 1; i > 0 && closes[i] > closes[i - 1]; i--) positive++
  values.positiveDays = positive
  if (ma20 != null) {
    const band = Math.sqrt(mean(closes.slice(-20).map((value) => (value * scale - ma20) ** 2))) * 2
    Object.assign(values, { bollUpper: ma20 + band, bollMiddle: ma20, bollLower: ma20 - band })
  }
  const macd = history.length >= 35 ? macdHistory(closes) : []
  Object.assign(
    values,
    dailyPatternFactors(
      closes,
      history.map((bar) => bar.open > 0 && bar.close > bar.open),
      macd,
    ),
  )
  if (macd.length) {
    const [previous, latest] = macd.slice(-2)
    Object.assign(values, {
      dif: latest.dif * scale,
      dea: latest.dea * scale,
      macd: latest.histogram * scale,
      macdCross: previous.dif <= previous.dea && latest.dif > latest.dea,
    })
  }
  const state = kdj(history)
  if (state) Object.assign(values, { kdjK: state.k, kdjD: state.d, kdjJ: state.j, kdjCross: state.cross })
  return { code: bar.code, name: meta?.name || bar.code, date: bar.date, values, score: null }
}

const tailScoreFactors = [
  ['volumePriceScore', 'volumePrice'],
  ['trendScore', 'trend'],
  ['closingTrendScore', 'intraday'],
  ['volumeScore', 'volume'],
] as const

const totalTailWeight = (weights: TailConfig['weights']) =>
  Object.values(weights).reduce((sum, weight) => sum + weight, 0)

export function tailScoreBreakdown(values: FactorValues, weights?: TailConfig['weights']) {
  const total = weights ? totalTailWeight(weights) : 0
  const components = tailScoreFactors.flatMap(([factor, key]) => {
    const score = numeric(values[factor])
    return score == null ? [] : [{ factor, score, weight: weights && total > 0 ? weights[key] : null }]
  })
  const details: FactorScoreDetail[] = components.map(({ factor, score, weight }) => ({
    factor,
    value: score,
    direction: 'desc',
    score,
    weightPercent: weight == null ? null : (weight * 100) / total,
    contribution: weight == null ? null : (score * weight) / total,
  }))
  const score =
    total > 0 && components.length === tailScoreFactors.length
      ? Math.round(
          (components.reduce((sum, item) => sum + item.score * (item.weight ?? 0), 0) / total) * 100,
        ) / 100
      : null
  return { score, details }
}

export function restoreTailScoreDetails(
  result: TailResult,
  currentWeights: TailConfig['weights'],
): TailResult {
  if (result.rows.every((row) => row.scoreDetails?.length)) return result
  const candidates = result.scoreWeights ? [result.scoreWeights] : [defaultTailConfig.weights, currentWeights]
  const matching = candidates.filter((weights) =>
    result.rows.every(
      (row) => row.score != null && tailScoreBreakdown(row.values, weights).score === row.score,
    ),
  )
  const shares = new Set(
    matching.map((weights) =>
      tailScoreFactors.map(([, key]) => weights[key] / totalTailWeight(weights)).join(','),
    ),
  )
  const weights = shares.size === 1 ? matching[0] : undefined
  return {
    ...result,
    rows: result.rows.map((row) =>
      row.scoreDetails?.length
        ? row
        : {
            ...row,
            scoreDetails: tailScoreBreakdown(row.values, weights).details,
            scoreWeightSource: weights ? (result.scoreWeights ? undefined : 'matched-config') : 'unavailable',
          },
    ),
  }
}

export function intradayFactors(
  row: FactorRow,
  bars: MinuteBar[],
  earlierVolumes: number[],
  settings: TailConfig,
  cumulativeVolume?: number,
) {
  const latest = bars.at(-1)
  if (!latest || bars.length < 7 || earlierVolumes.length < 5) return row
  const volume = bars.reduce((sum, point) => sum + point.volume, 0)
  const ratio = (cumulativeVolume ?? volume) / mean(earlierVolumes)
  const minute = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3))
  const last30 = bars.filter((point) => minute(point.time) >= minute(latest.time) - 30)
  const reference = last30[0]
  if (!reference || minute(latest.time) - minute(reference.time) < 25 || !Number.isFinite(ratio)) return row
  const change = percent(latest.price, reference.price)!
  const groups = new Map<number, { close: number; volume: number }>()
  for (const point of bars) {
    const slot = Math.ceil(minute(point.time) / 5)
    const current = groups.get(slot)
    groups.set(slot, { close: point.price, volume: (current?.volume ?? 0) + point.volume })
  }
  const intervals = [...groups.values()]
  const up: number[] = [],
    down: number[] = []
  for (let i = 1; i < intervals.length; i++) {
    const current = intervals[i],
      previous = intervals[i - 1]
    if (current.close > previous.close) up.push(current.volume)
    else if (current.close < previous.close) down.push(current.volume)
  }
  if (!up.length) return row
  const upMean = mean(up),
    downMean = down.length ? mean(down) : 0
  const weightedAmount = bars.reduce((sum, point) => sum + (point.amount ?? point.price * point.volume), 0)
  const vwap = volume > 0 ? weightedAmount / volume : latest.price
  const priceStrength = clamp(50 + (latest.price / vwap - 1) * 2500 + change * 12)
  const ma5 = numeric(row.values.ma5),
    ma20 = numeric(row.values.ma20)
  const movingAverage = ma5 != null && ma20 != null ? clamp(50 + (ma5 / ma20 - 1) * 1000) : 0
  const cooperation = downMean > 0 ? clamp(50 + (upMean / downMean - 1) * 35) : 100
  const volumeScore = clamp(100 - Math.abs(ratio - (settings.volumeMin + settings.volumeMax) / 2) * 50)
  Object.assign(row.values, {
    intradayRatio: ratio,
    intradayTrend: change,
    volumeTrend: upMean > downMean && latest.price > vwap && change > 0,
    volumePriceScore: cooperation,
    trendScore: movingAverage,
    closingTrendScore: priceStrength,
    volumeScore,
  })
  row.values.tailScore = tailScoreBreakdown(row.values, settings.weights).score
  return row
}
