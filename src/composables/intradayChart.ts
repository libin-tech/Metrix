import { changeClass, priceChangePct } from './dailyCandles'

export const tradingMinutes = () => {
  const sessions = [{start: 570, end: 690}, {start: 780, end: 900}]
  return sessions.flatMap(({start, end}) => Array.from({length: end - start + 1}, (_, index) => {
    const minute = start + index
    return `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`
  }))
}

export const buildIntradaySeries = (points: {time: string, price: number, volume: number | null, averagePrice?: number | null}[] = [], prevClose: number | null = null) => {
  const byTime = new Map(points.map(point => [point.time, point]))
  let previousPrice = prevClose
  return tradingMinutes().map(time => {
    const point = byTime.get(time)
    if (!point) return {time, price: null, volume: null, averagePrice: null, changePct: null, volumeChangePct: null}
    const volumeChangePct = priceChangePct(point.price, previousPrice)
    if (Number.isFinite(point.price) && point.price > 0) previousPrice = point.price
    return {...point, averagePrice: point.averagePrice ?? null, changePct: priceChangePct(point.price, prevClose), volumeChangePct}
  })
}

export function intradayPriceScale(prices: readonly (number | null)[], prevClose: number | null = null) {
  if (prevClose == null || !Number.isFinite(prevClose) || prevClose <= 0) return null
  const deviations = prices.filter((price): price is number => price != null && Number.isFinite(price))
    .map(price => Math.abs(price - prevClose))
  const deviation = Math.max(0, ...deviations)
  const interval = Math.max(0.01, Math.ceil(Math.max(deviation / 2, prevClose / 10000) * 100) / 100)
  return {
    min: Math.max(0, Number((prevClose - interval * 2).toFixed(10))),
    max: Number((prevClose + interval * 2).toFixed(10)),
    interval,
  }
}

export function intradayPriceSegments(previousChange: number | null, currentChange: number | null) {
  const from = previousChange ?? 0
  const to = currentChange ?? 0
  const fromDirection = changeClass(from)
  const toDirection = changeClass(to)
  if (fromDirection && toDirection && fromDirection !== toDirection) {
    const crossing = from / (from - to)
    return [
      {start: 0, end: crossing, direction: fromDirection},
      {start: crossing, end: 1, direction: toDirection},
    ]
  }
  return [{start: 0, end: 1, direction: fromDirection || toDirection}]
}
