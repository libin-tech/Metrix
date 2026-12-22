import { hasClosingHistory, mergeHomeSection, type ClosingSession, type DashboardSection } from '../../shared/home.ts'

const dashboardKey = 'metrix:home:dashboard'
const historyKey = 'metrix:home:history'
const pauseKey = 'metrix:home:paused'
const sectionKeys = { overview: 'metrix:home:overview', insights: 'metrix:home:insights' }
type SectionSnapshot = { data: Record<string, any>; close?: ClosingSession }
type History = Record<string, { date: string }[]>

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null')
  } catch {
    return null
  }
}

function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // The server still shares snapshots when browser storage is unavailable.
  }
}

export function readHomeSection(section: DashboardSection): SectionSnapshot | null {
  const saved = read(sectionKeys[section])
  if (saved?.data) return saved
  // Restore snapshots written by previous versions, including the last trading day.
  const legacy = read(dashboardKey)
  return legacy?.[section]
    ? { data: legacy[section], close: { day: legacy.day, resumeAt: legacy.resumeAt } }
    : null
}

export function saveHomeSection(section: DashboardSection, incoming: SectionSnapshot['data'], close?: ClosingSession, preview = false) {
  const previous = readHomeSection(section)
  const data = mergeHomeSection(section, previous?.data ?? {}, incoming, preview)
  if (Object.keys(data).length) save(sectionKeys[section], { data, close: preview ? previous?.close : close })
}

export function readClosingSession(): ClosingSession | null {
  const paused = read(pauseKey)
  if (paused?.day && Number.isFinite(paused.resumeAt) && Date.now() < paused.resumeAt) return paused
  const overview = readHomeSection('overview')?.close
  const insights = readHomeSection('insights')?.close
  return overview?.day && overview.day === insights?.day &&
    overview.resumeAt === insights.resumeAt && Date.now() < overview.resumeAt
    ? { day: overview.day, resumeAt: overview.resumeAt }
    : null
}

export const savePausedSession = (session: ClosingSession) => save(pauseKey, session)

export function readKnownClosingSession() {
  const paused = readClosingSession()
  if (paused) return paused
  const closing = [readHomeSection('overview')?.close, readHomeSection('insights')?.close]
  return closing.find((session) => session?.day && Date.now() < session.resumeAt) ?? null
}

export function readIndexHistory(): History {
  return read(historyKey)?.data ?? {}
}

export async function loadIndexHistory(
  day: string,
  symbols: string[],
  fetch: () => Promise<History>,
) {
  const saved = read(historyKey)
  if (day && saved?.day === day && hasClosingHistory(day, saved.data, symbols)) return saved.data
  const data = await fetch()
  const previous = readIndexHistory()
  const history = Object.fromEntries(symbols.flatMap((symbol) => {
    const old = previous[symbol]
    const fresh = data[symbol]
    const rows = fresh?.length && (!old?.length || fresh.at(-1)!.date >= old.at(-1)!.date) ? fresh : old
    return rows?.length ? [[symbol, rows]] : []
  }))
  if (Object.keys(history).length) {
    const closingDay = hasClosingHistory(day, data, symbols) && hasClosingHistory(day, history, symbols) ? day : ''
    save(historyKey, { day: closingDay, data: history })
  }
  return history
}

export function clearHomeCache() {
  try {
    for (const key of [dashboardKey, historyKey, pauseKey, ...Object.values(sectionKeys)]) localStorage.removeItem(key)
  } catch {
    // Storage may be disabled.
  }
}
