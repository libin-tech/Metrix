import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { date, stamp, requireValue, id, reason, type Route } from '../core.js'
import type { Market } from '../market/market.js'
import type { Portfolio } from '../portfolio.js'
import type { Models } from '../ai/model.js'
import type { Store } from '../store.js'
import { ticker } from '../market/fuyao.js'
import {
  builtInStrategies,
  defaultTailConfig,
  tailMarketScopes,
  tailStrategy,
  type BacktestParams,
  type StrategyDefinition,
  type ConditionGroup,
  type TailResult,
} from '../../shared/quant.js'
import { QuantRepository } from './repository.js'
import { isAShare, QuantSources } from './sources.js'
import { strategySchema, checkName, select, completeRows, requiredFactors } from './strategy.js'
import { TailSelection } from './tail.js'
import { restoreTailScoreDetails } from './factors.js'
import { riskStatusWithName } from './statusHistory.js'
import { parseStrategyIdea } from './strategyIdea.js'
import { adjustedClosingQuote, closingSnapshotQuotes } from './tailPerformance.js'
import { TailHistory } from './tailHistory.js'
import { Backtest } from './backtest.js'
import { QuantTasks } from './tasks.js'
import { DailySync } from './dailySync.js'
import { Holders } from './holders.js'
import { defaultShortSettings, ShortTerm } from './shortTerm.js'
import { PriceSpread } from './priceSpread.js'
import { capitalFlows } from './capitalFlows.js'
import { researchStrategies, analysisStrategies } from '../../shared/researchStrategies.js'
import { jitter, retryAfter } from '../sourceRetry.js'

const day = z.iso.date()
const range = (start: string, end: string) => start <= end && end <= date() && start >= '1990-01-01'
const shareTicker = ticker.refine(isAShare, '请输入有效 A 股标的代码')
const priceSpreadQuery = z.object({
  codeA: shareTicker,
  codeB: shareTicker,
  start: day,
  end: day,
  adjustment: z.enum(['forward', 'none']).default('forward'),
}).refine((input) => input.codeA !== input.codeB && range(input.start, input.end), '请选择两只不同股票及有效日期范围')
const wyckoffQuery = z.object({code:shareTicker,start:day,end:day}).refine((input)=>range(input.start,input.end),'日期范围无效')
const capitalFlowQuery = z.object({ start: day, end: day, code: shareTicker.optional() })
  .refine((input) => range(input.start,input.end), '日期范围无效')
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
    chatRevision: z.uuid().optional(),
    variant:z.string().trim().max(120).optional(),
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
    marketScope: z.enum(tailMarketScopes).optional(),
    floatMin: z.number().min(0),
    floatMax: z.number().min(0),
    changeMin: z.number().min(-30).max(30),
    changeMax: z.number().min(-30).max(30),
    openMax: z.number().min(-30).max(30),
    volumeMin: z.number().min(0),
    volumeMax: z.number().min(0),
    intradayTrendMax: z.number().finite().nonnegative().nullable().optional(),
    vwapPremiumMax: z.number().finite().nonnegative().nullable().optional(),
    marketReturn5Min: z.number().finite().nullable().optional(),
    marketReturn5Max: z.number().finite().nullable().optional(),
    marketBreadthChangeMin: z.number().finite().min(-100).max(100).nullable().optional(),
    exitStopLoss: rate.nullable().optional(),
    exitTakeProfit: rate.nullable().optional(),
    limit: z.number().int().min(1).max(5),
    weights: z.object({ volumePrice: rate, trend: rate, intraday: rate, volume: rate }),
  })
  .refine(
    (r) =>
      r.floatMin <= r.floatMax &&
      r.changeMin <= r.changeMax &&
      r.volumeMin <= r.volumeMax &&
      (r.marketReturn5Min == null || r.marketReturn5Max == null || r.marketReturn5Min <= r.marketReturn5Max) &&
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
const holderTypes = z.enum(['individual', 'private', 'fund', 'national', 'foreign', 'insurance', 'institution', 'other'])
const holderStatuses = z.enum(['new', 'increase', 'decrease', 'unchanged', 'exit', 'unknown'])
const holderQuery = z.object({
  period: day.optional(),
  keyword: z.string().max(100).optional(),
  type: holderTypes.optional(),
  types: z.string().transform((value)=>value.split(',').filter(Boolean)).pipe(z.array(holderTypes).max(8)).optional(),
  status: holderStatuses.optional(),
  statuses: z.string().transform((value)=>value.split(',').filter(Boolean)).pipe(z.array(holderStatuses).max(6)).optional(),
  industry: z.string().max(100).optional(),
  industries: z.string().max(2000).transform((value)=>value.split(',').filter(Boolean)).optional(),
  minRatio: z.coerce.number().nonnegative().optional(),
  maxRatio: z.coerce.number().nonnegative().optional(),
  minValue: z.coerce.number().nonnegative().optional(),
  maxValue: z.coerce.number().nonnegative().optional(),
  minCount: z.coerce.number().int().min(0).optional(),
  minMarketCap: z.coerce.number().nonnegative().optional(),
  maxMarketCap: z.coerce.number().nonnegative().optional(),
  minDeclinePeriods: z.coerce.number().int().nonnegative().optional(),
  sort: z.enum(['changes','decreased','marketValue','changeValue','count','ratio','marketCap']).optional(),
  performance: z.enum(['true','false']).transform((value)=>value==='true').optional(),
}).refine((r) => (r.minRatio ?? 0)<=(r.maxRatio ?? Infinity) &&
  (r.minValue ?? 0)<=(r.maxValue ?? Infinity) && (r.minMarketCap ?? 0)<=(r.maxMarketCap ?? Infinity))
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
  readonly tailHistory: TailHistory
  readonly tasks: QuantTasks
  private readonly dailySync: DailySync
  readonly holders: Holders
  readonly short: ShortTerm
  readonly priceSpread: PriceSpread
  private timer?: NodeJS.Timeout
  private pending?: Promise<void>
  private closed = false
  private calendar?: { day: string; trading: boolean }
  constructor(
    private db: Store,
    market: Market,
    private models: Models,
    portfolio: Portfolio,
    dir: string,
  ) {
    this.repository = new QuantRepository(dir)
    this.sources = new QuantSources(market, db, this.repository)
    this.tail = new TailSelection(this.repository, this.sources, db)
    this.tailHistory = new TailHistory(this.repository, this.sources, this.tail, db)
    this.tasks = new QuantTasks(db, this.repository, this.sources, new Backtest(this.repository, this.tail), () => this.refreshTailHistory())
    this.dailySync = new DailySync(db, this.repository, this.tasks)
    this.holders = new Holders(this.repository)
    this.short = new ShortTerm(db, this.repository, this.sources, models, portfolio)
    this.priceSpread = new PriceSpread(this.repository, this.sources, db)
    this.restoreStrategyDefaults()
  }
  private restoreStrategyDefaults() {
    const migration = 'quant-strategy-defaults-v1'
    if (this.db.read(migration)) return
    const templates = new Map(
      [...researchStrategies, ...analysisStrategies].map((strategy) => [
        JSON.stringify(strategy.conditions), strategy,
      ]),
    )
    const originalDescriptions = new Set([
      '来自帮助中心的完整研究条件，可调整参数并回测验证。',
      'Complete conditions from the Help Center for parameter editing and backtesting.',
    ])
    // Previously an explicit ST-positive clause was the way to opt in to risk-warning stocks.
    const selectsSt = (group: ConditionGroup): boolean =>
      group.conditions.some((rule) =>
        'logic' in rule ? selectsSt(rule) :
        rule.factor === 'isSt' && rule.operand.type === 'value' &&
          ((rule.operator === 'eq' && rule.operand.value === true) ||
           (rule.operator === 'ne' && rule.operand.value === false)),
      )
    this.db.transaction(() => {
      if (this.db.read(migration)) return
      for (const record of this.db.list(strategyKind)) {
        const strategy = record.strategy as StrategyDefinition | undefined
        if (!strategy?.conditions || !Array.isArray(strategy.weights)) continue
        const template = strategy.mode === 'daily' && !strategy.weights.length &&
          originalDescriptions.has(strategy.description ?? '')
          ? templates.get(JSON.stringify(strategy.conditions)) : undefined
        if (!template && strategy.excludeSt !== undefined) continue
        const conditions = strategy.conditions
        const excludeSt = strategy.excludeSt ?? !selectsSt(conditions)
        // The dedicated universe filter replaces the old top-level default ST clause.
        const otherConditions = conditions.conditions.filter((rule) =>
          'logic' in rule || rule.factor !== 'isSt' || rule.operator !== 'eq' ||
          rule.operand.type !== 'value' || rule.operand.value !== false,
        )
        const migratedConditions = strategy.excludeSt === undefined && excludeSt &&
          conditions.logic === 'and' && otherConditions.length
          ? { ...conditions, conditions: otherConditions } : conditions
        this.db.update(strategyKind, record.id, {
          strategy: { ...strategy, conditions: migratedConditions, excludeSt, weights: template?.weights ?? strategy.weights },
        })
      }
      this.db.save(migration, { completed: true })
    })
  }
  private strategies() {
    return {
      builtIn: builtInStrategies.map((r) => (r.mode === 'tail' ? tailStrategy(this.tail.settings()) : r)),
      research: researchStrategies,
      analysis: analysisStrategies,
      saved: this.db.list(strategyKind),
    }
  }
  async screen(strategy: StrategyDefinition, requested?: string, selectedOnly = false) {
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
    const data = await this.repository.factorRows(day, strategy.codes.length ? strategy.codes : undefined, requiredFactors(strategy), selectedOnly)
    if (!requested) {
      const meta = new Map((await this.repository.meta()).map((row) => [row.code, row]))
      for (const row of data) {
        const current = meta.get(row.code)
        row.values.isSt = riskStatusWithName(row.values.isSt, current?.name ?? row.name)
        if (!current) continue
        row.values.industry = current.industry ?? row.values.industry
        row.values.concept = current.concept ?? row.values.concept
        row.values.ownershipNature = current.ownershipNature ?? row.values.ownershipNature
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
    const closingQuotes = closingSnapshotQuotes(snapshot, today)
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
          const adjusted = adjustedClosingQuote(quote, prior)
          return adjusted == null ? null : (adjusted / entryAdjusted - 1) * 100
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
  isTradingDay() {
    const now = date()
    if (this.calendar?.day === now) return Promise.resolve(this.calendar.trading)
    const cached = this.db.read('calendar')
    if (cached && (cached.through ?? cached.day) >= now && Array.isArray(cached.trading)
      && (cached.day >= now || Array.isArray(cached.futureTrading))) {
      const trading = [...cached.trading, ...(cached.futureTrading ?? [])].includes(now)
      this.calendar = { day: now, trading }
      return Promise.resolve(trading)
    }
    return this.sources.calendar().then((calendar) => {
      const trading = calendar.trading?.includes(now) === true
      this.calendar = { day: now, trading }
      return trading
    })
  }
  private refreshTailHistory() {
    void this.tailHistory.refresh().catch((error) => this.db.logs.background('quant-tail-history', error))
  }
  private async tick() {
    if (this.closed) return
    if (!this.sources.configured) {
      this.tasks.retryDue()
      return
    }
    this.dailySync.retry()
    const checks = await Promise.allSettled([
      this.dailySync.check(Date.now(), () => this.sources.calendar()).finally(() => this.tasks.retryDue()),
      this.marketTick(),
    ])
    const failure = checks.find((result) => result.status === 'rejected')
    if (failure?.status === 'rejected') throw failure.reason
  }
  private async marketTick() {
    const now = stamp(),
      time = now.slice(11, 16),
      day = now.slice(0, 10)
    const weekday = new Date(day).getUTCDay()
    if ([0, 6].includes(weekday) || time < '09:30' || (time > '11:30' && time < '13:00')) return
    if (time >= '15:00' && this.db.read('quant-close-day')?.day === day) return
    const retry = this.db.read('quant-market-retry')
    if (retry?.day === day && retry.retryAt > Date.now()) return
    try {
      await this.captureMarket(day, time)
    } catch (error) {
      this.db.save('quant-market-retry', { day, retryAt: Math.max(Date.now() + jitter(30_000), retryAfter(error)) })
      throw error
    }
  }
  private async captureMarket(day: string, time: string) {
    if (!(await this.isTradingDay())) return
    const settings = this.tail.settings()
    const last = this.db.read('quant-quote-snapshot')
    if (last?.date === day && last.time === time && time < '15:00') return
    const savedClose = time >= '15:00' && last?.date === day && last.time >= '15:00' && Array.isArray(last.rows)
    const snapshot = savedClose ? { day, time: last.time, rows: last.rows } : await this.tail.capture()
    const closing = time >= '15:00' && snapshot.day === day && snapshot.time >= '15:00'
    if (closing && !savedClose) this.refreshTailHistory()
    let result: TailResult | undefined
    if (settings.enabled && time >= '14:30' && snapshot.time >= '14:30' && (time < '15:00' || closing))
      result = await this.tail.run(time >= '15:00', snapshot)
    if (closing) {
      const complete = !settings.enabled || (result && result.coverage > 0 && result.evaluated >= result.candidates && result.marketFilter?.status !== 'unavailable')
      if (complete) this.db.save('quant-close-day', { day })
      else this.db.save('quant-market-retry', { day, retryAt: Date.now() + jitter(5 * 60_000) })
    }
    this.db.save('quant-scheduler-error', { time: null, error: null })
  }
  start() {
    this.tasks.start()
    void this.tailHistory.resume().catch((error) => this.db.logs.background('quant-tail-history', error))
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
    await this.tailHistory.close()
    await this.repository.close()
  }
  register(route: Route) {
    route('GET', 'quant/status', async () => {
      const configured = this.sources.configured
      const data = await this.repository.status()
      return {
        configured,
        data,
        tasks: this.tasks.list('sync'),
        dailySync: this.dailySync.status(configured, data.daily?.finish ?? null),
        schedulerError: this.db.read('quant-scheduler-error')?.error
          ? this.db.read('quant-scheduler-error')
          : null,
      }
    })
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
    route('POST', 'quant/strategies/parse', ({ body }) =>
      parseStrategyIdea(this.models, z.object({ text: z.string().trim().min(1).max(4000) }).parse(body).text),
    )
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
    route('GET', 'quant/price-diff/stocks', ({ query }) =>
      this.priceSpread.search(z.string().trim().min(1).max(80).toUpperCase().parse(query.keyword)),
    )
    route('GET', 'quant/wyckoff', ({ query }) => this.priceSpread.wyckoff(wyckoffQuery.parse(query)))
    route('GET', 'quant/price-diff', ({ query }) => this.priceSpread.compare(priceSpreadQuery.parse(query)))
    route('POST','quant/backtest/batch',({body})=>{
      const {runs,count}=z.object({confirmed:z.literal(true),count:z.number().int().min(1).max(5),runs:z.array(backtest).min(1).max(5)}).strict().parse(body)
      requireValue(count===runs.length && new Set(runs.map(({variant, chatRevision, ...params})=>JSON.stringify(params))).size===count,'请核对回测参数和任务数量')
      const tailSettings=this.tail.settings(), batchId=randomUUID()
      return this.tasks.batch(runs.map(r=>({...r,tailSettings,batchId})))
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
    route('GET', 'quant/capital-flows', ({ query }) => capitalFlows(capitalFlowQuery.parse(query)))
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
    route('GET', 'quant/tail/performance', () => this.tailHistory.request())
    route('POST', 'quant/tail/performance/rebuild', () => this.tailHistory.request(true))
    route('PUT', 'quant/tail/settings', async ({ body }) => {
      const input = tail.parse(body)
      const previous = this.tail.settings()
      const updated = {
        ...input,
        marketScope: input.marketScope ?? previous.marketScope,
        intradayTrendMax: input.intradayTrendMax === undefined ? previous.intradayTrendMax : input.intradayTrendMax,
        vwapPremiumMax: input.vwapPremiumMax === undefined ? previous.vwapPremiumMax : input.vwapPremiumMax,
        marketReturn5Min: input.marketReturn5Min === undefined ? previous.marketReturn5Min : input.marketReturn5Min,
        marketReturn5Max: input.marketReturn5Max === undefined ? previous.marketReturn5Max : input.marketReturn5Max,
        marketBreadthChangeMin: input.marketBreadthChangeMin === undefined ? previous.marketBreadthChangeMin : input.marketBreadthChangeMin,
        exitStopLoss: input.exitStopLoss === undefined ? previous.exitStopLoss : input.exitStopLoss,
        exitTakeProfit: input.exitTakeProfit === undefined ? previous.exitTakeProfit : input.exitTakeProfit,
      }
      tail.parse(updated)
      const settings = this.tail.update(updated)
      await this.tailHistory.request()
      return settings
    })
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
