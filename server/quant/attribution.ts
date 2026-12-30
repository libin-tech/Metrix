import { drawdownWindow } from '../../shared/backtestDiagnosis.js'
import type {
  Attribution,
  Contribution,
  EquityPoint,
  SignalQuality,
  BacktestTrade,
} from '../../shared/quant.js'
import { roundTradeValue as round } from './tradeExecution.js'

type Lot = { code: string; name: string; industry: string; priorProfit: number }
function totals(values: Contribution[]) {
  const grouped = new Map<string, Contribution>()
  for (const item of values) {
    const old = grouped.get(item.code)
    grouped.set(item.code, { ...item, profit: round((old?.profit ?? 0) + item.profit) })
  }
  return [...grouped.values()].sort((a, b) => b.profit - a.profit)
}

// Return of the benchmark at yesterday's invested weight (cash earns zero), less buy-and-hold.
function timing(equity: EquityPoint[], initial: number) {
  let value = initial
  for (const [i, point] of equity.entries()) {
    if (!point.benchmark) return null
    if (!i) continue
    const previous = equity[i - 1]
    if (!previous.value || !previous.benchmark) return null
    value *= 1 + (previous.invested / previous.value) * (point.benchmark / previous.benchmark - 1)
  }
  return round(((value - equity.at(-1)!.benchmark!) / initial) * 100)
}

export class AttributionLedger {
  readonly quality: SignalQuality[] = []
  private changes: (Contribution & { industry: string; index: number })[] = []
  private slippage = 0
  fill(execution: number, reference: number, shares: number, side: 'buy' | 'sell') {
    this.slippage += round((execution - reference) * shares * (side === 'buy' ? 1 : -1))
  }
  mark(lot: Lot, index: number, profit: number) {
    const change = round(profit - lot.priorProfit)
    lot.priorProfit = profit
    if (change)
      this.changes.push({ code: lot.code, name: lot.name, industry: lot.industry, index, profit: change })
  }
  finish(equity: EquityPoint[], trades: BacktestTrade[], initial: number): Attribution {
    const window = drawdownWindow(equity, initial)
    const stocks = this.changes.map(({ name, code, profit }) => ({ name, code, profit }))
    const period = window
      ? stocks.filter(
          (_, i) => this.changes[i].index > window.start && this.changes[i].index <= window.trough,
        )
      : []
    return {
      stocks: totals(stocks),
      industries: totals(
        this.changes.map(({ industry, profit }) => ({ name: industry, code: industry, profit })),
      ),
      losses: totals(period)
        .filter((row) => row.profit < 0)
        .reverse(),
      fees: round(trades.reduce((n, trade) => n + trade.fee, 0)),
      slippage: round(this.slippage),
      timing: timing(equity, initial),
      quality: this.quality,
    }
  }
}
