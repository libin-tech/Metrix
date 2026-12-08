export function withDailyChanges(bars) {
  return bars.map((bar, index) => {
    const previousClose = Number(bars[index - 1]?.close)
    const changePct = !Number.isFinite(previousClose) || previousClose === 0 || bar.close == null
      ? null
      : (Number(bar.close) / previousClose - 1) * 100
    return {...bar, changePct}
  })
}

export function movingAverageSeries(bars, period) {
  return bars.map((_, index) => {
    if (index < period - 1) return null

    const closes = bars.slice(index - period + 1, index + 1).map(bar => bar.close)
    if (closes.some(close => close == null || !Number.isFinite(Number(close)))) return null

    return closes.reduce((sum, close) => sum + Number(close), 0) / period
  })
}

export const formatPrice = value => value == null ? '—' : Number(value).toFixed(2)
export const formatPercent = value => value == null ? '—' : `${Number(value).toFixed(2)}%`
export const signedPercent = value => value == null ? '—' : `${Number(value) >= 0 ? '+' : ''}${formatPercent(value)}`
export const formatQuoteAmount = (value, unit) => value == null ? '—' : `${(Number(value) / 100000000).toFixed(2)}${unit}`

export function changeClass(value) {
  if (value > 0) return 'positive'
  return value < 0 ? 'negative' : ''
}
