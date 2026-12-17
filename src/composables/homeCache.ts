import { hasClosingHistory, type ClosingSession } from '../../shared/home.ts'

const dashboardKey = 'metrix:home:dashboard'
const historyKey = 'metrix:home:history'

type Dashboard = ClosingSession & {
  overview: object
  insights: object
}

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
    // The server still shares closing data when browser storage is unavailable.
  }
}

export function readDashboard(): Dashboard | null {
  const snapshot = read(dashboardKey)
  return snapshot?.day &&
    snapshot.overview &&
    snapshot.insights &&
    Number.isFinite(snapshot.resumeAt) &&
    Date.now() < snapshot.resumeAt
    ? snapshot
    : null
}

export const saveDashboard = (snapshot: Dashboard) => save(dashboardKey, snapshot)

export async function loadIndexHistory(
  day: string,
  symbols: string[],
  fetch: () => Promise<Record<string, { date: string }[]>>,
) {
  const saved = day && read(historyKey)
  if (saved?.day === day && saved.data) return saved.data
  const data = await fetch()
  if (hasClosingHistory(day, data, symbols)) save(historyKey, { day, data })
  return data
}

export function clearHomeCache() {
  try {
    localStorage.removeItem(dashboardKey)
    localStorage.removeItem(historyKey)
  } catch {
    // Storage may be disabled.
  }
}
