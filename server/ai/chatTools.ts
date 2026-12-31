import { columns, dataset, format, money, type Snapshot } from './chatData.js'
import { LRUCache } from 'lru-cache'
import type { ChatDataset, ChatScope, ChatSource, ChatStock, ChatTool, StockTool } from '../../shared/chat.js'
import { spreadSnapshot, wyckoffSnapshot } from './chatQuant.js'
import type { PriceSpread } from '../quant/priceSpread.js'
import { classifyIndustry, financialTypes } from '../../shared/researchModels.js'
import { diagnosisLabels } from '../../shared/diagnosisLabels.js'
import {
  diagnose,
  financialSeries,
  mergeStatements,
  statementFeeds,
} from '../../shared/financialDiagnosis.js'
import { valuationBands, type Citation } from '../../shared/researchBrief.js'
import {
  annualPricePerformance,
  pricePerformance,
  technicalStrength,
  yearsBefore,
} from '../../shared/technical.js'
import { date, stamp, requireValue, type Row } from '../core.js'
import { metrics, type Market } from '../market/market.js'
import type { registerResearch } from '../market/research.js'
import type { Portfolio } from '../portfolio.js'
import { factBook } from './researchFacts.js'

type Feeds = ReturnType<typeof registerResearch>['feeds']
type Task = { tool: ChatTool; stock?: ChatStock; members?: ChatStock[]; load: () => Promise<Snapshot> }
type Bars = { date: string; close: number }[]
function performance(bars: Bars, range: ChatScope['range']) {
  return range?.unit === 'years'
    ? annualPricePerformance(bars, range.count)
    : pricePerformance(bars, range?.count ?? 20)
}
function performanceFact(period: ReturnType<typeof performance>, en: boolean) {
  if (!period) return ''
  return [
    period.start.date + ' – ' + period.end.date,
    (en ? 'Return ' : '涨跌幅 ') + format(period.change, '%'),
    (en ? 'Max drawdown ' : '最大回撤幅度 ') + format(period.drawdown, '%'),
  ].join(' · ')
}

function prices(
  stock: ChatStock,
  asOf: string,
  bars: Bars,
  period: ReturnType<typeof performance>,
  latest: number | null,
  changePct: number | null,
  candles: boolean,
): ChatDataset {
  const start = period?.start.date
  const rows = candles || !start ? bars : bars.filter((row) => row.date >= start)
  const series = columns(rows, candles ? ['close', 'open', 'high', 'low', 'volume'] : ['close'])
  return {
    ...stock,
    asOf,
    ...series,
    from: start,
    metrics: {
      latest,
      changePct,
      priceReturn: period?.change ?? null,
      maxPriceDrawdown: period?.drawdown ?? null,
    },
  }
}
export class ChatTools {
  private snapshots = new LRUCache<string, Snapshot>({ max: 64 })
  clear() {
    this.snapshots.clear()
  }
  constructor(
    private market: Market,
    private portfolio: Portfolio,
    private feeds: Feeds,
    private engine: PriceSpread,
  ) {}
  private async longHistory(code: string, range: NonNullable<ChatScope['range']>, en: boolean) {
    const primary = await this.feeds.strengthHistory(code, '').catch(() => null)
    const eastmoney = { bars: primary?.bars ?? [], dataTime: primary?.dataTime ?? '', provider: 'Eastmoney', partial: false }
    if (performance(eastmoney.bars, range)) return eastmoney

    const end = date()
    const start = range.unit === 'years'
      ? yearsBefore(end, range.count)
      : date(Date.parse(end) - range.count * 2 * 86400000)
    // Include the trading session before a weekend or holiday anniversary.
    const history = await this.engine.adjustedHistory({
      code, start: date(Date.parse(start) - 31 * 86400000), end,
    }).catch(() => null)
    if (!history?.points.length) return eastmoney
    if (eastmoney.bars.length && !performance(history.points, range) &&
      eastmoney.bars[0].date <= history.points[0].date && eastmoney.bars.at(-1)!.date >= history.points.at(-1)!.date)
      return eastmoney
    return {
      bars: history.points, dataTime: '',
      provider: history.coverage.providers.join(' / ') || (en ? 'Quant price history' : '量化历史行情'),
      partial: history.coverage.source === 'partial',
    }
  }
  private async quote(stock: ChatStock, scope: ChatScope, en: boolean): Promise<Snapshot> {
    const { code } = stock
    const { range } = scope
    const long = range && (range.unit === 'years' || range.count >= 252)
    const history = long ? await this.longHistory(code, range, en) : null
    const snapshot = long ? null : await this.feeds.quote(code, '')
    const { bars, dataTime } = history ?? snapshot!
    const last = bars.at(-1)
    if (!last) return {
      asOf: '', facts: [], warning: en ? 'No adjusted daily price history is available.' : '缺少可用的复权日线，无法计算区间收益。',
    }
    const { ma5, ma10, ma20, ma60, macd } = metrics(bars)
    const { rsi, total } = technicalStrength(bars)
    const period = performance(bars, range)
    const windows = (scope.returnYears ?? []).map(years => ({ years, result: annualPricePerformance(bars, years) }))
    const chart = prices(
      stock,
      dataTime || last.date,
      bars,
      period,
      snapshot ? snapshot.quote.lastPrice : last.close,
      snapshot?.quote.changePct ?? null,
      !!snapshot,
    )
    Object.assign(chart.metrics, { ma5, ma10, ma20, ma60, rsi, strengthTotal: total })
    const facts = [
      snapshot
        ? (en ? 'Last ' : '现价 ') +
          money(snapshot.quote.lastPrice) +
          ' · ' +
          format(snapshot.quote.changePct, '%')
        : '',
      [
        history?.provider ?? snapshot?.historySource ?? 'Fuyao',
        last.date,
        (en ? 'Forward-adjusted close ' : '前复权收盘 ') + money(last.close),
        (en ? 'Volume ' : '成交量 ') + format(last.volume),
      ].join(' · '),
      ...(windows.length ? windows.flatMap(({ years, result }) => result
        ? [(en ? `Trailing ${years}-year price return · ` : `近 ${years} 年历史价格表现 · `) + performanceFact(result, en)]
        : []) : [performanceFact(period, en)]),
      'MA5 ' +
        format(ma5) +
        ' · MA10 ' +
        format(ma10) +
        ' · MA20 ' +
        format(ma20) +
        ' · MA60 ' +
        format(ma60),
      'DIF ' +
        format(macd.dif) +
        ' · DEA ' +
        format(macd.dea) +
        ' · RSI14 ' +
        format(rsi) +
        ' · ' +
        (en ? 'Technical strength ' : '技术强度 ') +
        format(total, '/100'),
    ].filter(Boolean)
    return {
      asOf: chart.asOf,
      datasets: [chart],
      facts,
      warning: [
        ...windows.filter(window => !window.result).map(({ years }) =>
          en ? `Insufficient history for the ${years}-year return.` : `日线不足，无法计算近 ${years} 年收益。`),
        !windows.length && !period && (en ? 'Insufficient daily bars for the requested window.' : '日线不足，无法计算指定区间表现。'),
        history?.partial && (en ? 'Partial price history.' : '复权日线覆盖不完整。'),
      ].filter(Boolean).join(' ') || undefined,
    }
  }
  private async valuation(stock: ChatStock, { range }: ChatScope, en: boolean): Promise<Snapshot> {
    const history = (await this.feeds.valuation(stock.code, ''))
      .filter((row) => row.date <= date())
      .sort((a, b) => a.date.localeCompare(b.date))
    requireValue(history.length, '估值历史缺失')
    const asOf = history.at(-1)!.date
    const start = range?.unit === 'years' ? yearsBefore(asOf, range.count) : ''
    const rows =
      range?.unit === 'days' ? history.slice(-range.count) : history.filter((row) => row.date >= start)
    const bands = valuationBands(rows)
    const items = bands.map(({ key, date, value, percentile, count }) => ({
      id: key,
      source: 'valuation',
      date,
      values: { [key]: value, percentile, count },
    }))
    const book = factBook(items, en ? 'en' : 'zh-CN')
    const chart = dataset(
      stock,
      rows,
      bands.map((b) => b.key),
    )
    for (const band of bands) chart.metrics[band.key + 'Percentile'] = band.percentile
    const short =
      range?.unit === 'days'
        ? rows.length < range.count
        : !!start && Date.parse(rows[0].date) - Date.parse(start) > 7 * 86400000
    return {
      asOf: rows[0].date + ' – ' + asOf,
      datasets: [chart],
      facts: bands.map(
        ({ key, count }) =>
          book[key + '.' + key].line + (en ? ' · Positive samples ' : ' · 正值样本 ') + count,
      ),
      warning: short
        ? en
          ? 'Partial history. Percentiles use the dates shown.'
          : '历史数据未覆盖所选区间，分位仅按所示日期计算。'
        : undefined,
    }
  }
  private async financial(
    stock: ChatStock,
    { range, mode, annual }: ChatScope,
    en: boolean,
  ): Promise<Snapshot> {
    const keys = statementFeeds.filter((key) => key !== 'dividendHistory')
    const entries = await Promise.all(
      keys.map(async (key) => [key, await this.feeds[key](stock.code, '').catch(() => null)] as const),
    )
    const periods = mergeStatements(Object.fromEntries(entries)).filter(
      (p) => p.date <= date() && p.disclosed <= date(),
    )
    const latest = periods.find((p) => !annual || p.date.endsWith('12-31'))
    requireValue(latest, '缺少对应报告期')
    const asOf = latest.date
    const years = range?.unit === 'years' ? range.count : 2
    const all = financialSeries(periods, mode)
    const series = all
      .filter((p) => p.date.slice(5) === asOf.slice(5) && p.date > yearsBefore(asOf, years))
      .slice(0, 6)
    const fields = [
      'revenue',
      'profit',
      'adjustedProfit',
      'cashFlow',
      'freeCash',
      'grossMargin',
      'netMargin',
      'roe',
      'cashAssets',
      'shortDebt',
      'coverage',
      'receivables',
      'inventory',
      'debtRatio',
      'currentRatio',
      'quickRatio',
      'netProfit',
      'cashRatio',
      'salesCashRatio',
      'coreRatio',
      'accrualRate',
    ]
    const items: Citation[] = series.map(({ date, values }) => ({ id: date, date, source: mode, values }))
    const book = factBook(items, en ? 'en' : 'zh-CN')
    const facts = items.flatMap(({ id }) => fields.flatMap((key) => book[id + '.' + key]?.line ?? []))
    const industry = this.market.rotation.industry(stock.code)?.name
    const sector = industry
      ? financialTypes.includes(classifyIndustry([industry]).type)
        ? 'financial'
        : 'general'
      : 'unknown'
    const checks = diagnose(all, asOf, mode, sector)
    const labels = diagnosisLabels[en ? 'en' : 'zh']
    for (const flag of checks.flags) facts.push((en ? 'Diagnostic rule · ' : '诊断规则 · ') + labels[flag.id])
    const conflicts = periods
      .filter((p) => series.some((s) => s.date === p.date))
      .flatMap((p) =>
        Object.entries(p.conflicts).map(([field, other]) =>
          [
            p.date,
            field,
            (en ? 'Primary filing (cumulative) ' : '主报表原值（累计口径）') + money(p.values[field]),
            (en ? 'Supplementary feed ' : '补充来源 ') + money(other),
          ].join(' · '),
        ),
      )
    const chart = dataset(
      stock,
      series.toReversed().map((row) => ({ date: row.date, ...row.values })),
      fields,
    )
    chart.mode = mode
    const feedNames = {
      financials: '主报表',
      profitabilityHistory: '盈利指标',
      cashFlows: '现金流量表',
      assetStructure: '资产结构',
    }
    const missing = entries.filter(([, v]) => !v?.length).map(([key]) => (en ? key : feedNames[key]))
    const warnings = [
      missing.length > 0 && (en ? 'Missing feeds · ' : '缺少报表来源 · ') + missing.join(' / '),
      conflicts.length > 0 &&
        (en ? 'Sources differ. Primary statements take precedence. ' : '来源存在差异，优先采用主报表。') +
          conflicts.slice(0, 4).join(' / '),
      sector !== 'general' &&
        (en
          ? 'Limited diagnostic rules for financial or unclassified companies.'
          : '金融或未分类企业仅应用通用诊断规则。'),
      !checks.checked && (en ? 'No diagnostic rule had sufficient inputs.' : '缺少诊断规则所需指标。'),
      range &&
        (range.unit !== 'years' || series.length < years) &&
        (en ? 'Only the listed comparable periods are available.' : '仅列出可用的同期报告，未覆盖完整区间。'),
    ]
    return { asOf, facts, datasets: [chart], warning: warnings.filter(Boolean).join(' ') || undefined }
  }
  private wyckoff(stock: ChatStock, scope: ChatScope, en: boolean) {
    return wyckoffSnapshot(this.engine, stock, scope, en)
  }
  private async chips(stock: ChatStock, { range }: ChatScope, en: boolean): Promise<Snapshot> {
    const [controls, counts] = await Promise.all([
      this.feeds.mainControl(stock.code, '').catch(() => []),
      this.feeds.holderCounts(stock.code, '').catch(() => []),
    ])
    const days = range?.unit === 'days' ? range.count : 30
    const selected = controls.filter((r) => r.date <= date()).slice(-days)
    const owners = counts
      .filter((r) => r.date <= date() && r.count != null)
      .sort((a, b) => b.date.localeCompare(a.date))
    const owner = owners[0]
    const latest = selected.at(-1)
    const facts: string[] = []
    const datasets: ChatDataset[] = []
    if (latest) {
      datasets.push(
        dataset(
          stock,
          selected.map((row) => ({ date: row.date, ...row.values })),
          ['institutionParticipation', 'mainCost', 'mainCost20', 'mainCost60'],
        ),
      )
      const first = selected[0]
      if (first && first.date !== latest.date)
        facts.push(
          first.date +
            (en ? ' · Institutional participation ' : ' · 机构参与度 ') +
            format(first.values.institutionParticipation, '%') +
            (en ? ' · Available sessions ' : ' · 可用交易日 ') +
            selected.length,
        )
      facts.push(
        [
          latest.date,
          (en ? 'Institutional participation ' : '机构参与度 ') +
            format(latest.values.institutionParticipation, '%'),
          (en ? 'Estimated main cost (1/20/60 sessions) ' : '主力成本估计（1/20/60 日）') +
            [latest.values.mainCost, latest.values.mainCost20, latest.values.mainCost60]
              .map(money)
              .join(' / '),
        ].join(' · '),
      )
    }
    if (owner) {
      if (owner.previousDate && owner.previousCount != null)
        facts.push(
          owner.previousDate + (en ? ' · Shareholder accounts ' : ' · 股东户数 ') + owner.previousCount,
        )
      facts.push(
        [
          owner.date,
          (en ? 'Shareholder accounts ' : '股东户数 ') + owner.count,
          (en ? 'Change from prior disclosure ' : '较上期变动 ') + format(owner.changePct, '%'),
        ].join(' · '),
      )
    }
    const warning = [
      !owner && (en ? 'Missing shareholder count.' : '缺少股东户数。'),
      !latest && (en ? 'No institutional participation or cost estimates.' : '缺少机构参与度与成本估计。'),
      range &&
        (range.unit === 'years' || selected.length < days) &&
        (en ? 'Partial history only.' : '筹码数据未覆盖指定区间。'),
    ]
      .filter(Boolean)
      .join(' ')
    return { asOf: latest?.date ?? owner?.date ?? '', facts, datasets, warning: warning || undefined }
  }
  private async capital(stock: ChatStock, { range }: ChatScope, en: boolean): Promise<Snapshot> {
    const rows = await this.feeds.capitalTrends(stock.code, '')
    const days = range?.unit === 'days' ? range.count : 5
    const selected = rows
      .slice(-Math.min(days, 30))
      .filter(({ values: v }) => v.mainCapital != null || v.mainCapital5 != null)
    requireValue(selected.length, '资金数据缺失')
    return {
      asOf: selected.at(-1)!.date,
      datasets: [
        dataset(
          stock,
          selected.map((row) => ({ date: row.date, ...row.values })),
          ['mainCapital', 'mainCapital5'],
        ),
      ],
      facts: selected.map(
        ({ date, values }) =>
          date +
          (en ? ' · Main net inflow ' : ' · 主力净流入 ') +
          money(values.mainCapital) +
          (en ? ' · 5D ' : ' · 5 日累计 ') +
          money(values.mainCapital5),
      ),
      warning:
        range?.unit === 'years' || days > selected.length
          ? en
            ? 'Only the listed trading days are available.'
            : '仅覆盖所列交易日。'
          : undefined,
    }
  }
  private async dashboard(scope: ChatScope, en: boolean): Promise<Snapshot> {
    const [{ marketActivity: a, marketIndex, marketTurnover: t }, history] = await Promise.all([
      this.market.dashboard(),
      this.market.history().catch(() => ({}) as Row),
    ])
    const indices = Object.entries(marketIndex ?? {})
    const datasets: ChatDataset[] = []
    const facts = indices.map(([key, row]) => {
      const bars = history[key] ?? []
      const period = performance(bars, scope.range)
      datasets.push(
        prices({ name: row.name, code: key }, row.asOf, bars, period, row.current, row.changePct, false),
      )
      return [
        row.name,
        row.asOf,
        format(row.current),
        format(row.changePct, '%'),
        performanceFact(period, en),
      ]
        .filter(Boolean)
        .join(' · ')
    })
    if (a) facts.push(a.asOf + (en ? ' · Advancing / declining ' : ' · 上涨 / 下跌 ') + a.up + ' / ' + a.down)
    if (t?.amount) facts.push(t.history.at(-1)?.date + (en ? ' · Turnover ' : ' · 成交额 ') + money(t.amount))
    return { asOf: indices[0]?.[1].asOf ?? a?.asOf ?? '', facts, datasets }
  }
  private async rotation(scope: ChatScope, en: boolean): Promise<Snapshot> {
    const data: Row = this.market.rotation.snapshot()
    const sectorsByFlow: Row[] = data.sectors ?? []
    const rows = sectorsByFlow.filter(row => Number.isFinite(row.net)).sort((a, b) => b.net - a.net)
    const sectors = scope.stocks.map((stock) => ({
      stock,
      industry: this.market.rotation.industry(stock.code),
    }))
    const targets = sectors.flatMap(({ stock, industry }) => {
      const row = rows.find((r) => r.code === industry?.code)
      return row ? [{ ...row, name: stock.name + ' · ' + row.name }] : []
    })
    const focus: Row[] = sectors.length ? targets : [...new Set([...rows.slice(0, 8), ...rows.slice(-8)])]
    const facts = focus.map((r) =>
      [
        r.name,
        (en ? 'Session ' : '当日 ') + format(r.change, '%'),
        (en ? '5D ' : '近 5 日 ') + format(r.five, '%'),
        (en ? 'Net inflow ' : '净流入 ') + money(r.net * 1e8),
      ].join(' · '),
    )
    const missing = sectors
      .filter((s) => !rows.some((r) => r.code === s.industry?.code))
      .map((s) => s.stock.name)
    return {
      asOf: data.asOf ?? '',
      facts,
      warning:
        [
          data.stale && (en ? 'Cached snapshot.' : '缓存快照，可能已过期。'),
          missing.length && (en ? 'Missing sector data for ' : '缺少对应行业数据 ') + missing.join(' / '),
          !rows.length && (en ? 'No sector snapshot.' : '行业轮动快照暂不可用。'),
        ]
          .filter(Boolean)
          .join(' ') || undefined,
    }
  }
  private async holdings(scope: ChatScope, en: boolean, holdingIds?: number[]): Promise<Snapshot> {
    const { summary, holdings } = this.portfolio.list()
    const ids = holdingIds && new Set(holdingIds)
    const selected = holdings.filter(
      (h) =>
        (!ids || ids.has(h.id)) && (!scope.stocks.length || scope.stocks.some((s) => s.code === h.stockCode)),
    )
    const facts = selected
      .slice(0, 60)
      .map((h) =>
        [
          h.stockName,
          h.stockCode,
          money(h.currentPrice),
          ...(ids && h.currentPrice != null ? [(en ? 'Value ' : '市值 ') + money(h.marketValue)] : []),
          (en ? 'P/L ' : '盈亏 ') + format(h.profitLossPercent, '%'),
        ].join(' · '),
      )
    const values = new Map<string, number>()
    for (const h of selected.filter((h) => (h.marketValue ?? 0) > 0))
      values.set(h.stockCode, (values.get(h.stockCode) ?? 0) + h.marketValue!)
    const weights = [...values.entries()].sort((a, b) => b[1] - a[1])
    const total = weights.reduce((n, [, amount]) => n + amount, 0)
    if (total && weights.length > 1 && !scope.stocks.length) {
      const top = weights.slice(0, 3).reduce((n, [, amount]) => n + amount, 0)
      facts.unshift(
        [
          (en ? 'Priced positions only · Largest ' : '按已报价持仓市值计算 · 第一大持仓 ') +
            weights[0][0] +
            ' ' +
            format((weights[0][1] / total) * 100, '%'),
          (en ? 'Top three combined ' : '前三大合计 ') + format((top / total) * 100, '%'),
        ].join(' · '),
      )
    }
    if (!ids && !scope.stocks.length && facts.length)
      facts.unshift(
        (en ? 'Priced market value ' : '已报价市值 ') +
          money(summary.totalMarketValue) +
          ' · ' +
          (en ? 'P/L ' : '盈亏 ') +
          money(summary.totalProfitLossAmount) +
          ' · ' +
          format(summary.totalProfitLossPercent, '%'),
      )
    return {
      asOf: summary.refreshTime ?? '',
      facts,
      warning:
        [
          selected.length > 60 && (en ? 'First 60 positions only.' : '仅列出前 60 条持仓。'),
          selected.some((h) => h.marketValue == null) &&
            (en ? 'Missing prices excluded from weights.' : '未报价持仓未计入权重。'),
        ]
          .filter(Boolean)
          .join(' ') || undefined,
    }
  }
  private tasks(scope: ChatScope, en: boolean, holdingIds?: number[]): Task[] {
    const stockTask = (tool: StockTool) =>
      scope.stocks.map((stock) => ({ tool, stock, load: () => this[tool](stock, scope, en) }))
    const registry: Record<ChatTool, () => Task[]> = {
      quote: () => stockTask('quote'),
      valuation: () => stockTask('valuation'),
      financial: () => stockTask('financial'),
      capital: () => stockTask('capital'),
      chips: () => stockTask('chips'),
      wyckoff: () => stockTask('wyckoff'),
      spread: () =>
        scope.stocks.flatMap((first, i) =>
          scope.stocks.slice(i + 1).map((second) => {
            const members = [first, second]
            return {
              tool: 'spread' as const,
              members,
              load: () => spreadSnapshot(this.engine, members, scope, en),
            }
          }),
        ),
      market: () => [{ tool: 'market', load: () => this.dashboard(scope, en) }],
      rotation: () => [
        {
          tool: 'rotation',
          members: scope.stocks.length ? scope.stocks : undefined,
          load: () => this.rotation(scope, en),
        },
      ],
      portfolio: () => [{ tool: 'portfolio', load: () => this.holdings(scope, en, holdingIds) }],
    }
    return scope.tools.flatMap((tool) => registry[tool]())
  }
  async collect(
    scope: ChatScope,
    en: boolean,
    signal: AbortSignal,
    progress: (source: ChatSource, elapsed?: number) => void,
    holdingIds?: number[],
    reuse = false,
  ) {
    const queue = this.tasks(scope, en, holdingIds).entries()
    const results: ChatSource[] = []
    const worker = async () => {
      for (const [index, { tool, stock, members, load }] of queue) {
        signal.throwIfAborted()
        const start = Date.now()
        progress({ id: index + 1, tool, stock, asOf: '', facts: [] })
        const key =
          stock && JSON.stringify([tool, stock.code, stock.name, scope.range, scope.returnYears, scope.mode, scope.annual, en])
        const cached = reuse && key ? this.snapshots.get(key) : undefined
        const data =
          cached ??
          (await load()
            .then((value) => ({ ...value, collectedAt: stamp() }))
            .catch(() => null))
        signal.throwIfAborted()
        if (key && !cached && data?.facts.length && !data.warning)
          this.snapshots.set(key, data, { ttl: tool === 'quote' ? 15000 : 60000 })
        const snapshot =
          data?.facts.length || data?.warning
            ? data
            : { asOf: '', facts: [], warning: en ? 'No usable data.' : '未取得可用数据。' }
        const source: ChatSource = { id: index + 1, tool, stock, members, ...snapshot }
        source.datasets = source.datasets?.map((chart) => ({ ...chart, preferredMetric: scope.metric }))
        results[index] = source
        progress(source, Date.now() - start)
      }
    }
    const abort = Promise.withResolvers<never>()
    const stop = () => abort.reject(signal.reason)
    signal.addEventListener('abort', stop, { once: true })
    try {
      await Promise.race([Promise.all(Array.from({ length: 3 }, worker)), abort.promise])
      return results
    } finally {
      signal.removeEventListener('abort', stop)
    }
  }
}
