import type { BacktestResult, EquityPoint } from './quant.js'

export function drawdownWindow(equity: EquityPoint[], initial = equity[0]?.value ?? 0) {
  let high = initial,
    peak = -1,
    worst = 0,
    start = -1,
    trough = -1
  for (const [i, point] of equity.entries()) {
    if (point.value >= high) {
      high = point.value
      peak = i
    }
    const depth = high > 0 ? 1 - point.value / high : 0
    if (depth > worst) {
      worst = depth
      start = peak
      trough = i
    }
  }
  if (trough < 0) return
  const recovery = equity.slice(trough + 1).find((p) => p.value >= (equity[start]?.value ?? initial))
  return {
    start,
    trough,
    peakDate: equity[Math.max(start, 0)].date,
    troughDate: equity[trough].date,
    recovered: recovery?.date,
  }
}

export type Segment = { name: string; days: number; strategy: number; benchmark: number | null }
export function segments(result: BacktestResult, initialCash: number) {
  const years = new Map<string, Segment>(),
    markets = new Map<string, Segment>()
  function add(group: Map<string, Segment>, name: string, factor: number, benchmark: number | null) {
    const row = group.get(name) ?? { name, days: 0, strategy: 1, benchmark: 1 }
    row.strategy *= factor
    row.benchmark = benchmark == null || row.benchmark == null ? null : row.benchmark * benchmark
    row.days++
    group.set(name, row)
  }
  const history = result.equity
  for (const [i, p] of history.entries()) {
    const previous = history[i - 1]
    const factor = p.value / (previous?.value ?? initialCash)
    const base = previous ? previous.benchmark : initialCash
    const change = p.benchmark != null && base ? p.benchmark / base : null
    // Use only information available by the previous close to classify each return.
    const prior = history[i - 21]?.benchmark,
      last = previous?.benchmark
    const market =
      prior && last && change != null
        ? last > prior
          ? 'rising'
          : last < prior
            ? 'falling'
            : 'flat'
        : 'unknown'
    add(years, p.date.slice(0, 4), factor, change)
    add(markets, market, factor, change)
  }
  const rows = (group: Map<string, Segment>) =>
    [...group.values()].map((row) => ({
      ...row,
      strategy: (row.strategy - 1) * 100,
      benchmark: row.benchmark == null ? null : (row.benchmark - 1) * 100,
    }))
  return { years: rows(years), markets: rows(markets) }
}

export function diagnosticFacts(result: BacktestResult, initial: number, en: boolean) {
  const a = result.attribution
  const percent = (n: number | null) => (n == null ? '—' : Number(n.toFixed(2)) + '%')
  const periods = segments(result, initial)
  const labels: Record<string, string> = en
    ? { rising: 'rising', falling: 'falling', flat: 'flat', unknown: 'unclassified' }
    : { rising: '上涨', falling: '下跌', flat: '持平', unknown: '未分类' }
  const facts = [
    en
      ? 'Strategy / benchmark by year and prior 20-session benchmark trend'
      : '年度与前 20 日基准趋势分组，策略 / 基准复合收益',
    ...[...periods.years, ...periods.markets].map((p) =>
      [
        labels[p.name] ?? p.name,
        p.days + (en ? ' sessions' : ' 日'),
        percent(p.strategy),
        percent(p.benchmark),
      ].join(' · '),
    ),
  ]
  if (!a) return [...facts, en ? 'Legacy result without attribution.' : '旧版回测无逐日归因。']
  const rank = (rows: typeof a.stocks) =>
    [...new Set([...rows.slice(0, 3), ...rows.slice(-3)])]
      .map((r) => (r.name || (en ? 'Unknown' : '未分类')) + ' ' + r.profit + ' CNY')
      .join(' / ')
  const incomplete = a.quality.filter((q) => !q.universe || q.evaluated < q.universe)
  const costs =
    (en ? 'Fees / slippage, included in P&L ' : '手续费及税费 / 滑点，已计入盈亏 ') +
    a.fees +
    ' CNY / ' +
    a.slippage +
    ' CNY'
  return [
    costs,
    (en
      ? 'Previous exposure timing estimate vs full benchmark '
      : '按前收盘仓位估算的择时收益差（相对满仓基准） ') + percent(a.timing),
    (en ? 'Stock net P&L ' : '个股净盈亏 ') + rank(a.stocks),
    (en ? 'Industry at entry, net P&L ' : '入场行业净盈亏 ') + rank(a.industries),
    (en ? 'Largest losses during drawdown ' : '最大回撤期间主要亏损 ') + rank(a.losses.slice(0, 5)),
    (en ? 'Signals with missing factors or empty universe ' : '因子不完整或空股票池的信号日 ') +
      incomplete.length +
      '/' +
      a.quality.length,
    ...facts,
  ]
}
