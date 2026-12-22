type Bar = {close: number}
type Value = number | string | null | undefined
export function priceChangePct(price: Value, previousClose: Value) {
  const current = Number(price)
  const previous = Number(previousClose)
  if (price == null || !Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null
  return (current / previous - 1) * 100
}

export function withDailyChanges<T extends Bar>(bars: T[]) {
  return bars.map((bar, index) => ({...bar, changePct: priceChangePct(bar.close, bars[index - 1]?.close)}))
}

export function movingAverageSeries(bars: Bar[], period: number) {
  return bars.map((_, index) => {
    if (index < period - 1) return null

    const closes = bars.slice(index - period + 1, index + 1).map(bar => bar.close)
    if (closes.some(close => close == null || !Number.isFinite(Number(close)))) return null

    return closes.reduce((sum, close) => sum + Number(close), 0) / period
  })
}

export const formatPrice = (value: Value) => value == null ? '—' : Number(value).toFixed(2)
export const formatPercent = (value: Value) => value == null ? '—' : `${Number(value).toFixed(2)}%`
export const signedPercent = (value: Value) => value == null ? '—' : `${Number(value) >= 0 ? '+' : ''}${formatPercent(value)}`
export const formatQuoteAmount = (value: Value, unit: string) => value == null ? '—' : `${(Number(value) / 100000000).toFixed(2)}${unit}`

export function changeClass(value: number) {
  if (value > 0) return 'positive'
  return value < 0 ? 'negative' : ''
}
