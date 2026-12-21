import { z } from 'zod'
import { date, stamp, requireValue, id, reason, type Route, type Row } from '../core.js'
import type { Market } from '../market/market.js'
import type { Portfolio } from '../portfolio.js'
import type { Models } from '../ai/model.js'
import type { Store } from '../store.js'
import { ticker } from '../market/fuyao.js'
import {
  builtInStrategies,
  defaultTailConfig,
  tailStrategy,
  type BacktestParams,
  type StrategyDefinition,
  type SyncParams,
  type TailResult,
} from '../../shared/quant.js'
import { QuantRepository } from './repository.js'
import { QuantSources } from './sources.js'
import { strategySchema, checkName, select, completeRows } from './strategy.js'
import { TailSelection } from './tail.js'
import { restoreTailScoreDetails } from './factors.js'
import { riskStatusWithName } from './statusHistory.js'
import { Backtest } from './backtest.js'
import { QuantTasks } from './tasks.js'
import { Holders } from './holders.js'
import { defaultShortSettings, ShortTerm } from './shortTerm.js'

const day = z.iso.date()
const range = (start: string, end: string) => start <= end && end <= date() && start >= '1990-01-01'
const sync = z
  .object({
    start: day,
    end: day,
    codes: z.array(ticker).max(10000),
    kinds: z
      .array(z.enum(['daily', 'financial', 'holders', 'minutes', 'metadata']))
      .min(1)
      .max(5),
  })
  .refine((r) => range(r.start, r.end) && new Set(r.kinds).size === r.kinds.length, '日期范围或同步类型无效')
const rate = z.number().finite().min(0).max(100)
const backtest = z
  .object({
    strategy: strategySchema,
    start: day,
    end: day,
    initialCash: z.number().min(1000).max(1e10),
    benchmark: z.enum(['000300.SH', '000905.SH', '000852.SH']),
    rebalanceDays: z.number().int().min(1).max(252),
    holdingDays: z.number().int().min(1).max(252),
    maxPositions: z.number().int().min(1).max(100),
    allocation: z.enum(['equal', 'score']),
    commission: rate,
    stampDuty: rate,
    slippage: rate,
    stopLoss: rate,
    takeProfit: rate,
    maxWeight: rate.min(0.1),
  })
  .refine((r) => range(r.start, r.end) && r.rebalanceDays <= r.holdingDays, '回测区间或持有期无效')
const tail = z
  .object({
    enabled: z.boolean(),
    floatMin: z.number().min(0),
    floatMax: z.number().min(0),
    changeMin: z.number().min(-30).max(30),
    changeMax: z.number().min(-30).max(30),
    openMax: z.number().min(-30).max(30),
    volumeMin: z.number().min(0),
    volumeMax: z.number().min(0),
    limit: z.number().int().min(1).max(5),
    weights: z.object({ volumePrice: rate, trend: rate, intraday: rate, volume: rate }),
  })
  .refine(
    (r) =>
      r.floatMin <= r.floatMax &&
      r.changeMin <= r.changeMax &&
      r.volumeMin <= r.volumeMax &&
      Object.values(r.weights).some((v) => v > 0),
    '尾盘策略区间或权重无效',
  )
const short = z
  .object({
    floatMin: z.number().nonnegative(),
    floatMax: z.number().nonnegative(),
    turnMin: rate,
    turnMax: rate,
    minLimitUp: z.number().int().min(1).max(100),
    limit: z.number().int().min(1).max(100),
    mode: z.enum(['first', 'second', 'reversal', 'all']),
    capital: z.number().min(1000).max(1e10).default(500000),
    maxSingleWeight: rate.default(50),
    maxTotalWeight: rate.default(90),
    maxLosses: z.number().int().min(1).max(20).default(3),
    drawdownLimit: rate.min(0.1).default(10),
  })
  .refine((r) => r.floatMin <= r.floatMax && r.turnMin <= r.turnMax)
const holderQuery = z.object({
  period: day.optional(),
  keyword: z.string().max(100).optional(),
  type: z
    .enum(['individual', 'private', 'fund', 'national', 'foreign', 'insurance', 'institution', 'other'])
    .optional(),
  status: z.enum(['new', 'increase', 'decrease', 'unchanged', 'exit', 'unknown']).optional(),
  industry: z.string().max(100).optional(),
  minRatio: z.coerce.number().nonnegative().optional(),
  maxRatio: z.coerce.number().nonnegative().optional(),
  minValue: z.coerce.number().nonnegative().optional(),
  maxValue: z.coerce.number().nonnegative().optional(),
  minCount: z.coerce.number().int().min(0).optional(),
})
const plan = z
  .object({
    code: ticker,
    name: z.string().min(1).max(100),
    entry: z.number().positive(),
    stopLoss: z.number().positive(),
    takeProfit: z.number().positive(),
    weight: rate,
    holdingDays: z.number().int().min(1).max(30),
    notes: z.string().max(2000),
    status: z.enum(['planned', 'active', 'done']),
  })
  .refine((r) => r.stopLoss < r.entry && r.takeProfit > r.entry)
const trade = z.object({
  code: ticker,
  name: z.string().max(100),
  date: day,
  side: z.enum(['buy', 'sell']),
  price: z.number().positive(),
  shares: z.number().int().positive(),
  notes: z.string().max(2000),
})
const strategyKind = 'quant-strategy'
export class Quant {
  readonly repository: QuantRepository
  readonly sources: QuantSources
  readonly tail: TailSelection
  readonly tasks: QuantTasks
  readonly holders: Holders
  readonly short: ShortTerm
  private timer?: NodeJS.Timeout
  private pending?: Promise<void>
  private closed = false
  private calendar?: { day: string; trading: boolean }
  constructor(
    private db: Store,
    market: Market,
    models: Models,
    portfolio: Portfolio,
    dir: string,
  ) {
    this.repository = new QuantRepository(dir)
    this.sources = new QuantSources(market, db, this.repository)
    this.tail = new TailSelection(this.repository, this.sources, db)
    this.tasks = new QuantTasks(db, this.repository, this.sources, new Backtest(this.repository, this.tail))
    this.holders = new Holders(this.repository)
    this.short = new ShortTerm(db, this.repository, this.sources, models, portfolio)
  }
  private strategies() {
    return {
      builtIn: builtInStrategies.map((r) => (r.mode === 'tail' ? tailStrategy(this.tail.settings()) : r)),
      saved: this.db.list(strategyKind),
    }
  }
  private async screen(strategy: StrategyDefinition, requested?: string) {
    if (strategy.mode === 'tail') {
      const day = requested ?? date(),
        stored = (await this.repository.tailResults(day))[0]
      const live = this.db.read('quant-quote-snapshot')
      if (!stored && !requested) return { date: day, universe: 0, total: 0, rows: [] }
      const time = stored?.time ?? '14:30'
      const quotes = live?.date === day && live?.time === time ? live.rows : undefined
      const result = await this.tail.calculate(
        day,
        time,
        this.tail.settings(),
        quotes,
        strategy.limit,
        strategy,
      )
      return { date: day, universe: result.universe, total: result.rows.length, rows: result.rows }
    }
    const day = requested ?? (await this.repository.latestDay())
    if (!day) return { date: null, universe: 0, total: 0, rows: [] }
    const data = await this.repository.factorRows(day)
    if (!requested) {
      const meta = new Map((await this.repository.meta()).map((row) => [row.code, row]))
      for (const row of data) {
        const current = meta.get(row.code)
        if (!current) continue
        row.values.industry = current.industry ?? row.values.industry
        row.values.concept = current.concept ?? row.values.concept
      }
    }
    const rows = select(data, strategy)
    return {
      date: day,
      ...completeRows(data, strategy),
      total: rows.length,
      rows: rows.slice(0, strategy.limit),
    }
  }
  private async tailFollowup(result: TailResult | null, dayValue: string) {
    if (!result?.rows.length) return []
    const today = date(),
      snapshot = this.db.read('quant-quote-snapshot')
    const closingQuotes =
      snapshot?.date === today && snapshot.time >= '15:00'
        ? new Map<string, Row>(snapshot.rows.map((row: Row) => [row.thscode, row]))
        : new Map()
    const sessions = (await this.repository.days(dayValue, today)).map((row) => row.date)
    if (closingQuotes.size && !sessions.includes(today)) sessions.push(today)
    const horizons = sessions.filter((day) => day > dayValue)
    return Promise.all(
      result.rows.map(async (row) => {
        const bars = await this.repository.daily(row.code, dayValue, today)
        const entry = bars.find((bar) => bar.date === dayValue),
          price = Number(row.values.close)
        const entryAdjusted =
          entry && entry.close > 0 && entry.adjusted > 0 && price > 0
            ? (price * entry.adjusted) / entry.close
            : null
        const performance = (n: number) => {
          const next = horizons[n - 1]
          if (!next || !entryAdjusted) return null
          const bar = bars.find((item) => item.date === next)
          if (bar && bar.adjusted > 0) return (bar.adjusted / entryAdjusted - 1) * 100
          const quote = next === today ? closingQuotes.get(row.code) : undefined
          const prior = bars.find((item) => item.date === sessions.at(-2))
          if (
            quote &&
            prior &&
            prior.adjusted > 0 &&
            quote.last_price > 0 &&
            quote.prev_price > 0 &&
            quote.volume > 0
          )
            return ((prior.adjusted * quote.last_price) / quote.prev_price / entryAdjusted - 1) * 100
          return null
        }
        return {
          code: row.code,
          name: row.name,
          return1: performance(1),
          return3: performance(3),
          return5: performance(5),
        }
      }),
    )
  }
  private isTradingDay() {
    const now = date()
    if (this.calendar?.day === now) return Promise.resolve(this.calendar.trading)
    return this.sources.calendar().then((calendar) => {
      const trading = calendar.trading?.includes(now) === true
      this.calendar = { day: now, trading }
      return trading
    })
  }
  private async tick() {
    if (this.closed || !this.sources.configured) return
    const now = stamp(),
      time = now.slice(11, 16),
      day = now.slice(0, 10)
    const weekday = new Date(day).getUTCDay()
    if ([0, 6].includes(weekday) || time < '09:30' || (time > '11:30' && time < '13:00')) return
    if (time > '15:10' && time < '18:00') return
    if (!(await this.isTradingDay())) return
    if (time >= '18:00') {
      if (this.db.read('quant-daily-day')?.day === day) return
      const previous = await this.repository.latestDay()
      if (!previous || this.tasks.list('sync').some((r) => ['running', 'queued'].includes(r.status))) return
      const configured = this.db.read('quant-daily-sync')
      const codes = configured?.codes ?? []
      const kinds = configured?.kinds?.length ? configured.kinds : ['daily']
      const resumed = this.tasks.resumeDailyClose(day)
      if (resumed) {
        const requested = resumed.params as SyncParams
        const coversCodes = !requested.codes.length || (codes.length > 0 && codes.every((code: string) => requested.codes.includes(code)))
        if (coversCodes && kinds.every((kind: SyncParams['kinds'][number]) => requested.kinds.includes(kind)))
          this.db.save('quant-daily-day', { day })
        return
      }
      const start =
        previous < day ? new Date(Date.parse(previous) + 86400000).toISOString().slice(0, 10) : day
      this.tasks.create('sync', {
        start,
        end: day,
        codes,
        kinds,
      })
      this.db.save('quant-daily-day', { day })
      return
    }
    const settings = this.tail.settings()
    if (time >= '15:00' && this.db.read('quant-close-day')?.day === day) return
    const last = this.db.read('quant-quote-snapshot')
    if (last?.date === day && last.time === time && time < '15:00') return
    const snapshot = await this.tail.capture()
    if (settings.enabled && time >= '14:30' && snapshot.time >= '14:30') {
      if (time < '15:00' || snapshot.time >= '15:00') await this.tail.run(time >= '15:00', snapshot)
    }
    if (time >= '15:00' && snapshot.time >= '15:00') this.db.save('quant-close-day', { day })
    this.db.save('quant-scheduler-error', { time: null, error: null })
  }
  start() {
    this.tasks.start()
    const schedule = () => {
      if (this.pending) return
      this.pending = this.db.logs
        .track('quant-scheduler', () => this.tick())
        .catch((error) => {
          this.db.logs.background('quant-scheduler', error, 'warn')
          this.db.save('quant-scheduler-error', { time: stamp(), error: reason(error) })
        })
        .finally(() => {
          this.pending = undefined
        })
    }
    this.timer = setInterval(schedule, 15_000)
    this.timer.unref()
    schedule()
  }
  async close() {
    this.closed = true
    clearInterval(this.timer)
    await this.pending
    await this.tasks.close()
    await this.repository.close()
  }
  register(route: Route) {
    route('GET', 'quant/status', async () => ({
      configured: this.sources.configured,
      data: await this.repository.status(),
      tasks: this.tasks.list('sync'),
      schedulerError: this.db.read('quant-scheduler-error')?.error
        ? this.db.read('quant-scheduler-error')
        : null,
    }))
    route('POST', 'quant/sync', ({ body }) => {
      const params = sync.parse(body)
      if (params.kinds.includes('daily'))
        this.db.save('quant-daily-sync', {
          codes: params.codes,
          kinds: params.kinds.filter((kind) => kind !== 'minutes'),
        })
      return this.tasks.create('sync', params)
    })
    route('GET', 'quant/strategies', () => this.strategies())
    route('POST', 'quant/strategies', ({ body }) => {
      const strategy = strategySchema.parse(body)
      checkName(strategy.name)
      return this.db.create(strategyKind, { strategy })
    })
    route('PUT', 'quant/strategies/:id', ({ body, params }) => {
      const strategy = strategySchema.parse(body)
      checkName(strategy.name)
      return this.db.update(strategyKind, params.id, { strategy })
    })
    route('DELETE', 'quant/strategies/:id', ({ params }) => this.db.remove(strategyKind, params.id))
    route('POST', 'quant/screen', ({ body }) => {
      const input = z.object({ strategy: strategySchema, date: day.optional() }).parse(body)
      return this.screen(input.strategy, input.date)
    })
    route('POST', 'quant/backtest', ({ body }) =>
      this.tasks.create('backtest', {
        ...backtest.parse(body),
        tailSettings: this.tail.settings(),
      } as BacktestParams),
    )
    for (const kind of ['sync', 'backtest'] as const) {
      route('GET', 'quant/' + kind, () => this.tasks.list(kind))
      route('GET', 'quant/' + kind + '/:id', ({ params }) => this.tasks.get(kind, params.id))
      route('POST', 'quant/' + kind + '/:id/cancel', ({ params }) => this.tasks.cancel(kind, params.id))
      route('POST', 'quant/' + kind + '/:id/retry', ({ params }) => this.tasks.retry(kind, params.id))
      route('DELETE', 'quant/' + kind + '/:id', ({ params }) => this.tasks.remove(kind, params.id))
    }
    route('GET', 'quant/holders', ({ query }) => this.holders.query(holderQuery.parse(query)))
    route('GET', 'quant/holders/detail', ({ query }) =>
      this.holders.detail(z.string().min(1).max(200).parse(query.name)),
    )
    route('GET', 'quant/holders/watch', () => this.db.list('quant-holder-watch'))
    route('POST', 'quant/holders/watch', ({ body }) => {
      const entry = z
        .object({ name: z.string().min(1).max(200), alias: z.string().max(100).default('') })
        .parse(body)
      const current = this.db.list('quant-holder-watch').find((row) => row.name === entry.name)
      return current
        ? this.db.update('quant-holder-watch', current.id, entry)
        : this.db.create('quant-holder-watch', entry)
    })
    route('DELETE', 'quant/holders/watch/:id', ({ params }) =>
      this.db.remove('quant-holder-watch', params.id),
    )
    route('GET', 'quant/short/news', ({ query }) => this.sources.stockNews(ticker.parse(query.code)))
    route('GET', 'quant/short/settings', () => ({
      ...defaultShortSettings,
      ...this.db.read('quant-short-settings'),
    }))
    route('PUT', 'quant/short/settings', ({ body }) => {
      const settings = short.parse(body)
      this.db.save('quant-short-settings', settings)
      return settings
    })
    route('GET', 'quant/short', () =>
      this.short.dashboard(short.parse(this.db.read('quant-short-settings') ?? defaultShortSettings)),
    )
    route('POST', 'quant/short/auction', ({ body }) =>
      this.short.auction(z.object({ codes: z.array(ticker).min(1).max(100) }).parse(body).codes),
    )
    route('GET', 'quant/short/plans', () => this.short.plans())
    route('POST', 'quant/short/plans', ({ body }) => this.db.create('quant-plan', plan.parse(body)))
    route('PUT', 'quant/short/plans/:id', ({ body, params }) =>
      this.db.update('quant-plan', params.id, plan.parse(body)),
    )
    route('DELETE', 'quant/short/plans/:id', ({ params }) => this.db.remove('quant-plan', params.id))
    route('GET', 'quant/short/trades', () => this.db.list('quant-trade'))
    route('POST', 'quant/short/trades', ({ body }) => this.db.create('quant-trade', trade.parse(body)))
    route('DELETE', 'quant/short/trades/:id', ({ params }) =>
      this.db.remove('quant-trade', id.parse(params.id)),
    )
    route('GET', 'quant/short/reviews', () => this.db.list('quant-review'))
    route('POST', 'quant/short/reviews', () =>
      this.short.review(short.parse(this.db.read('quant-short-settings') ?? defaultShortSettings)),
    )
    route('GET', 'quant/tail/settings', () => this.tail.settings())
    route('PUT', 'quant/tail/settings', ({ body }) => this.tail.update(tail.parse(body)))
    route('GET', 'quant/tail', async ({ query }) => {
      const dayValue = day.parse(query.date ?? date())
      const today = date()
      const weights = this.tail.settings().weights
      const [stored, history, adjacent] = await Promise.all([
        this.repository.tailResults(dayValue),
        this.repository.tailResults(),
        this.repository.tailAdjacentDays(dayValue),
      ])
      const archived = [...stored, ...history]
      const days = [...new Set(archived.map((result) => result.date))]
      const codes = [...new Set(archived.flatMap((result) => result.rows.map((row) => row.code)))]
      const statuses = new Map(
        (await this.repository.riskStatuses(days, codes)).map((row) => [row.date + '|' + row.code, row]),
      )
      const names = new Map(
        (days.includes(today) ? await this.repository.meta() : []).map((row) => [row.code, row.name]),
      )
      const visibleResult = (result: TailResult): TailResult => {
        const restored = restoreTailScoreDetails(result, weights)
        const rows = restored.rows.flatMap((row) => {
          const verified = statuses.get(result.date + '|' + row.code)
          const name = result.date === today ? (names.get(row.code) ?? verified?.name) : verified?.name
          const status = riskStatusWithName(
            verified ? verified.isSt : row.values.isSt,
            name ?? (!verified ? row.name : undefined),
          )
          return status === false
            ? [{ ...row, name: name ?? row.name, values: { ...row.values, isSt: false } }]
            : []
        })
        return { ...restored, rows }
      }
      const results = stored.map(visibleResult)
      const latest = results[0] ?? null
      const selected =
        results.find((result) => result.time + (result.final ? 'F' : '') === query.time) ??
        results.find((result) => result.time === query.time) ??
        latest
      const returns = await this.tailFollowup(selected, dayValue)
      return {
        latest,
        results,
        history: history.map(visibleResult),
        returns,
        ...adjacent,
        error: this.db.read('quant-scheduler-error')?.error ? this.db.read('quant-scheduler-error') : null,
      }
    })
    route('GET', 'quant/tail/minutes', async ({ query }) => {
      const input = z
        .object({ date: day, time: z.string().regex(/^\d{2}:\d{2}$/), code: ticker })
        .parse(query)
      const saved = await this.repository.tailMinuteBars(input.date, input.time, input.code)
      if (saved.length) return saved
      const bars = await this.repository.minuteBars(input.date, input.time, input.code)
      if (
        input.date === date() &&
        input.time <= stamp().slice(11, 16) &&
        (!bars.length || bars[0].time > '09:35')
      ) {
        const complete = await this.sources.intraday(input.code, input.date, input.time).catch(() => [])
        if (complete.length && complete[0].time <= '09:35') {
          await this.repository.saveTailMinutes(input.time, complete)
          return complete
        }
      }
      return bars
    })
    route('POST', 'quant/tail/run', async ({ body }) => {
      const historical = z.object({ date: day.optional() }).parse(body ?? {}).date
      if (historical && historical < date()) {
        requireValue(
          (await this.repository.days(historical, historical)).length,
          '历史交易日行情尚未同步',
          409,
        )
        const result = await this.tail.historical(historical, '14:30')
        await this.repository.saveTail(result)
        return result
      }
      requireValue(await this.isTradingDay(), '今日非交易日', 409)
      return this.tail.run(stamp().slice(11, 16) >= '15:00')
    })
  }
}
