import { AttributionLedger } from './attribution.js'
import { requireValue } from '../core.js'
import { select, completeRows, requiredFactors } from './strategy.js'
import type {
  BacktestParams,
  BacktestResult,
  BacktestTrade,
  DailyBar,
  EquityPoint,
  FactorRow,
  MinuteBar,
} from '../../shared/quant.js'
import type { QuantRepository } from './repository.js'
import type { TailSelection } from './tail.js'
import { canTrade, isHistoricalStLimit, isStar, roundTradeValue as round } from './tradeExecution.js'

interface Position {
  industry: string
  priorProfit: number
  code: string
  name: string
  shares: number
  cost: number
  totalCost: number
  distributions: number
  day: number
  mark: number
  scale: number
  pendingAction: boolean
}
function executionPrice(bar: DailyBar, price: number, slippage: number, side: 'buy' | 'sell') {
  return side === 'buy'
    ? Math.min(round(price * (1 + slippage / 100)), round(bar.high))
    : Math.max(round(price * (1 - slippage / 100)), round(bar.low))
}
function buyQuantity(code: string, budget: number, price: number, commission: number) {
  const star = isStar(code),
    minimum = star ? 200 : 100
  const increment = star || code.endsWith('.BJ') ? 1 : 100
  const available = Math.min(budget - 5, budget / (1 + commission / 100))
  const shares = Math.floor(available / price / increment) * increment
  return shares >= minimum ? shares : 0
}
const average = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length
export class Backtest {
  constructor(
    private repo: QuantRepository,
    private tail: TailSelection,
  ) {}
  async run(
    params: BacktestParams,
    signal: AbortSignal,
    progress: (done: number, total: number) => void,
  ): Promise<BacktestResult> {
    const ledger = new AttributionLedger()
    const dates = (await this.repo.days(params.start, params.end)).map((r) => r.date)
    requireValue(dates.length > 1, '所选区间缺少可用历史行情，请先同步', 409)
    const benchmark = new Map(
      (await this.repo.benchmark(params.benchmark, params.start, params.end)).map((row) => [
        row.date,
        row.close,
      ]),
    )
    const baseline = benchmark.get(dates[0])
    const actions = new Map(
      (await this.repo.corporateActions(params.start, params.end)).map((row) => [
        row.code + '|' + row.day,
        row,
      ]),
    )
    const positions = new Map<string, Position>(),
      names = new Map((await this.repo.meta()).map((row) => [row.code, row.name]))
    const equity: EquityPoint[] = [],
      trades: BacktestTrade[] = [],
      rebalances: { date: string; codes: string[] }[] = [],
      missingDates: string[] = [
        ...[...benchmark.keys()].filter((day) => !dates.includes(day)),
        ...dates.filter((day) => !benchmark.has(day)),
      ]
    const allStocks = new Set<string>()
    const unrestricted = new Set(
      (await this.repo.initialNoLimitSessions(params.start, params.end)).map(
        (row) => `${row.code}|${row.date}`,
      ),
    )
    let cash = params.initialCash,
      peak = cash,
      signalRows: FactorRow[] | null = null
    let mark = new Map<string, DailyBar>()
    const fee = (amount: number, side: 'buy' | 'sell') =>
      round(
        round(Math.max(5, (amount * params.commission) / 100)) +
          (side === 'sell' ? round((amount * params.stampDuty) / 100) : 0),
      )
    for (const [index, day] of dates.entries()) {
      signal.throwIfAborted()
      const daily = await this.repo.dailyOn(day)
      const byCode = new Map(daily.map((bar) => [bar.code, bar]))
      for (const bar of daily) allStocks.add(bar.code)
      // Account for corporate actions before the session's orders and mark-to-market.
      for (const position of positions.values()) {
        const bar = byCode.get(position.code)
        const action = actions.get(position.code + '|' + day)
        if (!bar?.tradable && !action) continue
        const scale = bar?.tradable ? bar.adjusted / bar.close : position.scale
        const adjustment = scale > 0 && position.scale > 0 ? scale / position.scale : 1
        if (action) {
          const originalShares = position.shares
          const income = round(originalShares * action.dividend)
          cash = round(cash + income)
          position.distributions = round(position.distributions + income)
          const inferred =
            action.bonus == null && bar?.prevClose && position.mark > action.dividend
              ? Math.max(0, (position.mark - action.dividend) / bar.prevClose - 1)
              : 0
          const bonus = action.bonus ?? inferred
          position.shares += Math.max(0, Math.floor(originalShares * bonus + 1e-7))
          const allotmentRate = action.allotment ?? 0
          const rightsPrice = allotmentRate > 0 ? (action.allotmentCash ?? 0) / allotmentRate : 0
          const entitlement = Math.floor(originalShares * allotmentRate + 1e-7)
          const purchased =
            rightsPrice > 0 ? Math.min(entitlement, Math.floor(cash / rightsPrice)) : entitlement
          position.shares += purchased
          const rightsCost = round(purchased * rightsPrice)
          cash = round(cash - rightsCost)
          position.totalCost = round(position.totalCost + rightsCost)
          position.mark =
            bar?.prevClose ??
            (position.mark - action.dividend + (action.allotmentCash ?? 0)) / (1 + bonus + allotmentRate)
        } else if (!position.pendingAction && Math.abs(adjustment - 1) > 1e-4) {
          // Legacy price-only histories may reveal an action without a corresponding event.
          missingDates.push(day)
          position.shares = Math.max(1, Math.round(position.shares * adjustment))
          position.mark /= adjustment
        }
        position.cost = position.totalCost / position.shares
        position.scale = scale
        position.pendingAction = !!action && !bar?.tradable
      }
      const sell = (position: Position, reason: string, price: number, time: string) => {
        const bar = byCode.get(position.code)
        if (!bar) return
        const noLimit = unrestricted.has(`${bar.code}|${day}`)
        if (bar.isSt == null && isHistoricalStLimit(bar) && !noLimit) missingDates.push(day)
        if (index <= position.day || !canTrade(bar, price, 'sell', noLimit)) return
        const execution = executionPrice(bar, price, params.slippage, 'sell'),
          amount = round(execution * position.shares),
          cost = fee(amount, 'sell')
        cash = round(cash + amount - cost)
        const profit = round(amount - cost + position.distributions - position.totalCost)
        ledger.mark(position, index, profit)
        ledger.fill(execution, price, position.shares, 'sell')
        trades.push({
          date: day,
          time,
          code: position.code,
          name: position.name,
          side: 'sell',
          shares: position.shares,
          price: execution,
          fee: cost,
          reason,
          profit,
        })
        positions.delete(position.code)
      }
      for (const position of [...positions.values()]) {
        const previous = mark.get(position.code),
          bar = byCode.get(position.code)
        if (!bar) continue
        const pnl = previous
          ? ((position.mark * position.shares + position.distributions) / position.totalCost - 1) * 100
          : 0
        const reason =
          index - position.day >= params.holdingDays
            ? 'expired'
            : params.stopLoss > 0 && pnl <= -params.stopLoss
              ? 'stopLoss'
              : params.takeProfit > 0 && pnl >= params.takeProfit
                ? 'takeProfit'
                : null
        if (reason) sell(position, reason, bar.open, '09:30')
      }
      let selected: FactorRow[] | null = signalRows
      let minutePrices = new Map<string, MinuteBar>()
      if (params.strategy.mode === 'tail' && index % params.rebalanceDays === 0) {
        const result = await this.tail.historical(
          day,
          '14:30',
          params.tailSettings,
          Math.min(params.maxPositions, params.strategy.limit),
          params.strategy,
        )
        if (result.universe === 0 || result.coverage === 0 || result.candidates > result.evaluated)
          missingDates.push(day)
        const coverage = result.factorCoverage
        const missing = { ...coverage?.missing }
        const skipped = result.candidates - result.evaluated
        if (skipped > 0) missing.minuteHistory = skipped
        ledger.quality.push({
          date: day,
          execution: day,
          universe: result.candidates,
          evaluated: coverage?.evaluated ?? 0,
          missing,
          selected: result.rows.length,
          minuteCoverage: result.coverage,
        })
        selected = result.universe && result.coverage > 0 ? result.rows : null
        const bars = await this.repo.minuteNext(day, '14:30', '14:40')
        for (const row of bars)
          if (row.time > '14:30' && !minutePrices.has(row.code)) minutePrices.set(row.code, row)
      }
      if (selected) {
        const net =
          cash +
          [...positions.values()].reduce(
            (sum, position) =>
              sum +
              (params.strategy.mode === 'tail'
                ? (minutePrices.get(position.code)?.price ?? position.mark)
                : (byCode.get(position.code)?.open ?? position.mark)) *
                position.shares,
            0,
          )
        const codes = new Set(selected.map((row) => row.code))
        // Daily signals from the previous close are executable at today's open. Tail signals execute on a later bar.
        for (const position of [...positions.values()]) {
          if (codes.has(position.code)) continue
          const quote = params.strategy.mode === 'tail' ? minutePrices.get(position.code) : undefined
          if (params.strategy.mode === 'tail' && !quote) {
            if (byCode.get(position.code)?.tradable) missingDates.push(day)
            continue
          }
          sell(
            position,
            'rebalance',
            quote?.price ?? byCode.get(position.code)?.open ?? 0,
            quote?.time ?? '09:30',
          )
        }
        const scores = selected.map((r) => Math.max(1, r.score ?? Number(r.values.tailScore ?? 1)))
        const totalScore = scores.reduce((sum, n) => sum + n, 0)
        for (const [order, row] of selected.entries()) {
          if (positions.has(row.code) || positions.size >= params.maxPositions) continue
          const bar = byCode.get(row.code),
            quote = minutePrices.get(row.code)
          const price = params.strategy.mode === 'tail' ? (quote?.price ?? 0) : (bar?.open ?? 0)
          if (params.strategy.mode === 'tail' && !quote) missingDates.push(day)
          if (!bar) continue
          const noLimit = unrestricted.has(`${bar.code}|${day}`)
          if (!canTrade(bar, price, 'buy', noLimit)) continue
          if (bar.isSt == null && isHistoricalStLimit(bar) && !noLimit) missingDates.push(day)
          const weight = params.allocation === 'equal' ? 1 / params.maxPositions : scores[order] / totalScore
          const budget = Math.min(cash, net * Math.min(weight, params.maxWeight / 100))
          const fill = executionPrice(bar, price, params.slippage, 'buy')
          const shares = buyQuantity(bar.code, budget, fill, params.commission)
          const amount = round(fill * shares),
            commission = fee(amount, 'buy')
          if (shares <= 0 || round(amount + commission) > budget || round(amount + commission) > cash)
            continue
          cash = round(cash - amount - commission)
          ledger.fill(fill, price, shares, 'buy')
          positions.set(row.code, {
            industry: String(row.values.csrcIndustry || row.values.industry || ''),
            priorProfit: 0,
            code: row.code,
            name: names.get(row.code) ?? row.name,
            shares,
            cost: fill,
            totalCost: round(amount + commission),
            distributions: 0,
            day: index,
            mark: price,
            scale: bar.adjusted / bar.close,
            pendingAction: false,
          })
          trades.push({
            date: day,
            time: quote?.time ?? '09:30',
            code: row.code,
            name: row.name,
            side: 'buy',
            shares,
            price: fill,
            fee: commission,
            reason: 'signal',
          })
        }
        rebalances.push({ date: day, codes: [...codes] })
      }
      mark = byCode
      for (const position of positions.values()) {
        const quote = byCode.get(position.code)
        if (quote?.tradable && quote.close) position.mark = quote.close
        ledger.mark(
          position,
          index,
          round(position.mark * position.shares + position.distributions - position.totalCost),
        )
      }
      const invested = [...positions.values()].reduce((sum, r) => sum + r.mark * r.shares, 0),
        value = cash + invested
      peak = Math.max(peak, value)
      const indexClose = benchmark.get(day)
      equity.push({
        date: day,
        value: round(value),
        benchmark: baseline && indexClose ? round((indexClose / baseline) * params.initialCash) : null,
        drawdown: round((1 - value / peak) * 100),
        invested: round(invested),
      })
      signalRows = null
      if (params.strategy.mode === 'daily' && index % params.rebalanceDays === 0) {
        const rows = await this.repo.factorRows(
          day,
          params.strategy.codes.length ? params.strategy.codes : undefined,
          requiredFactors(params.strategy),
          true,
        )
        const coverage = completeRows(rows, params.strategy)
        if (!coverage.universe || coverage.evaluated < coverage.universe) missingDates.push(day)
        signalRows = coverage.evaluated
          ? select(rows, params.strategy).slice(0, Math.min(params.maxPositions, params.strategy.limit))
          : null
        ledger.quality.push({
          ...coverage,
          date: day,
          execution: dates[index + 1] ?? null,
          selected: signalRows?.length ?? 0,
        })
      }
      progress(index + 1, dates.length)
    }
    const final = equity.at(-1)!,
      returns = equity.slice(1).map((point, i) => point.value / equity[i].value - 1)
    const mean = average(returns),
      deviation = Math.sqrt(average(returns.map((r) => (r - mean) ** 2)))
    const sells = trades.filter((trade) => trade.profit != null),
      wins = sells.filter((t) => t.profit! > 0),
      losses = sells.filter((t) => t.profit! < 0)
    const profits = wins.reduce((s, t) => s + t.profit!, 0),
      loss = losses.reduce((s, t) => s - t.profit!, 0)
    const totalReturn = (final.value / params.initialCash - 1) * 100
    return {
      equity,
      attribution: ledger.finish(equity, trades, params.initialCash),
      trades,
      rebalances,
      holdings: [...positions.values()].map((r) => ({
        code: r.code,
        name: r.name,
        shares: round(r.shares),
        cost: round(r.cost),
        value: round(r.mark * r.shares),
      })),
      metrics: {
        totalReturn: round(totalReturn),
        annualReturn: round(((final.value / params.initialCash) ** (252 / dates.length) - 1) * 100),
        maxDrawdown: Math.max(...equity.map((r) => r.drawdown)),
        sharpe: deviation > 0 ? round((mean / deviation) * Math.sqrt(252)) : null,
        winRate: sells.length ? round((wins.length / sells.length) * 100) : null,
        profitRatio: loss > 0 && wins.length ? round(profits / wins.length / (loss / losses.length)) : null,
        excessReturn:
          final.benchmark != null
            ? round(totalReturn - (final.benchmark / params.initialCash - 1) * 100)
            : null,
      },
      missingDates: [...new Set(missingDates)],
      coverage: { start: dates[0], end: dates.at(-1)!, days: dates.length, stocks: allStocks.size },
    }
  }
}
