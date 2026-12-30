import type {Sector, IndexQuote, RotationSnapshot} from '../../shared/rotation.ts'

export const formatNumber = (value: number) => value.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})
export const signed = (value: number) => (value > 0 ? '+' : '') + formatNumber(value)
export const percent = (value: number) => signed(value) + '%'
export const direction = (value: number) => ['negative', 'flat', 'positive'][Math.sign(value) + 1]

export function chartPoints(values: number[], width: number, height: number) {
  const low = Math.min(...values)
  const span = Math.max(...values) - low
  return values.map((value, index) => ({
    x: index * width / Math.max(1, values.length - 1),
    y: span ? height * (1 - (value - low) / span) : height / 2
  }))
}

export const polyline = (points: {x: number, y: number}[]) => points.map(({x, y}) => x.toFixed(2) + ',' + y.toFixed(2)).join(' ')

export function stylePairs(data: {indices: IndexQuote[], styles: IndexQuote[]}, period: 'five' | 'change') {
  const quotes = new Map([...data.indices, ...data.styles].map(item => [item.code, item]))
  return [['399373', '399376'], ['399371', '399370'], ['000300', '000852']].map(([a, b]) => {
    const left = quotes.get(a)
    const right = quotes.get(b)
    const aValue = left?.[period], bValue = right?.[period]
    if (!left || !right || aValue == null || bValue == null) return null
    const spread = Number((bValue - aValue).toFixed(2))
    return {left, right, spread}
  }).filter(pair => pair !== null)
}

export function sectorSignals(sectors: Sector[]) {
  const ranking = sectors.filter((s): s is Sector & {net: number} => Number.isFinite(s.net)).sort((a, b) => b.net - a.net)
  const inflows = ranking.filter(item => item.net > 0)
  const outflows = ranking.filter(item => item.net < 0)
  const first = ranking[0]
  const last = ranking[ranking.length - 1]
  const rest = ranking.slice(1, -1)
  const divergent = rest.filter(item => item.net * item.change < 0)
  const candidate = divergent[0] ?? [...rest].sort((a, b) => b.five - a.five)[0]
  const signals = [
    ...(first ? [{item: first, key: first.net > 0 ? 'leader' : 'weak'}] : []),
    ...(candidate ? [{item: candidate, key: divergent.length ? 'divergence' : 'momentum'}] : []),
    ...(last && last !== first ? [{item: last, key: last.net < 0 ? 'risk' : 'laggard'}] : [])
  ]
  return {ranking, inflows, outflows, signals}
}

export function isTradingTime(date: Date) {
  const shanghai = new Date(date.getTime() + 8 * 3600000)
  const minute = shanghai.getUTCHours() * 60 + shanghai.getUTCMinutes()
  return ![0, 6].includes(shanghai.getUTCDay()) &&
    ((minute >= 570 && minute <= 691) || (minute >= 780 && minute <= 905))
}

export function completeSnapshot(data: Partial<RotationSnapshot> | null): data is RotationSnapshot {
  if (!Array.isArray(data?.sectors) || !Array.isArray(data.codes) || data.codes.length < 3 ||
      !data.version || !data.asOf || data.sectors.length !== data.codes.length ||
      ![data.indices, data.styles, data.north].every(Array.isArray)) return false
  const expected = new Set(data.codes)
  return data.sectors.every(row => !!row?.code && expected.delete(row.code) &&
    [row.change, row.five].every(Number.isFinite) && (row.net === null || Number.isFinite(row.net))) && expected.size === 0
}

export function mergeSnapshot(previous: RotationSnapshot | null, next: Partial<RotationSnapshot> & {state?: string}) {
  const fresh = completeSnapshot(next) && (!previous || next.asOf >= previous.asOf)
  const quotes = fresh ? next : previous
  const history = previous?.north || []
  const newer = next?.north?.length && (!history.length || next.north[next.north.length - 1].date >= history[history.length - 1].date)
  return {data: quotes ? {...quotes, north: newer && next.north ? next.north : history} : null, failed: !fresh}
}
