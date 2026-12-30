import { date, reason, requireValue, stamp } from '../core.js'
import type { Entity, Store } from '../store.js'
import { isAShare, type QuantSources } from './sources.js'
import type { QuantRepository } from './repository.js'
import type { Backtest } from './backtest.js'
import type { SyncParams, BacktestParams, StockMeta } from '../../shared/quant.js'
import { nextSyncRetry, retryAfter, transientSourceFailure } from '../sourceRetry.js'

const syncKind = 'quant-sync',
  backtestKind = 'quant-backtest'
export const dailySyncKey = 'quant-daily-day'
export interface DailySyncAttempt {
  day: string
  retries: number
}
export class QuantTasks {
  private active = new Map<number, { controller: AbortController; promise: Promise<void> }>()
  private closed = false
  constructor(
    private db: Store,
    private repo: QuantRepository,
    private sources: QuantSources,
    private backtest: Backtest,
    private historicalDataChanged?: () => void,
  ) {}
  list(kind: 'sync' | 'backtest') {
    return this.db.list(kind === 'sync' ? syncKind : backtestKind).map(({ result, ...row }) => ({
      ...row,
      params: row.params,
      status: row.status,
      retryAt: row.retryAt,
      metrics: row.metrics ?? result?.metrics,
      coverage: row.coverage ?? result?.coverage,
    }))
  }
  async get(kind: 'sync' | 'backtest', id: unknown) {
    const row = this.db.get(kind === 'sync' ? syncKind : backtestKind, id)
    if (kind === 'backtest' && row.status === 'completed')
      return { ...row, result: await this.repo.backtestResult(row.id) }
    return row
  }
  create(kind: 'sync', params: SyncParams, daily?: DailySyncAttempt): Entity
  create(kind: 'backtest', params: BacktestParams): Entity
  create(kind: 'sync' | 'backtest', params: SyncParams | BacktestParams, daily?: DailySyncAttempt) {
    requireValue(!this.closed, '服务正在停止', 503)
    const table = kind === 'sync' ? syncKind : backtestKind
    const queue = this.db.list(table).filter((r) => r.status === 'queued' || r.status === 'running')
    requireValue(queue.length < 5, '后台任务队列已满', 429)
    return this.enqueue(
      () => this.db.create(table, { params, status: 'queued', progress: 0, total: 0 }),
      daily,
    )
  }
  batch(params: BacktestParams[]) {
    requireValue(!this.closed,'服务正在停止',503)
    const pending=this.db.list(backtestKind).filter(row=>['queued','running'].includes(row.status)).length
    requireValue(pending+params.length<=5,'后台任务队列容量不足，请稍后再试',429)
    const rows=this.db.transaction(()=>params.map(p=>this.db.create(backtestKind,{params:p,status:'queued',progress:0,total:0})))
    this.dispatch()
    return rows
  }
  private enqueue(write: () => Entity, daily?: DailySyncAttempt) {
    const record = daily
      ? this.db.transaction(() => {
          const task = write()
          const previous = this.db.read(dailySyncKey)?.taskId
          const unfinished = previous !== undefined && previous !== task.id
            ? this.db.list(syncKind).find((row) => row.id === previous) : undefined
          if (unfinished?.retryAt) this.db.update(syncKind, unfinished.id, { retryAt: null })
          this.db.save(dailySyncKey, { ...daily, taskId: task.id })
          return task
        })
      : write()
    this.dispatch()
    return record
  }
  cancel(kind: 'sync' | 'backtest', key: unknown) {
    const table = kind === 'sync' ? syncKind : backtestKind,
      row = this.db.get(table, key)
    if (!['queued', 'running'].includes(row.status) && !row.retryAt) return row
    this.active.get(row.id)?.controller.abort()
    return this.db.update(table, row.id, { status: 'cancelled', retryAt: null })
  }
  retry(kind: 'sync' | 'backtest', key: unknown, daily?: DailySyncAttempt) {
    const table = kind === 'sync' ? syncKind : backtestKind,
      row = this.db.get(table, key)
    requireValue(!['queued', 'running'].includes(row.status), '任务仍在运行', 409)
    return this.enqueue(
      () => this.db.update(table, row.id, {
        status: 'queued',
        progress: 0,
        total: 0,
        error: null,
        result: null,
        metrics: null,
        coverage: null,
        retryAt: null,
        retryCount: (row.retryCount ?? 0) + 1,
        dailyReady: false,
      }),
      daily,
    )
  }
  retryDue() {
    const dailyTaskId = this.db.read(dailySyncKey)?.taskId
    const tasks = this.db.list(syncKind)
    const active = tasks.filter((row) => ['queued', 'running'].includes(row.status))
    const used = new Set(active.flatMap((row) => row.params.kinds))
    for (const row of tasks.filter((row) => row.id !== dailyTaskId && row.retryAt && row.retryAt <= Date.now()
      && ['failed', 'partial'].includes(row.status)).sort((a, b) => a.retryAt - b.retryAt)) {
      if (active.length >= 5) break
      if (row.params.kinds.some((kind: string) => used.has(kind))) continue
      active.push(this.retry('sync', row.id))
      row.params.kinds.forEach((kind: string) => used.add(kind))
    }
  }

  private syncRetryAt(row: Entity, messages: string[], earliest = 0) {
    const daily = this.db.read(dailySyncKey)
    const attempt = row.retryCount ?? (daily?.taskId === row.id ? daily.retries ?? 0 : 0)
    const transient = messages.some(transientSourceFailure)
    if (!transient && (daily?.taskId !== row.id || attempt >= 3)) return null
    return nextSyncRetry(attempt, Math.max(earliest, this.sources.retryAt(messages)))
  }

  private notifyHistory(params: SyncParams) {
    if (!params.kinds.some((kind) => ['daily', 'minutes', 'metadata'].includes(kind))) return
    const revision = Number(this.db.read('quant-history-revision')?.revision ?? 0) + 1
    this.db.save('quant-history-revision', { revision })
    this.historicalDataChanged?.()
  }
  resumeDailyClose(day: string, configured?: SyncParams) {
    const waiting = this.db.list(syncKind).find((row) => row.status === 'partial' &&
      row.params.end === day && row.result?.waitingForDailyClose === true)
    if (!waiting) return null
    const requested = waiting.params as SyncParams
    const coversCodes = !requested.codes.length || Boolean(configured?.codes.length &&
      configured.codes.every((code) => requested.codes.includes(code)))
    const covers = !configured || (coversCodes && requested.start <= configured.start &&
      configured.kinds.every((kind) => requested.kinds.includes(kind)))
    return this.retry('sync', waiting.id, covers ? { day, retries: 0 } : undefined)
  }
  async remove(kind: 'sync' | 'backtest', key: unknown) {
    const row = this.db.get(kind === 'sync' ? syncKind : backtestKind, key)
    requireValue(!['queued', 'running'].includes(row.status), '请先取消任务', 409)
    if (kind === 'backtest') await this.repo.deleteBacktestResult(row.id)
    this.db.remove(kind === 'sync' ? syncKind : backtestKind, row.id)
  }
  start() {
    for (const kind of [syncKind, backtestKind])
      for (const row of this.db.byStatus(kind, 'running')) this.db.update(kind, row.id, { status: 'queued', dailyReady: false })
    const latest = this.db.list(syncKind)[0]
    if (latest && latest.id !== this.db.read(dailySyncKey)?.taskId && latest.retryAt === undefined
      && ['partial', 'failed'].includes(latest.status)) {
      const messages: string[] = latest.result?.errors?.map((error: { message: string }) => error.message) ?? [latest.error ?? '']
      const retryAt = this.syncRetryAt(latest, messages)
      if (retryAt) this.db.update(syncKind, latest.id, { retryAt })
    }
    this.dispatch()
  }
  private dispatch() {
    if (this.closed) return
    for (const kind of [syncKind, backtestKind] as const) {
      const running = this.db.byStatus(kind, 'running')
      const used = new Set(running.flatMap((row) => row.params.kinds ?? []))
      const limit = kind === syncKind ? 4 : 1
      for (const queued of this.db.byStatus(kind, 'queued').reverse()) {
        if (running.length >= limit) break
        const kinds: string[] = queued.params.kinds ?? []
        if (this.active.has(queued.id) || kinds.some((item) => used.has(item))) continue
        const controller = new AbortController()
        running.push(queued)
        kinds.forEach((item) => used.add(item))
        this.db.update(kind, queued.id, { status: 'running' })
        const promise = this.execute(kind, queued, controller.signal).finally(() => {
          this.active.delete(queued.id)
          this.dispatch()
        })
        this.active.set(queued.id, { controller, promise })
      }
    }
  }
  private async execute(kind: typeof syncKind | typeof backtestKind, row: Entity, signal: AbortSignal) {
    try {
      const progress = (done: number, total: number, stage?: string) => {
        if (!signal.aborted) this.db.update(kind, row.id, { progress: done, total, stage })
      }
      if (kind === syncKind) {
        const dailyReady = () => {
          if (signal.aborted) return
          this.db.update(kind, row.id, { dailyReady: true })
          if (row.params.kinds.some((item: string) => item !== 'daily')) this.notifyHistory(row.params)
        }
        const result = await this.sync(row.params, signal, progress, dailyReady)
        if (!signal.aborted) {
          const retryAt = result.errors.length ? this.syncRetryAt(row, result.errors.map((error) => error.message)) : null
          this.db.update(kind, row.id, {
            status: result.errors.length ? 'partial' : 'completed',
            result,
            retryAt,
          })
          this.notifyHistory(row.params)
        }
      } else {
        const p = row.params as BacktestParams
        const benchmark = await this.repo.benchmark(p.benchmark, p.start, p.end)
        const dates = await this.repo.days(p.start, p.end)
        const available = new Set(benchmark.map((row) => row.date))
        if (!benchmark.length || dates.some((row) => !available.has(row.date)))
          await this.sources.benchmark(p.benchmark, p.start, p.end, signal).catch(() => undefined)
        signal.throwIfAborted()
        const result = await this.backtest.run(p, signal, progress)
        signal.throwIfAborted()
        await this.repo.saveBacktestResult(row.id, result)
        if (!signal.aborted)
          this.db.update(kind, row.id, {
            status: 'completed',
            metrics: result.metrics,
            coverage: result.coverage,
            incompleteDays: result.missingDates.length,
          })
      }
    } catch (error) {
      if (signal.aborted) return
      this.db.logs.background(kind, error)
      const message = error instanceof Error ? error.message : reason(error)
      const retryAt = kind === syncKind ? this.syncRetryAt(row, [message], retryAfter(error)) : null
      this.db.update(kind, row.id, { status: 'failed', error: reason(error), retryAt })
      if (kind === syncKind) this.notifyHistory(row.params)
    }
  }
  private async sync(
    requested: SyncParams,
    signal: AbortSignal,
    progress: (done: number, total: number, stage?: string) => void,
    dailyReady: () => void = () => undefined,
  ) {
    const errors: { code: string; kind: string; message: string }[] = []
    let params = requested
    let waitingForDailyClose = false
    const today = date()
    if (requested.kinds.includes('daily') && requested.end === today && stamp().slice(11, 16) < '18:00') {
      const calendar = await this.sources.calendar().catch(() => null)
      const weekday = new Date(today).getUTCDay()
      const tradingToday = calendar ? calendar.trading?.includes(today) : weekday > 0 && weekday < 6
      if (tradingToday) {
        waitingForDailyClose = true
        const closed = calendar?.trading?.filter((day: string) => day < today).sort().at(-1) ?? date(Date.now() - 86400000)
        errors.push({ code: 'ALL', kind: 'daily', message: `当日历史日线等待收盘后同步，当前历史范围截至 ${closed}` })
        params = { ...requested, end: closed }
        if (params.start > params.end) return { stocks: 0, errors, total: 0, waitingForDailyClose }
      }
    }
    const all = await this.sources.instruments()
    const selected = params.codes.length
      ? params.codes.map(
          (code) =>
            all.find((row) => row.code === code) ??
            ({ code, name: code, market: code.slice(-2) } as StockMeta),
        )
      : all
    let stocks = selected.filter(
      (stock) =>
        (!stock.listed || stock.listed <= params.end) && (!stock.delisted || stock.delisted >= params.start),
    )
    requireValue(stocks.length, '请先同步标的列表或选择股票', 409)
    const handlers = {
      daily: async (stock: StockMeta) => {
        const lookback = await this.repo.daily(
          stock.code,
          new Date(Date.parse(params.start) - 550 * 86400000).toISOString().slice(0, 10),
          params.start,
        )
        const buffer = lookback.length >= 250 ? 10 : 550
        const historyStart = new Date(Date.parse(params.start) - buffer * 86400000).toISOString().slice(0, 10)
        const bars = await this.sources.daily(stock, historyStart, params.end, signal)
        requireValue(bars.length, '日线数据缺失', 502)
        await this.repo.saveDaily(bars)
        if (params.codes.length && bars.some((bar)=>bar.tradable && (bar.pe==null || bar.pb==null || bar.marketCap==null)))
          await this.sources.stockValuations(stock, historyStart, params.end, signal)
        return bars.at(-1)!.date
      },
      minutes: async (stock: StockMeta) => {
        const rows = await this.sources.minutes(stock, params.start, params.end, signal)
        requireValue(rows.length, '分钟行情缺失', 502)
        await this.repo.saveHistoricalMinutes(rows)
        return rows.at(-1)!.date
      },
      financial: (stock: StockMeta) => this.sources.financial(stock, signal, params.start),
      holders: (stock: StockMeta) => this.sources.holders(stock, params.start, params.end, signal),
    }
    let count = 0
    const dailyKind = params.kinds.includes('daily')
    const bulk = dailyKind && !params.codes.length && this.sources.configured
    const metadata = params.kinds.includes('metadata')
    const kinds = params.kinds.filter((kind): kind is keyof typeof handlers => kind !== 'metadata')
    progress(0, stocks.length * kinds.length + Number(metadata), bulk ? 'dump' : 'metadata')
    let dumpCovered = bulk && await this.repo.contiguousCoverage('dump', 'all', params.start, params.end)
    if (bulk && !dumpCovered) {
      try {
        await this.sources.marketDump(params.start, params.end, signal)
        await this.repo.saveCoverage('dump', 'all', params.start, params.end)
        dumpCovered = true
        const known = await this.repo.meta()
        stocks = known.filter(
          (stock) =>
            isAShare(stock.code) &&
            (!stock.listed || stock.listed <= params.end) &&
            (!stock.delisted || stock.delisted >= params.start),
        )
      } catch (error) {
        signal.throwIfAborted()
        errors.push({ code: 'ALL', kind: 'dump', message: reason(error) })
      }
    }
    if (bulk) {
      try {
        await this.sources.corporateActions(params.end, signal)
      } catch (error) {
        signal.throwIfAborted()
        errors.push({ code: 'ALL', kind: 'corporate-actions', message: reason(error) })
      }
    }
    if (dailyKind) {
      for (const code of ['000300.SH', '000905.SH', '000852.SH']) {
        signal.throwIfAborted()
        await this.sources
          .benchmark(code, params.start, params.end, signal)
          .catch((error) => errors.push({ code, kind: 'benchmark', message: reason(error) }))
      }
    }
    const total = stocks.length * kinds.length + Number(metadata)
    let metadataTotal = 1
    if (metadata) {
      try {
        if (!(await this.repo.coverage('metadata-nature', 'all', today, today)).length) {
          await this.sources.companyNatures(all, signal)
          await this.repo.saveCoverage('metadata-nature', 'all', today, today)
        }
      } catch (error) {
        signal.throwIfAborted()
        errors.push({ code: 'ALL', kind: 'metadata', message: reason(error) })
      }
      try {
        if (!(await this.repo.coverage('metadata', 'all', params.end, params.end)).length) {
          const result = await this.sources.classifications(
            stocks,
            params.start,
            params.end,
            signal,
            (done, steps) => {
              metadataTotal = steps
              if (!kinds.length) progress(done, steps, 'metadata')
            },
          )
          errors.push(...result)
          if (!result.length) await this.repo.saveCoverage('metadata', 'all', params.end, params.end)
        }
      } catch (error) {
        signal.throwIfAborted()
        errors.push({ code: 'ALL', kind: 'metadata', message: reason(error) })
      }
      count++
      progress(kinds.length ? count : metadataTotal, kinds.length ? total : metadataTotal, 'metadata')
    }
    for (const kind of kinds) {
      if (!params.codes.length && ['financial', 'holders'].includes(kind)) {
        const update = (done: number, total: number) =>
          progress(
            count + Math.floor((done / total) * stocks.length),
            stocks.length * kinds.length + Number(metadata),
            kind,
          )
        const result =
          kind === 'financial'
            ? await this.sources.marketFinancial(stocks, params.start, params.end, signal, update)
            : await this.sources.marketHolders(stocks, params.start, params.end, signal, update)
        errors.push(...result)
        count += stocks.length
        continue
      }
      if (
        !params.codes.length &&
        (kind === 'minutes' ||
          (kind === 'daily' && dumpCovered))
      ) {
        const latest = await this.repo.latestDay()
        if (kind === 'daily' && latest) {
          try {
            await this.sources.latestValuations(latest, signal)
          } catch (error) {
            signal.throwIfAborted()
            this.db.logs.background('quant-sync', error, 'warn')
          }
        }
        if (kind === 'minutes' && latest) {
          const priority = new Set(
            (await this.repo.dailyOn(latest))
              .filter((row) => row.floatCap != null && row.floatCap >= 40 && row.floatCap <= 140)
              .map((row) => row.code),
          )
          stocks.sort((a, b) => Number(priority.has(b.code)) - Number(priority.has(a.code)))
        }
        if (kind === 'daily') {
          let historical = 0,
            valuations = 0,
            restored = 0,
            restoreTotal = 0
          const update = () =>
            progress(
              count +
                Math.floor(
                  ((historical + valuations + restored) * stocks.length) / (2 * stocks.length + restoreTotal),
                ),
              total,
              kind,
            )
          const priceErrors = await this.sources.restoreMissingDaily(stocks, params.start, params.end, signal, (done, steps) => {
            restored = done
            restoreTotal = steps
            update()
          })
          const valuationErrors = await this.sources.marketValuationHistory(stocks, params.start, params.end, signal, (done) => {
            valuations = done
            update()
          })
          const historyErrors = await this.sources.marketHistory(kind, stocks, params.start, params.end, signal, (done) => {
            historical = done
            update()
          })
          const noTrading = await this.repo.coverageCodes('no-trading', params.start, params.end)
          const valuationGaps = await this.repo.marketValuationGaps(params.start, params.end)
          errors.push(...[...priceErrors, ...valuationErrors.filter((error) => valuationGaps.has(error.code)), ...historyErrors]
            .filter((error) => !noTrading.has(error.code)))
        } else {
          const recent = Date.parse(params.end) - Date.parse(params.start) <= 30 * 86400000
          const result = recent
            ? await this.sources.recentMarketMinutes(stocks, params.start, params.end, signal, (done) =>
                progress(count + done, total, kind),
              )
            : await this.sources.marketHistory(kind, stocks, params.start, params.end, signal, (done) =>
                progress(count + done, total, kind),
              )
          errors.push(...result)
        }
        count += stocks.length
        if (kind === 'daily') dailyReady()
        continue
      }
      for (const stock of stocks) {
        signal.throwIfAborted()
        try {
          const saved = await this.repo.coverage(kind, stock.code, params.start, params.end)
          if (!saved.length) {
            const until = await handlers[kind](stock)
            signal.throwIfAborted()
            const finish =
              typeof until === 'string' && params.end === date() && until < params.end ? until : params.end
            if (finish >= params.start) await this.repo.saveCoverage(kind, stock.code, params.start, finish)
            if (finish < params.end && params.start === params.end)
              errors.push({
                code: stock.code,
                kind,
                message: '当日历史数据尚未就绪',
              })
          }
        } catch (error) {
          if (signal.aborted) throw error
          errors.push({ code: stock.code, kind, message: reason(error) })
        }
        progress(++count, total, kind)
      }
      if (kind === 'daily') dailyReady()
    }
    return { stocks: stocks.length, errors, total, waitingForDailyClose }
  }
  async close() {
    this.closed = true
    for (const item of this.active.values()) item.controller.abort()
    await Promise.allSettled([...this.active.values()].map((item) => item.promise))
  }
}
