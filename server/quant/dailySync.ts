import type { DailySyncStatus, SyncParams } from '../../shared/quant.js'
import { date, stamp, type Row } from '../core.js'
import type { Store } from '../store.js'
import type { QuantRepository } from './repository.js'
import { dailySyncKey, type DailySyncAttempt, type QuantTasks } from './tasks.js'

const retryDelays = [5, 15, 30].map((minutes) => minutes * 60_000)
const dayMs = 86400000
const nextDay = (day: string) => new Date(Date.parse(day) + dayMs).toISOString().slice(0, 10)
const weekend = (day: string) => [0, 6].includes(new Date(day).getUTCDay())
function historyCutoff(now: number) {
  let readyAt = stamp(now).slice(11, 16) < '18:00' ? now - dayMs : now
  while (weekend(date(readyAt))) readyAt -= dayMs
  return date(readyAt)
}
const active = (task?: { status: string }) => task?.status === 'queued' || task?.status === 'running'
const failed = (task?: { status: string }) => task?.status === 'failed' || task?.status === 'partial'
const calendarThrough = (calendar?: Row): string | undefined =>
  Array.isArray(calendar?.trading) ? calendar.through ?? calendar.day : undefined
const tradingDays = (calendar?: Row) => new Set<string>([...(calendar?.trading ?? []), ...(calendar?.futureTrading ?? [])])
const readySession = (calendar: Row | undefined, cutoff: string) =>
  [...tradingDays(calendar)].filter((day) => day <= cutoff).sort().at(-1)
const syncedThrough = (previous: string, day?: string) => day && day < previous ? day : previous

export class DailySync {
  private checkedThrough?: string

  constructor(
    private db: Store,
    private repository: QuantRepository,
    private tasks: QuantTasks,
  ) {}

  private current() {
    const record = this.db.read(dailySyncKey) as (Partial<DailySyncAttempt> & { taskId?: number }) | undefined
    const tasks = this.tasks.list('sync')
    const task = tasks.find((row) => row.id === record?.taskId)
    const retries = record?.retries ?? 0
    const delay = retryDelays[retries]
    const retryAt = task && failed(task) && delay !== undefined
      ? Date.parse(task.updateTime.replace(' ', 'T') + '+08:00') + delay
      : null
    return { day: record?.day, taskId: record?.taskId, task, retries, retryAt, busy: tasks.some(active) }
  }

  retry() {
    const { day, task, retryAt, retries, busy } = this.current()
    if (!day || !task || !retryAt || retryAt > Date.now() || busy) return
    this.tasks.retry('sync', task.id, { day, retries: retries + 1 })
  }

  async check(now: number, loadCalendar: () => Promise<Row>) {
    const cutoff = historyCutoff(now)
    if (this.checkedThrough === cutoff) return
    const current = this.current()
    if (current.busy || current.retryAt !== null) return
    if (current.taskId !== undefined && current.day && current.day >= cutoff) {
      this.checkedThrough = cutoff
      return
    }
    const previous = await this.repository.latestDay()
    if (!previous) return
    const cached = this.db.read('calendar')
    const through = calendarThrough(cached)
    const calendar = through && through >= cutoff ? cached : await loadCalendar().catch((error) => {
      const confirmed = readySession(cached, cutoff)
      if (!confirmed || confirmed <= syncedThrough(previous, current.day)) throw error
      return cached
    })
    const day = readySession(calendar, cutoff)
    if (!day) return
    const confirmedThrough = calendarThrough(calendar)
    if (this.schedule(day, previous, date(now)) && confirmedThrough && confirmedThrough >= cutoff)
      this.checkedThrough = cutoff
  }

  private schedule(day: string, previous: string, today: string) {
    const current = this.current()
    if (current.busy || current.retryAt !== null) return false
    if (current.day && current.day >= day && (current.taskId !== undefined || previous >= day)) return true
    const configured = this.db.read('quant-daily-sync')
    const latest = syncedThrough(previous, current.day)
    const start = latest < day ? nextDay(latest) : day
    const unfinished = current.task && failed(current.task) ? (current.task.params as SyncParams).start : start
    const params: SyncParams = {
      start: unfinished < start ? unfinished : start,
      end: day,
      codes: configured?.codes ?? [],
      kinds: configured?.kinds?.length ? configured.kinds : ['daily'],
    }
    if (this.tasks.resumeDailyClose(day, params)) return false
    if (day < today && latest >= day) return true
    this.tasks.create('sync', params, { day, retries: 0 })
    return true
  }

  status(configured: boolean, latest: string | null): DailySyncStatus {
    if (!configured || !latest)
      return { state: configured ? 'uninitialized' : 'unconfigured', nextAt: null, estimated: false }
    const current = this.current()
    if (current.retryAt !== null)
      return { state: 'retry', nextAt: stamp(current.retryAt), estimated: false }

    const calendar = this.db.read('calendar')
    const through = calendarThrough(calendar)
    const trading = tradingDays(calendar)
    const now = Date.now()
    let day = date(now)
    const ready = readySession(calendar, historyCutoff(now))
    const pendingHistory = ready && ready < day && syncedThrough(latest, current.day) < ready &&
      (!current.day || current.day < ready || current.taskId === undefined)
    if (pendingHistory && !active(current.task))
      return { state: 'waiting', nextAt: stamp(now), estimated: true }
    if (current.day && current.day >= day) day = nextDay(current.day)
    while (weekend(day) || (through && day <= through && !trading.has(day)))
      day = nextDay(day)
    const nextAt = day + ' 18:00:00'
    const state = active(current.task) ? 'running' : nextAt <= stamp(now) ? 'waiting' : 'scheduled'
    return { state, nextAt, estimated: !through || day > through }
  }
}
