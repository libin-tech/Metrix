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
function rsiHistory(values: number[], n: number): (number | null)[] {
  const result: (number | null)[] = Array(Math.min(values.length, n)).fill(null)
  if (values.length <= n) return result
  const moves = values.slice(1).map((value, i) => value - values[i])
  let gain = mean(moves.slice(0, n).map((value) => Math.max(value, 0)))
  let loss = mean(moves.slice(0, n).map((value) => Math.max(-value, 0)))
  const value = () => (gain + loss === 0 ? 50 : (100 * gain) / (gain + loss))
  result.push(value())
  for (const move of moves.slice(n)) {
    gain = (gain * (n - 1) + Math.max(move, 0)) / n
    loss = (loss * (n - 1) + Math.max(-move, 0)) / n
    result.push(value())
  }
  return result
}
function kdjHistory(bars: DailyBar[]) {
  const result: ({ k: number; d: number; j: number } | null)[] = Array(Math.min(bars.length, 8)).fill(null)
  let k = 50,
    d = 50
  for (let i = 8; i < bars.length; i++) {
    const last = bars.slice(i - 8, i + 1)
    const high = Math.max(...last.map((b) => (b.high * b.adjusted) / b.close))
    const low = Math.min(...last.map((b) => (b.low * b.adjusted) / b.close))
    const rsv = high === low ? 50 : ((bars[i].adjusted - low) / (high - low)) * 100
    k = (k * 2) / 3 + rsv / 3
    d = (d * 2) / 3 + k / 3
    result.push({ k, d, j: 3 * k - 2 * d })
  }
  return result
}

function divergence(
  closes: number[],
  indicator: (number | null)[],
  lookback: number,
  direction: 1 | -1,
): boolean | null {
  if (closes.length < 35 || indicator.length !== closes.length) return null
  const pivots: number[] = []
  const price = (i: number) => closes[i] * direction
  for (let i = Math.max(2, closes.length - lookback); i < closes.length - 2; i++) {
    if (
      price(i) <= price(i - 2) &&
      price(i) <= price(i - 1) &&
      price(i) < price(i + 1) &&
      price(i) < price(i + 2)
    )
      pivots.push(i)
  }
  const [previous, latest] = pivots.slice(-2)
  if (previous == null || latest == null) return false
  const earlier = indicator[previous],
    later = indicator[latest]
  if (earlier == null || later == null) return null
  return (
    price(latest) < price(previous) &&
    later * direction > earlier * direction &&
    price(closes.length - 1) >= price(latest)
  )
}
function divergenceFactors(key: string, closes: number[], indicator: (number | null)[], lookback: number) {
  const bottom = divergence(closes, indicator, lookback, 1)
  const top = divergence(closes, indicator, lookback, -1)
  return {
    [key + 'BottomDivergence']: bottom,
    [key + 'TopDivergence']: top,
    [key + 'BottomDivergence60']: lookback === 60 ? bottom : divergence(closes, indicator, 60, 1),
    [key + 'TopDivergence60']: lookback === 60 ? top : divergence(closes, indicator, 60, -1),
  }
}
function crossFactors(key: string, fast: (number | null)[], slow: (number | null)[]) {
  const [a, b] = fast.slice(-2),
    [c, d] = slow.slice(-2)
  const available = a != null && b != null && c != null && d != null
  return {
    [key + 'Cross']: available ? a! <= c! && b! > d! : null,
    [key + 'DeadCross']: available ? a! >= c! && b! < d! : null,
  }
}
function streak(lastIndex: number, predicate: (index: number) => boolean, first = 0) {
  let count = 0
  for (let i = lastIndex; i >= first && predicate(i); i--) count++
  return count
}
function pricePositionDays(closes: number[], high: boolean) {
  if (closes.length < 60) return null
  return streak(
    closes.length - 1,
    (i) => {
      const window = closes.slice(i - 59, i + 1),
        min = Math.min(...window),
        max = Math.max(...window)
      if (max === min) return false
      const position = (closes[i] - min) / (max - min)
      return high ? position >= 0.7 : position <= 0.3
    },
    59,
  )
}
function bollinger(values: number[]) {
  const middle = average(values, 20)
  if (middle == null) return null
  const width = Math.sqrt(mean(values.slice(-20).map((value) => (value - middle) ** 2))) * 2
  return { upper: middle + width, middle, lower: middle - width }
}
export const dailyFactorCacheVersion = 2

export function dailyPatternFactors(
  closes: number[],
  bullishCandles: boolean[],
  macd = closes.length >= 35 ? macdHistory(closes) : [],
): FactorValues {
  const close = closes.at(-1)
  return {
    bullishCandleDays: streak(bullishCandles.length - 1, (i) => bullishCandles[i]),
    bias6: close == null ? null : percent(close, average(closes, 6)),
    ...divergenceFactors(
      'macd',
      closes,
      macd.map((point) => point.dif),
      60,
    ),
  }
}

export function sessionFactors(bar: DailyBar, meta?: StockMeta): FactorValues {
  return {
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
    ownershipNature: meta?.ownershipNature || null,
    listingYears:
      meta?.listed && meta.listed <= bar.date
        ? (Date.parse(bar.date) - Date.parse(meta.listed)) / 31557600000
        : null,
  }
}

export function dailyFactors(history: DailyBar[], meta?: StockMeta): FactorRow {
  const bar = history.at(-1)!
  const closes = history.map((row) => row.adjusted)
  const volumes = history.map((row) => row.volume)
  const scale = bar.close / bar.adjusted
  const values: FactorValues = { factorCacheVersion: dailyFactorCacheVersion, ...sessionFactors(bar, meta) }
  for (const n of [1, 5, 10, 20, 60])
    values['return' + n] = history.length > n ? percent(bar.adjusted, closes.at(-1 - n)!) : null
  for (const n of [5, 10, 20, 30, 60, 90, 120, 250]) {
    const ma = average(closes, n)
    values['ma' + n] = ma == null ? null : ma * scale
  }
  for (const n of [5, 10, 12, 20, 30, 60, 90, 250]) {
    const value = ema(closes, n)
    values['ema' + n] = value == null ? null : value * scale
  }
  const rsi6 = rsiHistory(closes, 6),
    rsi12 = rsiHistory(closes, 12),
    rsi24 = rsiHistory(closes, 24)
  Object.assign(values, {
    rsi6: rsi6.at(-1) ?? null,
    rsi12: rsi12.at(-1) ?? null,
    rsi24: rsi24.at(-1) ?? null,
    ...crossFactors('rsi', rsi6, rsi12),
    ...divergenceFactors('rsi', closes, rsi6, 30),
  })
  for (const n of [5, 10, 20]) {
    values['volumeMa' + n] = average(volumes, n)
    const rates = history.slice(-n).map((row) => row.turnoverRate)
    values['turnoverMa' + n] =
      rates.length === n && rates.every((rate): rate is number => rate != null) ? mean(rates) : null
  }
  for (const n of [6, 12, 24]) values['bias' + n] = percent(bar.adjusted, average(closes, n))
  const expma50 = ema(closes, 50)
  values.expma12 = values.ema12
  values.expma50 = expma50 == null ? null : expma50 * scale
  const momentum = closes.slice(12).map((close, index) => (close - closes[index]) * scale)
  values.mtm = momentum.at(-1) ?? null
  values.mtmMa = average(momentum, 6)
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
  values.bearishMa = ma5 == null || ma10 == null || ma20 == null ? null : ma5 < ma10 && ma10 < ma20
  const last = history.length - 1
  const rising = (i: number) => closes[i] > closes[i - 1]
  const falling = (i: number) => closes[i] < closes[i - 1]
  const volumeRising = (i: number) => volumes[i] > volumes[i - 1]
  const volumeFalling = (i: number) => volumes[i] < volumes[i - 1]
  Object.assign(values, {
    positiveDays: streak(last, rising, 1),
    negativeDays: streak(last, falling, 1),
    bullishCandleDays: streak(last, (i) => history[i].close > history[i].open),
    bearishCandleDays: streak(last, (i) => history[i].close < history[i].open),
    smallBearishCandleDays: streak(last, (i) => {
      const row = history[i]
      return row.close < row.open && row.open > 0 && row.close >= row.open * 0.98
    }),
    volumeIncreaseDays: streak(last, volumeRising, 1),
    volumeDecreaseDays: streak(last, volumeFalling, 1),
    priorVolumeDecreaseDays: streak(last - 1, volumeFalling, 1),
    upDays20: history.length > 20 ? closes.slice(-20).filter((_, i) => rising(last - 19 + i)).length : null,
    downDays20:
      history.length > 20 ? closes.slice(-20).filter((_, i) => falling(last - 19 + i)).length : null,
    lowDays: pricePositionDays(closes, false),
    highDays: pricePositionDays(closes, true),
  })
  const band = bollinger(closes),
    previousBand = bollinger(closes.slice(0, -1))
  Object.assign(values, {
    bollUpper: band == null ? null : band.upper * scale,
    bollMiddle: band == null ? null : band.middle * scale,
    bollLower: band == null ? null : band.lower * scale,
    bollUpperBreakout:
      band && previousBand ? bar.adjusted > band.upper && closes.at(-2)! <= previousBand.upper : null,
    bollLowerTouch: band ? bar.low <= band.lower * scale : null,
    bollLowerBreakdown:
      band && previousBand ? bar.adjusted < band.lower && closes.at(-2)! >= previousBand.lower : null,
  })
  const macd = history.length >= 35 ? macdHistory(closes) : []
  const latest = macd.at(-1)
  Object.assign(values, {
    dif: latest ? latest.dif * scale : null,
    dea: latest ? latest.dea * scale : null,
    macd: latest ? latest.histogram * scale : null,
    ...crossFactors(
      'macd',
      macd.map((point) => point.dif),
      macd.map((point) => point.dea),
    ),
    ...divergenceFactors(
      'macd',
      closes,
      macd.map((point) => point.dif),
      60,
    ),
  })
  const kdj = kdjHistory(history),
    state = history.length >= 10 ? kdj.at(-1) : null
  const k = kdj.map((point) => point?.k ?? null),
    d = kdj.map((point) => point?.d ?? null)
  Object.assign(values, {
    kdjK: state?.k ?? null,
    kdjD: state?.d ?? null,
    kdjJ: state?.j ?? null,
    ...crossFactors('kdj', k, d),
    ...divergenceFactors('kdj', closes, k, 30),
  })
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

export function completeClosingMinutes(bars: MinuteBar[], close: number, dailyVolume: number) {
  const last = bars.at(-1)
  if (!last || bars.length < 7 || bars[0].time > '09:35' || last.time < '15:00' || !(dailyVolume > 0))
    return false
  const volume = bars.reduce((sum, bar) => sum + bar.volume, 0)
  const difference = Math.abs(volume - dailyVolume)
  const slots = new Set(
    bars.map((bar) => Math.ceil((Number(bar.time.slice(0, 2)) * 60 + Number(bar.time.slice(3))) / 5)),
  )
  const fullSession = [115, 157].every((start) =>
    Array.from({ length: 24 }, (_, index) => start + index).every((slot) => slots.has(slot)),
  )
  return volume > 0 && (fullSession || (difference <= 100 && Math.abs(last.price - close) <= 0.011))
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
  const vwapPremium = vwap > 0 ? (latest.price / vwap - 1) * 100 : null
  const priceStrength = clamp(50 + (latest.price / vwap - 1) * 2500 + change * 12)
  const ma5 = numeric(row.values.ma5),
    ma20 = numeric(row.values.ma20)
  const movingAverage = ma5 != null && ma20 != null ? clamp(50 + (ma5 / ma20 - 1) * 1000) : 0
  const cooperation = downMean > 0 ? clamp(50 + (upMean / downMean - 1) * 35) : 100
  const volumeScore = clamp(100 - Math.abs(ratio - (settings.volumeMin + settings.volumeMax) / 2) * 50)
  Object.assign(row.values, {
    intradayRatio: ratio,
    intradayTrend: change,
    vwapPremium,
    volumeTrend: upMean > downMean && latest.price > vwap && change > 0,
    volumePriceScore: cooperation,
    trendScore: movingAverage,
    closingTrendScore: priceStrength,
    volumeScore,
  })
  row.values.tailScore = tailScoreBreakdown(row.values, settings.weights).score
  return row
}
