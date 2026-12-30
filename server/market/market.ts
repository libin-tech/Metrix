import { macdHistory } from '../../shared/technical.js'
import { homeIndexHistoryRefreshMs } from '../../shared/home.js'
import type { FastifyInstance } from 'fastify'
import { date, marketPeriod, stamp, requireValue, type Row, type Route } from '../core.js'
import type { Store } from '../store.js'
import { symbol, ticker, unique, type Fuyao } from './fuyao.js'
import { cached, intraday, valuation, pools, pool, popularity, leaders } from './sources.js'
import { closingSession, closeTime, HomeCache, type HomeLoadResult } from './home.js'
import { calendarThrough, tradingDays } from './calendar.js'
import { Rotation } from './rotation.js'
import { tradeCalendar, turnoverHistory } from './baostock.js'
import type { Portfolio } from '../portfolio.js'

const codes = ['000001.SH', '399001.SZ', '399006.SZ', '000688.SH', '000300.SH']
const names = ['上证指数', '深证成指', '创业板指', '科创50', '沪深300']
const days = (n: number) => Date.parse(date() + 'T00:00:00+08:00') - n * 86400000
const bars = (rows: Row[], limit: number) =>
  rows
    .filter((r) => r.close_price > 0 && r.date_ms <= Date.now())
    .sort((a, b) => a.date_ms - b.date_ms)
    .slice(-limit)
    .map((r) => ({
      timestamp: r.date_ms,
      date: date(r.date_ms),
      open: r.open_price,
      high: r.high_price,
      low: r.low_price,
      close: r.close_price,
      volume: r.volume,
      amount: r.turnover,
    }))
export function metrics(rows: Row[]) {
  requireValue(rows.length, '未返回有效日线', 502)
  const average = (n: number, key = 'close') =>
    rows.length < n || rows.slice(-n).some((r) => r[key] == null)
      ? null
      : rows.slice(-n).reduce((s, r) => s + r[key], 0) / n
  const drawdown = (n: number) => {
    if (rows.length < n) return null
    let peak = 0,
      worst = 0
    for (const { close } of rows.slice(-n)) {
      peak = Math.max(peak, close)
      worst = Math.min(worst, (close / peak - 1) * 100)
    }
    return worst
  }
  return {
    yearReturn: (rows.at(-1)!.close / rows[0].close - 1) * 100,
    ma5: average(5),
    ma10: average(10),
    ma20: average(20),
    ma30: average(30),
    ma60: average(60),
    maxDrawdown1M: drawdown(21),
    maxDrawdown3M: drawdown(63),
    maxDrawdown6M: drawdown(126),
    maxDrawdown1Y: drawdown(252),
    averageAmount20: average(20, 'amount'),
    macd: macdHistory(rows.map(({ close }) => close)).at(-1)!,
  }
}
export class Market {
  readonly rotation: Rotation
  private home: HomeCache
  constructor(
    private db: Store,
    readonly fu: Fuyao,
    private portfolio: Portfolio,
  ) {
    this.rotation = new Rotation(db, fu)
    this.home = new HomeCache(db, () => this.homeCalendar())
  }
  reset() {
    this.fu.reset()
    this.rotation.reset()
    if (this.fu.configured() && !this.fu.basics().length)
      void this.db.logs
        .track('stockSync', () => this.fu.sync())
        .catch((error) => {
          this.db.logs.background('stockSync', error, 'warn')
          console.warn('标的初始化失败，请在设置中重新同步')
        })
  }
  valuation(input: string) {
    const code = ticker.parse(input)
    return cached('valuation:' + code, () => valuation(code), 3600000)
  }
  researchClosingSession() {
    return closingSession(Date.now(), this.db.read('calendar'))
  }
  async stockOverview(input: string) {
    const code = ticker.parse(input)
    const [quotes, history] = await Promise.all([
      this.fu.stocks(),
      this.fu.get(
        'a-share/prices/historical?thscode=' +
          code +
          '&interval=1d&adjust=forward&start=' +
          days(550) +
          '&end=' +
          Math.floor(Date.now() / 300000) * 300000,
        300000,
      ),
    ])
    const q = quotes.item.find((r) => r.thscode === code)
    requireValue(q, '报价缺失', 502)
    const data = bars(history.item, 252)
    const stock = this.fu.basics().find((r) => r.tsCode === code)
    const industry = this.rotation.industry(code)
    return {
      instrument: {
        thscode: code,
        symbol: code.slice(0, 6),
        name: stock?.name ?? industry?.stockName ?? code,
        industry: industry?.name,
        industryCode: industry?.code,
      },
      quote: {
        lastPrice: q.last_price,
        prevClose: q.prev_price,
        open: q.open_price,
        high: q.high_price,
        low: q.low_price,
        volume: q.volume,
        amount: q.turnover,
        changeAmount: q.price_change,
        changePct: q.price_change_ratio_pct,
        amplitude: q.prev_price ? ((q.high_price - q.low_price) * 100) / q.prev_price : null,
      },
      metrics: metrics(data),
      bars: data,
      source: '同花顺 Fuyao',
      adjustment: '前复权',
      dataTime: stamp(quotes.timestamp),
    }
  }
  async overview(input: string, forAnalysis = false) {
    const overview = await this.stockOverview(input)
    const holdings = this.portfolio.list().holdings
    return {
      ...overview,
      holdings: forAnalysis ? holdings.filter((h) => h.stockCode === overview.instrument.thscode) : holdings.slice(0, 8),
    }
  }
  async stockIntraday(input: string) {
    const code = ticker.parse(input)
    const snapshot = await cached('minute:' + date() + ':' + code, () => intraday(code), 30000)
    if (!snapshot.points.length || !this.fu.configured()) return { ...snapshot, prevClose: null }
    const prevClose = await cached(
      'minute-prev-close:' + snapshot.date + ':' + code,
      async () => {
        const quotes = await this.fu.stocks()
        const price = Number(quotes.item.find((row) => row.thscode === code)?.prev_price)
        requireValue(
          Number.isFinite(quotes.timestamp) && date(quotes.timestamp) === snapshot.date && Number.isFinite(price) && price > 0,
          '分时昨收价缺失',
          502,
        )
        return price
      },
      86400000,
    ).catch(() => null)
    return { ...snapshot, prevClose }
  }
  async indices() {
    const result = await this.fu.get('a-share-index/prices/snapshot?thscodes=' + codes.join(','))
    const byCode = unique(result.item)
    return Object.fromEntries(
      codes
        .filter((c) => byCode.has(c))
        .map((code) => {
          const r = byCode.get(code)!
          return [
            symbol(code),
            {
              name: names[codes.indexOf(code)],
              current: r.last_price,
              changePct: r.price_change_ratio_pct,
              change: r.price_change,
              volume: r.volume,
              amount: r.turnover,
              tradeDate: date(result.timestamp),
              asOf: stamp(result.timestamp),
            },
          ]
        }),
    )
  }
  private async homeHistory() {
    if (!this.fu.configured()) return {}
    const session = await this.home.session()
    const result = await this.home.load('history', session, () => this.history())
    return result.data
  }
  async history() {
    if (!this.fu.configured()) return {}
    const period = marketPeriod()
    const cached = this.db.read('indices', homeIndexHistoryRefreshMs)
    if (cached?.period === period) return cached.data as Row
    const data = await this.fu.get(
      'a-share-index/prices/historical-batch?interval=1d&start=' +
        days(560) +
        '&end=' +
        Math.floor(Date.now() / 300000) * 300000 +
        '&thscodes=' +
        codes.join(','),
      homeIndexHistoryRefreshMs,
    )
    const results = Object.fromEntries(data.item.map((r) => [symbol(r.thscode), bars(r.item, 311)]))
    requireValue(
      codes.every((c) => results[symbol(c)]?.length),
      '指数历史缺失',
      502,
    )
    this.db.save('indices', { period, data: results })
    return results
  }
  private saveCalendar(result: Row) {
    const old = this.db.read('calendar')
    const oldThrough = calendarThrough(old)
    const through = calendarThrough(result) ?? result.day
    const merged = {
      ...old,
      ...result,
      rowsDay: result.rows ? result.day : old?.rowsDay ?? (old?.rows ? old.day : undefined),
    }
    const extended = oldThrough && oldThrough > through ? {
      ...merged,
      through: oldThrough,
      futureTrading: [...result.futureTrading, ...[...tradingDays(old)].filter(day => day > through)].sort(),
    } : merged
    this.db.save('calendar', extended)
    return extended
  }
  private async homeCalendar() {
    const result = await cached('trade-calendar:' + date(), tradeCalendar, 3600000)
    return this.saveCalendar(result)
  }
  async calendar(): Promise<Row> {
    const old = this.db.read('calendar')
    if (old && (old.rowsDay ?? old.day) === date() && old.rows?.length && Array.isArray(old.futureTrading) && old.through) return old
    const result = await cached('calendar:' + date(), turnoverHistory, 3600000)
    return this.saveCalendar(result)
  }
  async turnover() {
    const [cal, indices] = await Promise.all([
      this.calendar().catch(() => this.db.read('calendar')),
      this.indices().catch(() => null),
    ])
    const history: Row[] = [...(cal?.rows ?? [])]
    const sh = indices?.sh000001,
      sz = indices?.sz399001
    if (sh && sz && sh.amount > 0 && sz.amount > 0 && sh.tradeDate > (history.at(-1)?.date ?? ''))
      history.push({ date: sh.tradeDate, amount: Math.round(sh.amount + sz.amount) })
    return { history, amount: history.at(-1)?.amount }
  }
  async activity() {
    const data = await this.fu.stocks()
    const valid = data.item.filter(
      (q) => q.volume > 0 && q.last_price > 0 && q.price_change_ratio_pct != null,
    )
    requireValue(valid.length, '暂无成交', 502)
    const up = valid.filter((q) => q.price_change_ratio_pct > 0).length,
      down = valid.filter((q) => q.price_change_ratio_pct < 0).length
    const day = date(data.timestamp)
    const [limitUp, limitDown] = await Promise.all([this.pool('limitUp', day), this.pool('limitDown', day)])
    return {
      up,
      down,
      flat: valid.length - up - down,
      limitUp: limitUp?.length,
      limitDown: limitDown?.length,
      stale: day !== date(),
      tradeDate: day,
      asOf: stamp(data.timestamp),
    }
  }
  private pool(key: keyof typeof pools, day: string) {
    return cached(key + day + marketPeriod(), () => pool(pools[key], day)).catch(() => null)
  }
  async insights(day = date(), closing = false) {
    const period = marketPeriod()
    const rotation = closing ? this.rotation.closingSnapshot(day) : this.rotation.snapshot()
    const [dragonTiger, popularityRank, entries, funds, data] = await Promise.all([
      cached('leaders:' + day + period, () => leaders(day), 600000).catch(() => null),
      cached('rank' + period, popularity).catch(() => null),
      Promise.all(
        (Object.keys(pools) as (keyof typeof pools)[]).map(async (k) => [k, await this.pool(k, day)] as const),
      ),
      this.fu.configured() && day === date()
        ? this.rotation.funds().catch(() => undefined)
        : this.db.read('money'),
      rotation as Row | Promise<Row>,
    ])
    const industry = this.db.read('industry') ?? {}
    const industrySectors = (data.sectors ?? [])
      .map((r: Row) => ({
        name: r.name,
        code: r.code,
        changePct: r.change,
        netAmount: r.net == null ? null : r.net * 1e8,
        leadingStock: r.leader,
        leadingStockChangePct: r.leaderChange,
      }))
      .sort((a: Row, b: Row) => (b.netAmount ?? -Infinity) - (a.netAmount ?? -Infinity))
    const money: Row[] = funds?.day === day ? funds.rows : []
    const fundFlow = money
      .filter((r) => r.r0_net != null && r.amount > 0)
      .sort((a, b) => b.r0_net - a.r0_net)
      .slice(0, 100)
      .map((r) => ({
        name: r.name,
        code: r.symbol.slice(2),
        price: +r.trade,
        netAmount: +r.r0_net,
        changePct: r.changeratio * 100,
        sector: industry[r.symbol.slice(2) + '.' + r.symbol.slice(0, 2).toUpperCase()]?.name,
      }))
    const unavailable = [
      ...(!dragonTiger ? ['dragonTiger'] : []),
      ...(!popularityRank ? ['popularityRank'] : []),
      ...(!data.sectors?.length ? ['industrySectors'] : []),
      ...(funds?.day !== day ? ['fundFlow'] : []),
      ...entries.filter(([, rows]) => rows === null).map(([key]) => key),
    ]
    return {
      dragonTiger: dragonTiger?.slice(0, 100) ?? [],
      popularityRank: popularityRank ?? [],
      limitPools: Object.fromEntries(entries.map(([key, rows]) => [key, rows ?? []])),
      industrySectors,
      fundFlow,
      asOf: data.asOf,
      stale: data.stale || (data.asOf && data.asOf.slice(0, 10) !== day),
      unavailable,
    }
  }
  async dashboard() {
    const [marketActivity, marketIndex, marketTurnover] = await Promise.all([
      this.activity().catch(() => null),
      this.indices().catch(() => null),
      this.turnover().catch(() => null),
    ])
    return { marketActivity, marketIndex, marketTurnover }
  }
  register(app: FastifyInstance, route: Route) {
    this.fu.register(route)
    route('GET', 'market-activity', () => this.activity())
    route('GET', 'market-index', () => this.indices())
    route('GET', 'market-index/history', () => this.homeHistory())
    route('GET', 'market-index/turnover', () => this.turnover())
    route('GET', 'market-insights', () => this.insights())
    route('GET', 'market-insights/sector-rotation', () => this.rotation.snapshot())
    route('GET', 'market-workbench/overview', ({ query }) => this.overview(query.thscode))
    route('GET', 'market-workbench/intraday', ({ query }) => this.stockIntraday(query.thscode))
    route('GET', 'market-workbench/valuation', ({ query }) => this.valuation(query.thscode))
    route('GET', 'market-workbench/anomalies', async () => {
      if (!this.fu.configured()) return { items: [], configurationRequired: true }
      const heldCodes = new Set(this.portfolio.list().holdings.map((holding) => holding.stockCode))
      if (!heldCodes.size) return { items: [] }
      const data = await this.fu.get('a-share/special-data/anomaly-analysis-list')
      const items = data.item.flatMap((item) => {
        const code = ticker.safeParse(item?.thscode ?? item?.stockCode)
        return code.success && heldCodes.has(code.data) ? [{ ...item, thscode: code.data }] : []
      })
      return { items, dataTime: stamp(data.timestamp), source: '同花顺 Fuyao' }
    })
    app.get('/api/ws/market-dashboard', { websocket: true }, (socket, request) => {
      this.db.logs.request(request, 101)
      let timer: NodeJS.Timeout
      let initial = true
      const refresh = async () => {
        const configured = this.fu.configured()
        const close = configured ? await this.home.session() : null
        if (socket.readyState !== 1) return
        const now = Date.now()
        const deadline = configured ? closeTime(date(now)) : Infinity
        const jobs = [
          ['overview', () => this.dashboard()],
          ['insights', () => this.insights(close?.day, !!close)],
        ] as const
        if (initial && configured) {
          for (const [type] of jobs) {
            const data = this.home.preview(type, close)
            if (data) socket.send(JSON.stringify({ type, data, preview: true }))
          }
        }
        initial = false
        const results = await Promise.all(
          jobs.map(async ([type, fetch]) => {
            const result: HomeLoadResult = configured
              ? await this.home.load(type, close, fetch).catch((error) => {
                  this.db.logs.background('dashboard', error)
                  return { data: {}, cacheable: false, fallback: true, retryAt: close ? null : undefined }
                })
              : { data: { configurationRequired: true }, cacheable: false }
            if (socket.readyState === 1) socket.send(JSON.stringify({ type, close, ...result }))
            return result
          }),
        )
        if (socket.readyState !== 1) return
        const next = close
          ? Math.min(close.resumeAt, ...results.map(result => result.retryAt ?? close.resumeAt))
          : Math.min(Date.now() + 60000, deadline)
        timer = setTimeout(refresh, Math.max(0, next - Date.now()))
      }
      void this.db.logs.track('dashboard', refresh)
      socket.once('close', () => clearTimeout(timer))
    })
  }
}
