import { date, stamp, requireValue } from '../core.js'
import type { Row } from '../core.js'
import {
  defaultTailConfig,
  tailMarketIncludes,
  tailStrategy,
  type DailyBar,
  type FactorRow,
  type MinuteBar,
  type TailConfig,
  type TailResult,
  type StrategyDefinition,
} from '../../shared/quant.js'
import type { Store } from '../store.js'
import type { QuantRepository } from './repository.js'
import type { QuantSources } from './sources.js'
import { dailyFactors, intradayFactors, numeric, tailScoreBreakdown } from './factors.js'
import { completeRows, select, mayMatch, requiredFactors, inUniverse, allowsRiskStatus } from './strategy.js'
import { riskStatusWithName } from './statusHistory.js'
import { historicalTailBreadth, liveTailBreadth, sentimentEnabled, tailMarketEvaluations, tailMarketFilterEnabled } from './tailMarket.js'
import { jitter } from '../sourceRetry.js'

const asMinute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
const complete = (earliest: string, latest: string, time: string) =>
  earliest <= '09:35' && asMinute(time) - asMinute(latest) < 5
const dayBefore = (value: string, days: number) =>
  date(Date.parse(value + 'T00:00:00+08:00') - days * 86400000)

function currentBar(
  prior: DailyBar,
  day: string,
  prevClose: number,
  open: number,
  price: number,
  bars: MinuteBar[],
): DailyBar {
  const volume = bars.reduce((sum, bar) => sum + bar.volume, 0)
  return {
    ...prior,
    date: day,
    open,
    high: Math.max(open, ...bars.map((r) => r.price)),
    low: Math.min(open, ...bars.map((r) => r.price)),
    close: price,
    adjusted: (price * prior.adjusted) / prevClose,
    prevClose,
    volume,
    amount: bars.reduce((sum, r) => sum + (r.amount ?? r.price * r.volume), 0),
    floatCap: prior.floatCap != null ? (prior.floatCap * price) / prior.close : null,
    marketCap: prior.marketCap != null ? (prior.marketCap * price) / prior.close : null,
    turnoverRate: prior.floatCap ? ((volume * prior.close) / (prior.floatCap * 1e8)) * 100 : null,
    tradable: volume > 0,
  }
}
export class TailSelection {
  constructor(
    private repository: QuantRepository,
    private sources: QuantSources,
    private db: Store,
  ) {}
  settings(): TailConfig {
    return {
      ...defaultTailConfig,
      ...this.db.read('quant-tail-settings'),
      weights: {
        ...defaultTailConfig.weights,
        ...this.db.read('quant-tail-settings')?.weights,
      },
    }
  }
  update(settings: TailConfig) {
    this.db.save('quant-tail-settings', settings)
    return settings
  }
  async capture() {
    const snapshot = await this.sources.snapshot(),
      day = snapshot.time.slice(0, 10),
      actualTime = snapshot.time.slice(11, 16)
    const time = actualTime >= '15:00' ? '15:00' : actualTime
    const previous = new Map((await this.repository.minuteTotals(day)).map((row) => [row.code, row]))
    const rows: MinuteBar[] = snapshot.rows.flatMap((r) => {
      const old = previous.get(r.thscode)
      if (old && old.time >= time) return []
      if (!(r.last_price > 0 && r.volume > 0 && r.turnover >= 0)) return []
      if (old && (r.volume < old.volume || r.turnover < old.amount)) return []
      return [
        {
          code: r.thscode,
          date: day,
          time,
          price: r.last_price,
          volume: r.volume - (old?.volume ?? 0),
          amount: r.turnover - (old?.amount ?? 0),
        },
      ]
    })
    await this.repository.saveMinutes(rows)
    this.db.save('quant-quote-snapshot', {
      date: day,
      time,
      capturedAt: Date.now(),
      rows: snapshot.rows,
    })
    return { day, time, rows: snapshot.rows }
  }
  async calculate(
    day: string,
    time: string,
    settings = this.settings(),
    liveQuotes?: Row[],
    limit?: number,
    override?: StrategyDefinition,
  ): Promise<TailResult> {
    const previousDay = await this.repository.previousDay(day)
    if (!previousDay)
      return {
        date: day,
        time,
        final: time >= '15:00',
        universe: 0,
        candidates: 0,
        evaluated: 0,
        rows: [],
        coverage: 0,
        source: 'minute-history',
        scoreWeights: { ...settings.weights },
      }
    const previous = new Map((await this.repository.dailyOn(previousDay)).map((row) => [row.code, row]))
    const daily = new Map((await this.repository.dailyOn(day)).map((row) => [row.code, row]))
    const quotes = liveQuotes
      ? new Map(
          liveQuotes.map((row) => [
            row.thscode,
            {
              prevClose: row.prev_price,
              open: row.open_price,
              close: row.last_price,
            },
          ]),
        )
      : daily
    const today = new Map([...quotes].filter(([code]) => tailMarketIncludes(code, settings.marketScope)))
    const ratioMinutes = Math.floor(asMinute(time) / 5) * 5
    const ratioTime =
      String(Math.floor(ratioMinutes / 60)).padStart(2, '0') +
      ':' +
      String(ratioMinutes % 60).padStart(2, '0')
    const lastMinutes = liveQuotes ? [] : await this.repository.minuteLast(day, time)
    const prices = new Map(lastMinutes.map((row) => [row.code, row.price]))
    const currentBreadths = new Map<string, number | null>()
    if (sentimentEnabled(settings) && (liveQuotes || time < '15:00')) {
      currentBreadths.set(day, liveQuotes
        ? liveTailBreadth(liveQuotes, settings.marketScope)
        : historicalTailBreadth(daily.values(), lastMinutes, ratioTime, settings.marketScope))
    }
    const marketFilter = tailMarketFilterEnabled(settings)
      ? (await tailMarketEvaluations(this.repository, this.sources, settings, [day], undefined, currentBreadths)).get(day)
      : undefined
    if (marketFilter && marketFilter.status !== 'passed') return {
      date: day, time, final: time >= '15:00', universe: today.size,
      candidates: 0, evaluated: 0, rows: [],
      coverage: marketFilter.status === 'filtered' ? 1 : 0,
      source: liveQuotes ? 'Fuyao' : 'minute-history',
      scoreWeights: { ...settings.weights }, marketFilter,
    }
    const meta = new Map((await this.repository.meta()).map((row) => [row.code, row]))
    const strategy = override ?? tailStrategy(settings)
    const result: FactorRow[] = []
    const details = new Map<string, MinuteBar[]>()
    let candidates = 0,
      evaluated = 0,
      covered = 0
    const shortlist: {
      code: string
      prior: DailyBar
      quote: { close: number; open: number; prevClose: number }
      price: number
      basic: FactorRow
    }[] = []
    for (const [code, quote] of today) {
      const prior = previous.get(code)
      const price = liveQuotes ? quote.close : prices.get(code)
      if (!prior || !price || !quote.prevClose || !quote.open || prior.floatCap == null) continue
      covered++
      const cap = (prior.floatCap * price) / prior.close,
        change = (price / quote.prevClose - 1) * 100,
        open = (quote.open / quote.prevClose - 1) * 100
      const session = daily.get(code)
      const isSt = liveQuotes
        ? riskStatusWithName(session ? session.isSt : prior.isSt, meta.get(code)?.name)
        : (session?.isSt ?? null)
      const basic: FactorRow = {
        code,
        name: meta.get(code)?.name ?? code,
        date: day,
        score: null,
        values: {
          floatCap: cap,
          changePct: change,
          openPct: open,
          isSt,
          market: code.slice(-2),
          industry: liveQuotes ? (meta.get(code)?.industry ?? null) : null,
          concept: liveQuotes ? (meta.get(code)?.concept ?? null) : null,
        },
      }
      if (!inUniverse(basic, strategy) || !allowsRiskStatus(basic, strategy) || !mayMatch(basic, strategy.conditions)) continue
      shortlist.push({
        code,
        prior,
        quote: {
          close: quote.close,
          open: quote.open,
          prevClose: quote.prevClose,
        },
        price,
        basic,
      })
    }
    const previousFactors = new Map(
      (
        await this.repository.factorRows(
          previousDay,
          shortlist.map((row) => row.code),
          requiredFactors(strategy),
        )
      ).map((row) => [row.code, row]),
    )
    for (const { code, prior, quote, price, basic } of shortlist) {
      const previousValues = previousFactors.get(code)?.values ?? {}
      basic.values.industry = basic.values.industry ?? previousValues.industry
      basic.values.concept = basic.values.concept ?? previousValues.concept
      if (!mayMatch(basic, strategy.conditions)) continue
      const history = await this.repository.daily(code, dayBefore(day, 550), previousDay)
      const preliminary = dailyFactors([
        ...history.filter((item) => item.tradable),
        currentBar(prior, day, quote.prevClose, quote.open, price, []),
      ])
      basic.values.bullishMa = preliminary.values.bullishMa
      if (!mayMatch(basic, strategy.conditions)) continue
      candidates++
      let bars = await this.repository.minuteBars(day, time, code)
      if ((!bars?.length || !complete(bars[0].time, bars.at(-1)!.time, time)) && liveQuotes) {
        bars = await this.sources.intraday(code, day, time).catch(() => [])
      }
      if (!bars?.length) continue
      const verified = !liveQuotes && (await this.repository.minuteSessionVerified(code, day))
      if (!verified && !complete(bars[0].time, bars.at(-1)!.time, time)) continue
      let earlier = await this.repository.previousMinutes(code, day, ratioTime)
      const warmupKey = 'quant-minute-warmup:' + code
      const previousWarmup = this.db.read(warmupKey)
      if (earlier.length < 5 && liveQuotes && (previousWarmup?.day !== day || (previousWarmup.retryAt ?? 0) <= Date.now())) {
        const stock = meta.get(code) ?? {
          code,
          name: code,
          market: code.slice(-2),
        }
        const warmup = await this.sources
          .minutes(stock, dayBefore(day, 20), previousDay, AbortSignal.timeout(20000))
          .catch(() => [])
        if (warmup.length) await this.repository.saveHistoricalMinutes(warmup)
        earlier = await this.repository.previousMinutes(code, day, ratioTime)
        this.db.save(warmupKey, { day, retryAt: Date.now() + jitter(5 * 60_000) })
      }
      const volumes = earlier
        .filter((row) => (row.completeSession || complete(row.first, row.last, ratioTime)) && row.volume > 0)
        .map((row) => row.volume)
      if (volumes.length < 5 || history.length < 20) continue
      const visible = bars.filter((point) => point.time <= ratioTime)
      if (!visible.length || (!verified && !complete(visible[0].time, visible.at(-1)!.time, ratioTime)))
        continue
      evaluated++
      const bar = currentBar(prior, day, quote.prevClose, quote.open, price, bars)
      const row = dailyFactors([...history.filter((item) => item.tradable), bar], meta.get(code))
      const valuation = (key: string) => {
        const previous = previousValues[key] ?? row.values[key]
        return typeof previous === 'number' && prior.close > 0 ? (previous * price) / prior.close : null
      }
      row.values = {
        ...previousValues,
        ...row.values,
        pe: valuation('pe'),
        pb: valuation('pb'),
        ps: valuation('ps'),
        pcf: valuation('pcf'),
        peAnnual: valuation('peAnnual'),
        isSt: basic.values.isSt,
        industry: liveQuotes ? row.values.industry : previousValues.industry,
        concept: liveQuotes ? row.values.concept : previousValues.concept,
        ownershipNature: liveQuotes ? (row.values.ownershipNature ?? previousValues.ownershipNature) : previousValues.ownershipNature,
      }
      intradayFactors(
        row,
        bars,
        volumes,
        settings,
        visible.reduce((sum, point) => sum + point.volume, 0),
      )
      result.push(row)
      if (liveQuotes) details.set(code, bars)
    }
    const rows = select(result, strategy)
      .slice(0, Math.min(5, settings.limit, limit ?? settings.limit))
      .map((row) => ({
        ...row,
        score: numeric(row.values.tailScore),
        scoreDetails: tailScoreBreakdown(row.values, settings.weights).details,
      }))
    if (!liveQuotes) {
      const labels = new Map(
        (
          await this.repository.riskStatuses(
            [day],
            rows.map((row) => row.code),
          )
        ).map((row) => [row.code, row.name]),
      )
      for (const row of rows)
        row.name = labels.get(row.code) ?? previousFactors.get(row.code)?.name ?? row.name
    }
    if (liveQuotes)
      await this.repository.saveTailMinutes(
        time,
        rows.flatMap((row) => details.get(row.code) ?? []),
      )
    return {
      date: day,
      time,
      final: time >= '15:00',
      universe: today.size,
      candidates,
      evaluated,
      factorCoverage: completeRows(result,strategy),
      rows,
      coverage: today.size ? covered / today.size : 0,
      source: liveQuotes ? 'Fuyao' : 'minute-history',
      scoreWeights: { ...settings.weights },
      marketFilter,
    }
  }
  async run(final = false, captured?: { day: string; time: string; rows: Row[] }) {
    const snapshot = captured ?? (await this.capture())
    const clock = stamp().slice(11, 16)
    const time = final ? '15:00' : snapshot.time
    requireValue(
      snapshot.day === date() &&
        (final ? clock >= '15:00' && snapshot.time >= '15:00' : time >= '14:30' && time < '15:00'),
      '尾盘选股仅在交易日14:30后执行',
      409,
    )
    const result = await this.calculate(snapshot.day, time, this.settings(), snapshot.rows)
    await this.repository.saveTail(result)
    return result
  }
  async historical(
    day: string,
    time = '14:30',
    settings?: TailConfig,
    limit?: number,
    strategy?: StrategyDefinition,
  ) {
    return this.calculate(day, time, settings, undefined, limit, strategy)
  }
}
