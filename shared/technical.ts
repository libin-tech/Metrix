interface PriceBar {
  close: number
  volume: number | null
}

export const performanceYears = [1, 3, 5, 10] as const

export function yearsBefore(day: string, years: number) {
  const [year, month, date] = day.split('-').map(Number)
  const pastYear = year - years
  const lastDayOfMonth = new Date(Date.UTC(pastYear, month, 0)).getUTCDate()
  return new Date(Date.UTC(pastYear, month - 1, Math.min(date, lastDayOfMonth))).toISOString().slice(0, 10)
}

const average = (values: number[]) => values.reduce((total, value) => total + value, 0) / values.length
const changes = (values: number[]) => values.slice(1).map((value, index) => (value / values[index] - 1) * 100)
const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value))
const score = (value: number) => Math.round(Math.max(0, Math.min(100, value)))

export function macdHistory(closes: number[]) {
  let fast = closes[0], slow = fast, dea = 0
  return closes.map((close) => {
    fast += (close - fast) * 2 / 13
    slow += (close - slow) * 2 / 27
    const dif = fast - slow
    dea += (dif - dea) * 0.2
    return { dif, dea, histogram: 2 * (dif - dea) }
  })
}

export const strengthWeights = { movingAverage: .3, price: .15, volume: .2, rsi: .2, macd: .15 } as const

function movingAverageScore(closes: number[]) {
  if (closes.length < 125) return null
  const windows = [5, 10, 20, 60, 120]
  const latest = windows.map((size) => average(closes.slice(-size)))
  const previous = windows.map((size) => average(closes.slice(-size - 5, -5)))
  const alignment = average(latest.slice(1).map((value, index) => Math.sign(latest[index] - value)))
  const slope = average(latest.map((value, index) => clamp((value / previous[index] - 1) * 50, 1)))
  const collaboration = average(latest.map((value) => Math.sign(closes.at(-1)! - value)))
  return score(50 + 20 * alignment + 20 * slope + 10 * collaboration)
}

function volumeScore(volumes: (number | null)[], returns: number[]) {
  const valid = volumes.slice(-23)
  if (valid.length < 23 || !valid.every((value): value is number => value != null && value > 0)) return null
  const recentChanges = changes(valid.slice(-6))
  const recentReturns = returns.slice(-5)
  const daily = valid.slice(-3).map((volume, index) => volume / average(valid.slice(index, index + 20)))
  const effective = daily.map((multiple, index) => multiple >= 1.3 ? Math.sign(recentReturns[index + 2]) : 0)
  const cooperation = average(daily.map((multiple, index) => Math.sign(recentReturns[index + 2]) * clamp(multiple - 1, 1)))
  return score(50 + clamp(average(recentChanges) / 5, 10) * Math.sign(average(recentReturns)) +
    25 * average(effective) + 15 * cooperation)
}

function rsiValue(closes: number[]) {
  if (closes.length < 15) return null
  const moves = closes.slice(1).map((close, index) => close - closes[index])
  const gain = (move: number) => Math.max(0, move)
  const loss = (move: number) => Math.max(0, -move)
  let gains = average(moves.slice(0, 14).map(gain))
  let losses = average(moves.slice(0, 14).map(loss))
  for (const move of moves.slice(14)) {
    gains = (gains * 13 + gain(move)) / 14
    losses = (losses * 13 + loss(move)) / 14
  }
  return gains + losses === 0 ? 50 : 100 * gains / (gains + losses)
}

export function technicalStrength(bars: PriceBar[]) {
  const closes = bars.map(({ close }) => close)
  const returns = changes(closes)
  const rsi = rsiValue(closes)
  let macd = null
  if (closes.length >= 35) {
    const [previous, current] = macdHistory(closes).slice(-2)
    const direction = Math.sign(current.dif - current.dea)
    const crossover = direction - Math.sign(previous.dif - previous.dea)
    const position = (Math.sign(current.dif) + Math.sign(current.dea)) / 2
    const momentum = clamp((current.histogram - previous.histogram) / closes.at(-1)! * 500, 1)
    macd = score(50 + 17 * direction + 6 * crossover + 13 * position + 8 * momentum)
  }
  const scores = {
    movingAverage: movingAverageScore(closes),
    price: returns.length < 5 ? null : score(50 + clamp(6 * average(returns.slice(-5)), 30) + clamp(3 * returns.at(-1)!, 20)),
    volume: volumeScore(bars.map(({ volume }) => volume), returns),
    rsi: rsi == null ? null : score(50 + (rsi - 50) * 1.25),
    macd,
  }
  const parts = Object.entries(strengthWeights).map(([name, weight]) => ({ value: scores[name as keyof typeof scores], weight }))
  const total = parts.every(({ value }) => value != null)
    ? Number(parts.reduce((sum, { value, weight }) => sum + value! * weight, 0).toFixed(2)) : null
  return { scores, total, rsi }
}

interface DatedClose {
  date: string
  close: number
}

export function pricePerformance(bars: readonly DatedClose[], days: number) {
  if (bars.length <= days) return null
  const window = bars.slice(-days - 1)
  if (window.some(({ close }) => !Number.isFinite(close) || close <= 0)) return null
  const start = window[0], end = window.at(-1)!
  let peakIndex = 0, drawdown = 0
  let drawdownPeriod: { peak: DatedClose; trough: DatedClose; tradingDays: number } | null = null
  for (const [index, bar] of window.entries()) {
    if (bar.close > window[peakIndex].close) peakIndex = index
    const peak = window[peakIndex]
    const decline = (1 - bar.close / peak.close) * 100
    if (decline <= drawdown) continue
    drawdown = decline
    drawdownPeriod = { peak, trough: bar, tradingDays: index - peakIndex }
  }
  return { change: (end.close / start.close - 1) * 100, drawdown, start, end, drawdownPeriod }
}

export function annualPricePerformance(bars: readonly DatedClose[], years: number) {
  const last = bars.at(-1)
  if (!last) return null
  const anniversary = yearsBefore(last.date, years)
  const start = bars.findLastIndex(({ date }) => date <= anniversary)
  if (start < 0) return null
  return pricePerformance(bars, bars.length - start - 1)
}
