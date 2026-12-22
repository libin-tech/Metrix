import type { DailyBar } from '../../shared/quant.js'

type TradingBar = Pick<DailyBar, 'code' | 'date' | 'isSt' | 'prevClose' | 'tradable'>

export const roundTradeValue = (value: number) => Math.round(value * 100) / 100
export const isStar = (code: string) => /^68[89]\d{3}\.SH$/.test(code)
const isChiNext = (code: string) => /^30[01]\d{3}\.SZ$/.test(code)
export const isHistoricalStLimit = (bar: TradingBar) =>
  bar.date < '2026-07-06' && !isStar(bar.code) && !isChiNext(bar.code) && !bar.code.endsWith('.BJ')

function limitRate(bar: TradingBar) {
  if (isStar(bar.code) || (isChiNext(bar.code) && bar.date >= '2020-08-24')) return 0.2
  if (bar.code.endsWith('.BJ')) return 0.3
  // The revised Shanghai and Shenzhen trading rules took effect on 2026-07-06.
  return bar.isSt && isHistoricalStLimit(bar) ? 0.05 : 0.1
}

export function canTrade(bar: TradingBar | undefined, price: number, side: 'buy' | 'sell', noLimit: boolean) {
  if (!bar?.tradable || !(price > 0)) return false
  if (noLimit) return true
  if (!bar.prevClose) return false
  const rate = limitRate(bar),
    upper = roundTradeValue(bar.prevClose * (1 + rate)),
    lower = roundTradeValue(bar.prevClose * (1 - rate))
  // An apparent 5% historical limit price with unknown ST status cannot establish a fill.
  if (
    isHistoricalStLimit(bar) &&
    bar.isSt == null &&
    price === roundTradeValue(bar.prevClose * (side === 'buy' ? 1.05 : 0.95))
  )
    return false
  return side === 'buy' ? price < upper : price > lower
}
