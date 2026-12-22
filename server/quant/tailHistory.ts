import { date, reason, type Row } from '../core.js'
import type { Store } from '../store.js'
import { tailStrategy, type FactorRow, type MinuteBar, type TailConfig, type TailPerformanceReport, type TailResult } from '../../shared/quant.js'
import { completeClosingMinutes, intradayFactors, numeric } from './factors.js'
import type { HistoricalTailCandidate, QuantRepository, TailMinuteCandidate } from './repository.js'
import { TailMinuteSourcePaused, type QuantSources } from './sources.js'
import type { TailSelection } from './tail.js'
import { select } from './strategy.js'
import { closingSnapshotQuotes, monthsBefore, tailPerformance } from './tailPerformance.js'
import { tailMarketEvaluations } from './tailMarket.js'
import { jitter, retryAfter, transientSourceFailure } from '../sourceRetry.js'

const cacheKey = 'quant-tail-performance-history'
const candidateKey = (row: { date: string; code: string }) => row.date + '|' + row.code
type CachedReport = { key: string; report: TailPerformanceReport; selections?: TailResult[]; closingRevision?: string }
const closingRevision = (snapshot: Row | undefined, end: string) =>
  snapshot?.date === end && snapshot.time >= '15:00' ? `${end}:${snapshot.capturedAt ?? snapshot.time}` : undefined

function minuteGroups(rows: MinuteBar[]) {
  const groups = new Map<string, MinuteBar[]>()
  for (const bar of rows) {
    const key = candidateKey(bar)
    const group = groups.get(key) ?? []
    group.push(bar)
    groups.set(key, group)
  }
  return groups
}

function priorSessions(candidate: HistoricalTailCandidate): TailMinuteCandidate[] {
  return candidate.previousDates.map((day, index) => ({
    code: candidate.code, date: day, close: candidate.previousCloses[index], volume: candidate.previousVolumes[index],
  }))
}

function requiredSessions(candidates: readonly HistoricalTailCandidate[]) {
  const pairs = new Map<string, TailMinuteCandidate>()
  for (const candidate of candidates)
    for (const session of [candidate, ...priorSessions(candidate)]) pairs.set(candidateKey(session), session)
  return [...pairs.values()]
}

async function loadClosingMinutes(
  repository: QuantRepository,
  sessions: TailMinuteCandidate[],
  candidates: readonly HistoricalTailCandidate[],
  signal: AbortSignal,
) {
  const candidateKeys = new Set(candidates.map(candidateKey))
  const volumes = new Map<string, number>()
  const bars = new Map<string, MinuteBar[]>()
  for (let index = 0; index < sessions.length; index += 3000) {
    signal.throwIfAborted()
    const batch = sessions.slice(index, index + 3000)
    const groups = minuteGroups(await repository.historicalTailMinutes(batch))
    for (const session of batch) {
      const key = candidateKey(session)
      const points = groups.get(key) ?? []
      if (!completeClosingMinutes(points, session.close, session.volume)) continue
      volumes.set(key, points.reduce((sum, point) => sum + point.volume, 0))
      if (candidateKeys.has(key)) bars.set(key, points)
    }
  }
  return { volumes, bars }
}

function missingCandidates(candidates: readonly HistoricalTailCandidate[], volumes: Map<string, number>) {
  return candidates.filter((candidate) =>
    [candidate, ...priorSessions(candidate)].some((session) => !volumes.has(candidateKey(session))),
  )
}

function closingRow(
  candidate: HistoricalTailCandidate,
  bars: MinuteBar[],
  previousVolumes: number[],
  settings: TailConfig,
) {
  const row: FactorRow = {
    code: candidate.code,
    name: candidate.code,
    date: candidate.date,
    score: null,
    values: {
      close: candidate.close,
      floatCap: candidate.floatCap,
      changePct: candidate.changePct,
      openPct: candidate.openPct,
      ma5: candidate.ma5,
      ma10: candidate.ma10,
      ma20: candidate.ma20,
      bullishMa: true,
      isSt: false,
      market: candidate.code.slice(-2),
    },
  }
  return intradayFactors(row, bars, previousVolumes, settings)
}

export class TailHistory {
  private active?: { key: string; controller: AbortController; promise: Promise<void> }
  private retryTimer?: NodeJS.Timeout
  private closed = false

  constructor(
    private repository: QuantRepository,
    private sources: QuantSources,
    private tail: TailSelection,
    private db: Store,
  ) {}

  private cached(): CachedReport | undefined {
    return this.db.read(cacheKey) as CachedReport | undefined
  }

  private scheduleRetry(report: TailPerformanceReport) {
    clearTimeout(this.retryTimer)
    if (this.closed || report.status !== 'waiting' || !report.retryAt) return
    this.retryTimer = setTimeout(() => {
      void this.request().catch((error) => this.db.logs.background('quant-tail-history', error))
    }, Math.max(1000, report.retryAt - Date.now()))
    this.retryTimer.unref()
  }

  async request(force = false): Promise<TailPerformanceReport> {
    const end = date()
    const latest = await this.repository.latestDay()
    const cached = this.cached()
    const pendingDaily = latest && this.db.byStatus('quant-sync', 'running').some((task) =>
      !task.dailyReady && task.params.kinds.includes('daily') && task.params.start <= latest && task.params.end >= latest)
    const previousSignal = cached?.report.signalEnd
    const ready = latest && pendingDaily && previousSignal && previousSignal < latest ? previousSignal : latest
    const signalEnd = ready && ready < end ? ready : ready ? end : null
    const settings = this.tail.settings()
    const { enabled, ...strategySettings } = settings
    const revision = this.db.read('quant-history-revision')?.revision
    const key = JSON.stringify({ version: 4, end, signalEnd, settings: strategySettings, revision })
    if (cached?.key === key) {
      if (this.active?.key === key) return cached.report
      const snapshot = this.db.read('quant-quote-snapshot')
      const quoteRevision = closingRevision(snapshot, end)
      if (cached.selections && (!Array.isArray(cached.report.topOnePeriods) || cached.closingRevision !== quoteRevision)) {
        Object.assign(cached.report, await tailPerformance(
          this.repository, cached.selections, end, this.db.read('calendar')?.trading,
          closingSnapshotQuotes(snapshot, end), settings,
        ))
        cached.closingRevision = quoteRevision
        if (this.cached()?.key === key && !this.active) this.db.save(cacheKey, cached)
      }
      const waiting = cached.report.status === 'waiting'
      if (waiting && (cached.report.retryAt ?? 0) > Date.now()) {
        this.scheduleRetry(cached.report)
        return cached.report
      }
      if (!force && !waiting && cached.report.status !== 'running') return cached.report
    }
    clearTimeout(this.retryTimer)
    const previous = this.active
    previous?.controller.abort()
    const controller = new AbortController()
    const report: TailPerformanceReport = {
      status: 'running', stage: 'planning', marketScope: settings.marketScope, start: monthsBefore(end, 12), end, signalEnd,
      exitRules: { exitStopLoss: settings.exitStopLoss, exitTakeProfit: settings.exitTakeProfit },
      totalDays: 0, completedDays: 0, marketFilteredDays: 0, marketMissingDays: 0, totalCandidates: 0, missingCandidates: 0,
      minutesTotal: 0, minutesAttempted: 0, minutesFilled: 0, missingDays: [], periods: [], topOnePeriods: [],
    }
    const save = (selections?: TailResult[], quoteRevision?: string) => {
      if (!controller.signal.aborted) this.db.save(cacheKey, { key, report, selections, closingRevision: quoteRevision })
    }
    save()
    const promise = (async () => {
      await previous?.promise
      controller.signal.throwIfAborted()
      if (this.closed) return
      await this.db.logs.track('quant-tail-history', () =>
        this.calculate(report, settings, controller.signal, save),
      )
    })().catch((error) => {
      if (controller.signal.aborted) return
      this.db.logs.background('quant-tail-history', error)
      const transient = transientSourceFailure(error)
      report.status = transient ? 'waiting' : 'failed'
      if (transient) report.retryAt = Math.max(Date.now() + jitter(15 * 60_000), retryAfter(error))
      report.error = reason(error)
      save()
    }).finally(() => {
      if (this.active?.controller === controller) {
        this.active = undefined
        if (!controller.signal.aborted) this.scheduleRetry(report)
      }
    })
    this.active = { key, controller, promise }
    return report
  }

  private async calculate(
    report: TailPerformanceReport,
    settings: TailConfig,
    signal: AbortSignal,
    save: (selections?: TailResult[], quoteRevision?: string) => void,
  ) {
    const calendar: string[] = this.db.read('calendar')?.trading ?? []
    const end = report.signalEnd
    const [storedDays, dailyDays, dailyCandidates] = end ? await Promise.all([
      this.repository.tailTradingDays(report.start, end),
      this.repository.days(report.start, end),
      this.repository.historicalTailCandidates(report.start, end, settings),
    ]) : [[], [], []] as const
    signal.throwIfAborted()
    const days = [...new Set([
      ...storedDays.map((row) => row.date),
      ...calendar.filter((day) => end && day >= report.start && day <= end),
    ])].sort()
    const availableDays = new Set(dailyDays.map((row) => row.date))
    const marketFilters = await tailMarketEvaluations(this.repository, this.sources, settings, days, signal)
    const marketFilteredDays = days.filter((day) => marketFilters.get(day)?.status === 'filtered')
    const marketMissingDays = days.filter((day) => marketFilters.get(day)?.status === 'unavailable')
    const candidates = dailyCandidates.filter((row) =>
      !marketFilters.has(row.date) || marketFilters.get(row.date)?.status === 'passed',
    )
    const strategy = tailStrategy(settings)
    const sessions = requiredSessions(candidates)
    let minutes = await loadClosingMinutes(this.repository, sessions, candidates, signal)
    let missing = sessions.filter((session) => !minutes.volumes.has(candidateKey(session)))
    Object.assign(report, { totalDays: days.length, totalCandidates: candidates.length,
      marketFilteredDays: marketFilteredDays.length, marketMissingDays: marketMissingDays.length,
      missingCandidates: missingCandidates(candidates, minutes.volumes).length, minutesTotal: missing.length, stage: 'minutes' })
    save()
    let paused: TailMinuteSourcePaused | undefined
    for (let attempt = 0; attempt < 2 && missing.length; attempt++) {
      const offset = report.minutesAttempted
      const alreadyFilled = report.minutesFilled
      report.minutesTotal = offset + missing.length
      try {
        await this.sources.fillTailMinutes(missing, signal, (attempted, filled) => {
          report.minutesAttempted = offset + attempted
          report.minutesFilled = alreadyFilled + filled
          save()
        })
      } catch (error) {
        if (!(error instanceof TailMinuteSourcePaused)) throw error
        paused = error
      }
      minutes = await loadClosingMinutes(this.repository, sessions, candidates, signal)
      const remaining = sessions.filter((session) => !minutes.volumes.has(candidateKey(session)))
      if (paused || remaining.length === missing.length) break
      missing = remaining
    }
    signal.throwIfAborted()
    report.stage = 'calculating'
    save()
    const unresolved = missingCandidates(candidates, minutes.volumes)
    const incompleteDays = new Set([
      ...days.filter((day) => !availableDays.has(day)),
      ...marketMissingDays,
      ...unresolved.map((candidate) => candidate.date),
    ])
    const rowsByDate = new Map<string, FactorRow[]>()
    for (const candidate of candidates) {
      if (incompleteDays.has(candidate.date)) continue
      const rows = rowsByDate.get(candidate.date) ?? []
      const previousVolumes = priorSessions(candidate).map((session) => minutes.volumes.get(candidateKey(session))!)
      rows.push(closingRow(candidate, minutes.bars.get(candidateKey(candidate))!, previousVolumes, settings))
      rowsByDate.set(candidate.date, rows)
    }
    const selections: TailResult[] = days.filter((day) => !incompleteDays.has(day)).map((day) => {
      const rows = rowsByDate.get(day) ?? []
      return {
        date: day, time: '15:00', final: true, universe: rows.length,
        candidates: rows.length, evaluated: rows.length, coverage: 1, source: 'historical-close',
        rows: select(rows, strategy).slice(0, settings.limit).map((row) => ({
          ...row, score: numeric(row.values.tailScore),
        })),
        scoreWeights: { ...settings.weights },
        marketFilter: marketFilters.get(day),
      }
    })
    const snapshot = this.db.read('quant-quote-snapshot')
    const quotes = closingSnapshotQuotes(snapshot, report.end)
    Object.assign(report, await tailPerformance(this.repository, selections, report.end, calendar, quotes, settings))
    signal.throwIfAborted()
    report.completedDays = selections.length
    report.missingDays = [...incompleteDays].sort()
    report.missingCandidates = unresolved.length
    report.status = unresolved.length || marketMissingDays.length ? 'waiting' : !days.length || incompleteDays.size ? 'partial' : 'completed'
    if (report.status === 'waiting') {
      report.retryAt = paused?.retryAt ?? Date.now() + jitter(15 * 60000)
      report.error = paused?.message ?? (marketMissingDays.length
        ? '大盘趋势或市场情绪行情尚未补齐，将自动重试'
        : '部分历史分钟行情尚未补齐，将自动重试')
    }
    if (!days.length) report.error = '历史日线行情尚未同步'
    save(selections, closingRevision(snapshot, report.end))
  }

  async refresh() {
    if (!this.closed && this.cached()) await this.request()
  }

  async resume() {
    const report = this.cached()?.report
    const status = report?.status
    if ((status === 'partial' && report?.missingCandidates) || (status === 'failed' && transientSourceFailure(report?.error ?? ''))) await this.request(true)
    else if (report) await this.request()
  }

  async close() {
    this.closed = true
    clearTimeout(this.retryTimer)
    this.active?.controller.abort()
    await this.active?.promise
  }
}
