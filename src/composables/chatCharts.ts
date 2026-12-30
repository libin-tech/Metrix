import type { ChatDataset, ChatSource } from '../../shared/chat.ts'
import { priceChangePct, withDailyChanges } from './dailyCandles.ts'

export function chartGroups(sources: ChatSource[]) {
  const tools = [...new Set(sources.filter((s) => s.datasets?.length).map((s) => s.tool))]
  return tools.map((tool) => {
    const group = sources.filter((s) => s.tool === tool)
    return {
      tool,
      charts: group.flatMap((source) => source.datasets ?? []),
      missing: group.flatMap((source) =>
        !source.datasets?.length
          ? [source.stock?.name ?? source.members?.map((s) => s.name).join(' / ') ?? ''].filter(Boolean)
          : [],
      ),
    }
  })
}

export function candleBars(chart: ChatDataset) {
  const { open, high, low, close, volume } = chart.series
  if (!open || !high || !low || !close) return []
  const bars = chart.dates.map((date, i) => ({
    date,
    open: open[i],
    high: high[i],
    low: low[i],
    close: close[i]!,
    volume: volume?.[i],
  }))
  if (!bars.every((bar) => [bar.open, bar.high, bar.low, bar.close].every(Number.isFinite))) return []
  return withDailyChanges(bars)
}

export function chartKeys(charts: ChatDataset[]) {
  const keys = [...new Set(charts.flatMap((chart) => Object.keys(chart.series)))]
  return keys.filter(
    (key) =>
      !['open', 'high', 'low', 'volume'].includes(key) &&
      charts.some((chart) => chart.series[key]?.some(Number.isFinite)),
  )
}

// Keep missing sessions as gaps. Relative returns require the same starting date for all securities.
export function alignCharts(charts: ChatDataset[], key: string) {
  const relative = key === 'priceReturn'
  const field = relative ? 'close' : key
  const data = charts.map((chart) => {
    const points = new Map<string, number | null>()
    const series = chart.series[field] ?? []
    chart.dates.forEach((date, i) => {
      if (!chart.from || date >= chart.from) points.set(date, series[i] ?? null)
    })
    return points
  })
  const dates = [...new Set(data.flatMap((points) => [...points.keys()]))].sort()
  const first = relative ? dates.findIndex((date) => data.every((points) => (points.get(date) ?? 0) > 0)) : 0
  const visible = first < 0 ? [] : dates.slice(first)
  return {
    dates: visible,
    series: data.map((points, i) => {
      const base = points.get(visible[0])
      return {
        name: charts[i].name,
        data: visible.map((date) =>
          relative ? priceChangePct(points.get(date), base) : (points.get(date) ?? null),
        ),
      }
    }),
  }
}
