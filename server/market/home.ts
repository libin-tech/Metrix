import { hasClosingHistory, hasMarketInsightsData, mergeHomeSection, type ClosingSession, type DashboardSection } from '../../shared/home.js'
import { date, marketPeriod, type Row } from '../core.js'
import type { Store } from '../store.js'
import { calendarThrough, tradingDays } from './calendar.js'

const dayMs = 86400000
const open = (day: string) => Date.parse(day + 'T09:30:00+08:00')
export const closeTime = (day: string) => Date.parse(day + 'T15:00:00+08:00')
const weekend = (ms: number) => [0, 6].includes(new Date(ms).getUTCDay())

export function closingSession(now: number, calendar?: Row): ClosingSession | null {
  const today = date(now)
  const through = calendarThrough(calendar)
  const trading = tradingDays(calendar)
  let candidate = open(today)
  while (candidate > now || weekend(candidate)) candidate -= dayMs
  const day =
    through && through >= date(candidate)
      ? ([...trading].filter(d => d <= date(candidate)).sort().at(-1) ?? date(candidate))
      : date(candidate)
  if (day === today && now < closeTime(today)) return null

  let resumeAt = open(today)
  while (
    resumeAt <= now ||
    weekend(resumeAt) ||
    (through && date(resumeAt) <= through && !trading.has(date(resumeAt)))
  )
    resumeAt += dayMs
  return { day, resumeAt }
}

function unconfirmedSession(now: number, calendar?: Row): ClosingSession {
  const today = date(now)
  const day = [...tradingDays(calendar)].filter(d => d < today).sort().at(-1) ??
    closingSession(open(today) - 1, calendar)!.day
  const resumeAt = now < open(today) ? open(today) :
    now < closeTime(today) ? Math.min(now + 15 * 60000, closeTime(today)) :
    closingSession(now, calendar)!.resumeAt
  return { day, resumeAt, calendarPending: true }
}

type Section = DashboardSection | 'history'
type ClosingRetry = { day: string; attempts: number; retryAt: number | null }
export type HomeLoadResult = { data: Row; cacheable: boolean; retryAt?: number | null; fallback?: boolean }

const closingRetryDelays = [60000, 300000]
const closingRetryWindow = 600000

const closingQuote = (quote: Row | undefined, day: string) =>
  quote?.tradeDate === day && quote.asOf >= day + ' 15:00:00'

const valid: Record<Section, (data: Row, day: string) => boolean> = {
  overview: ({ marketActivity, marketIndex, marketTurnover }, day) =>
    closingQuote(marketActivity, day) &&
    closingQuote(marketIndex?.sh000001, day) &&
    closingQuote(marketIndex?.sz399001, day) &&
    marketTurnover?.history?.at(-1)?.date === day,
  insights: (data, day) =>
    !data.unavailable?.length && (!data.asOf || data.asOf >= day + ' 15:00:00') && hasMarketInsightsData(data),
  history: (data, day) => hasClosingHistory(day, data),
}

export class HomeCache {
  private pending = new Map<string, Promise<HomeLoadResult>>()
  private pendingSession?: Promise<ClosingSession | null>

  private closed?: ClosingSession

  constructor(
    private db: Store,
    private calendar: () => Promise<Row>,
  ) {}

  async session() {
    const now = Date.now()
    if (this.closed && now < this.closed.resumeAt) return this.closed
    const saved = this.db.read('calendar')
    const session = closingSession(now, saved)
    const today = date(now)
    const through = calendarThrough(saved) ?? ''
    const covered = through >= today && (!session || through >= date(session.resumeAt) || session.day !== today)
    if (weekend(open(today)) || covered) {
      this.closed = session ?? undefined
      return session
    }
    if (!this.pendingSession) this.pendingSession = this.refreshSession(saved)
      .finally(() => { this.pendingSession = undefined })
    return this.pendingSession
  }

  private async refreshSession(saved?: Row) {
    const fresh = await this.calendar().catch(() => undefined)
    const calendar = calendarThrough(fresh) ? fresh : saved
    const current = Date.now()
    const confirmed = (calendarThrough(calendar) ?? '') >= date(current)
    const result = confirmed || weekend(open(date(current)))
      ? closingSession(current, calendar)
      : unconfirmedSession(current, calendar)
    this.closed = result ?? undefined
    return result
  }

  preview(section: DashboardSection, session: ClosingSession | null) {
    const closed = this.db.read('home:' + section)
    if (session && closed?.day === session.day) return undefined
    return this.db.read('home:latest:' + section)?.data ?? closed?.data
  }

  private closingDeadline(session: ClosingSession) {
    return Math.min(closeTime(session.day) + closingRetryWindow, session.resumeAt)
  }

  private retryState(section: Section, session: ClosingSession, now: number): ClosingRetry | undefined {
    const key = 'home:retry:' + section
    const saved = this.db.read(key) as ClosingRetry | undefined
    const expired = now >= this.closingDeadline(session)
    if (saved?.day === session.day) {
      if (saved.retryAt !== null && expired) {
        saved.retryAt = null
        this.db.save(key, saved)
      }
      return saved
    }
    // Earlier versions already recorded the time of the latest dashboard fetch.
    const previous = this.db.read('home:latest:' + section)
    if (expired && previous && previous.requestedAt >= closeTime(session.day) && previous.requestedAt < session.resumeAt) {
      const state = { day: session.day, attempts: 1, retryAt: null }
      this.db.save(key, state)
      return state
    }
    if (date(now) !== session.day) {
      const state = { day: session.day, attempts: 0, retryAt: null }
      this.db.save(key, state)
      return state
    }
  }

  private recordAttempt(section: Section, session: ClosingSession, attempts: number) {
    const delay = closingRetryDelays[attempts - 1]
    const retryAt = delay === undefined ? null : Date.now() + delay
    const next = retryAt !== null && retryAt < this.closingDeadline(session) ? retryAt : null
    this.db.save('home:retry:' + section, { day: session.day, attempts, retryAt: next })
    return next
  }

  private fallback(section: Section, session: ClosingSession, retryAt: number | null): HomeLoadResult {
    const latest = section === 'history' ? this.db.read('indices') : this.db.read('home:latest:' + section)
    const closed = this.db.read('home:' + section)?.data
    const previous = (section === 'history' ? closed ?? latest?.data : latest?.data ?? closed) ?? {}
    // A live bar for the closing day cannot be presented as a confirmed closing bar.
    const data = section === 'history'
      ? Object.fromEntries(Object.entries<Row[]>(previous).map(([symbol, rows]) =>
          [symbol, rows.filter(row => row.date < session.day)],
        ))
      : previous
    return { data, cacheable: false, fallback: true, retryAt }
  }

  private remember(section: Section, data: Row, requestedAt: number) {
    if (section === 'history') return
    const key = 'home:latest:' + section
    const saved = this.db.read(key)
    if (saved?.requestedAt > requestedAt) return
    const previous = saved?.data ?? this.db.read('home:' + section)?.data ?? {}
    const latest = mergeHomeSection(section, previous, data)
    if (Object.keys(latest).length) this.db.save(key, { data: latest, requestedAt })
  }

  async load(section: Section, session: ClosingSession | null, fetch: () => Promise<Row>): Promise<HomeLoadResult> {
    const requestedAt = Date.now()
    const key = 'home:' + section
    const old = session && this.db.read(key)
    if (old && old.day === session?.day) return { data: old.data, cacheable: true, retryAt: null }
    if (session?.calendarPending) return this.fallback(section, session, null)
    const flight = key + ':' + (session ? 'closed:' + session.day : marketPeriod(requestedAt))
    const pending = this.pending.get(flight)
    if (pending) return pending
    const retry = session ? this.retryState(section, session, requestedAt) : undefined
    if (session && retry && (retry.retryAt === null || retry.retryAt > requestedAt))
      return this.fallback(section, session, retry.retryAt)
    const attempts = (retry?.attempts ?? 0) + 1
    if (session) this.recordAttempt(section, session, attempts)
    const result = Promise.resolve().then(fetch)
      .then((data) => {
        this.remember(section, data, requestedAt)
        if (!session) return { data, cacheable: false }
        const cacheable = valid[section](data, session.day)
        if (cacheable) this.db.save(key, { day: session.day, data })
        return { data, cacheable, retryAt: cacheable ? null : this.recordAttempt(section, session, attempts) }
      })
      .catch((error) => {
        if (!session) throw error
        this.db.logs.background('dashboard', error)
        return this.fallback(section, session, this.recordAttempt(section, session, attempts))
      })
      .finally(() => this.pending.delete(flight))
    this.pending.set(flight, result)
    return result
  }
}
