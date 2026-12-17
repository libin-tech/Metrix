import { hasClosingHistory, hasMarketInsightsData, type ClosingSession } from '../../shared/home.js'
import { date, type Row } from '../core.js'
import type { Store } from '../store.js'

const dayMs = 86400000
const open = (day: string) => Date.parse(day + 'T09:30:00+08:00')
export const closeTime = (day: string) => Date.parse(day + 'T15:00:00+08:00')
const weekend = (ms: number) => [0, 6].includes(new Date(ms).getUTCDay())

export function closingSession(now: number, calendar?: Row): ClosingSession | null {
  const today = date(now)
  let candidate = open(today)
  while (candidate > now || weekend(candidate)) candidate -= dayMs
  const day =
    calendar?.day >= date(candidate)
      ? (calendar?.trading?.findLast((d: string) => d <= date(candidate)) ?? date(candidate))
      : date(candidate)
  if (day === today && now < closeTime(today)) return null

  let resumeAt = open(today)
  while (
    resumeAt <= now ||
    weekend(resumeAt) ||
    (calendar?.day === date(resumeAt) && !calendar.trading.includes(date(resumeAt)))
  )
    resumeAt += dayMs
  return { day, resumeAt }
}

type Section = 'overview' | 'insights' | 'history'

const closingQuote = (quote: Row | undefined, day: string) =>
  quote?.tradeDate === day && quote.asOf >= day + ' 15:00:00'

const valid: Record<Section, (data: Row, day: string) => boolean> = {
  overview: ({ marketActivity, marketIndex, marketTurnover }, day) =>
    closingQuote(marketActivity, day) &&
    closingQuote(marketIndex?.sh000001, day) &&
    closingQuote(marketIndex?.sz399001, day) &&
    marketTurnover?.history?.at(-1)?.date === day,
  insights: (data, day) => (!data.asOf || data.asOf >= day + ' 15:00:00') && hasMarketInsightsData(data),
  history: (data, day) => hasClosingHistory(day, data),
}

export class HomeCache {
  private pending = new Map<string, Promise<{ data: Row; cacheable: boolean }>>()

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
    if (saved?.day >= (session?.day ?? date(now))) return session
    const fresh = await this.calendar().catch(() => undefined)
    const result = closingSession(Date.now(), fresh)
    this.closed = result ?? undefined
    return result
  }

  async load(section: Section, session: ClosingSession | null, fetch: () => Promise<Row>) {
    if (!session) return { data: await fetch(), cacheable: false }
    const { day } = session
    const key = 'home:' + section
    const old = this.db.read(key)
    if (old && old.day === day) return { data: old.data, cacheable: true }
    const flight = key + day
    const pending = this.pending.get(flight)
    if (pending) return pending
    const result = fetch()
      .then((data) => {
        const cacheable = valid[section](data, day)
        if (cacheable) this.db.save(key, { day, data })
        return { data, cacheable }
      })
      .finally(() => this.pending.delete(flight))
    this.pending.set(flight, result)
    return result
  }
}
