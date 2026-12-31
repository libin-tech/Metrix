import { date, remote, requireValue, stamp, Problem, retryAfterHeader, type Row } from '../core.js'
import type { Store } from '../store.js'
import type { Market } from '../market/market.js'
import {
  baoHistory,
  baoMarketDay,
  withBaoStock,
  baoStockBasics,
  baoStockIndustryAt,
  baoStockAvailable,
  baoStockPausedUntil,
  pauseBaoStock,
} from '../market/baostock.js'
import { financialReports } from '../market/financials.js'
import {
  disclosureDates,
  freeShareholdersAt,
  report,
  marketReport,
  json,
  intraday,
  news,
  tencentVolumeMultiplier,
} from '../market/sources.js'
import type {
  DailyBar,
  FactorValues,
  HolderRecord,
  HolderType,
  MinuteBar,
  StockMeta,
} from '../../shared/quant.js'
import { offsetFinancialPeriod } from '../../shared/financialPeriods.js'
import type { CapitalHistory, CorporateAction, DailyValuation, TailMinuteCandidate, QuantRepository } from './repository.js'
import { completeClosingMinutes, numeric } from './factors.js'
import { sinaFinancialHistory } from './financialHistory.js'
import { isRiskName, sinaNameHistory } from './statusHistory.js'
import { cnindexMarketIndustry } from './industryHistory.js'
import { mkdtemp, rm } from 'node:fs/promises'
import { createWriteStream } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { jitter, SourceCooldown } from '../sourceRetry.js'

const parseNumber = (value: unknown) =>
  value == null || value === '' || typeof value === 'boolean' ? null : numeric(Number(value))
const marketCode = (code: string) => code.slice(-2).toLowerCase() + '.' + code.slice(0, 6)
export const isAShare = (code: string) => /^(?:6\d{5}\.SH|[03]\d{5}\.SZ|\d{6}\.BJ)$/.test(code)
const milliseconds = (day: string, end = false) =>
  Date.parse(day + (end ? 'T23:59:59+08:00' : 'T00:00:00+08:00'))
const validDate = (value: unknown) =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && value <= date()
const validMinute = (day: string, time: string, start: string, end: string) =>
  validDate(day) &&
  day >= start &&
  day <= end &&
  /^\d{2}:\d{2}$/.test(time) &&
  Date.parse(day + 'T' + time + ':00+08:00') <= Date.now()
function minuteDays(rows: MinuteBar[]) {
  const days = new Map<string, MinuteBar[]>()
  for (const bar of rows) {
    const group = days.get(bar.date) ?? []
    group.push(bar)
    days.set(bar.date, group)
  }
  return days
}
const completeDay = (rows: MinuteBar[]) =>
  (rows[0]?.time ?? '99:99') <= '09:35' &&
  (rows.at(-1)?.time ?? '') >= '15:00' &&
  rows.some((row) => row.volume > 0)
const completeMinuteDays = (rows: MinuteBar[]) => [...minuteDays(rows).values()].filter(completeDay).length
function mergeMinuteDays(primary: MinuteBar[], secondary: MinuteBar[]) {
  const days = minuteDays(primary)
  for (const [day, rows] of minuteDays(secondary)) {
    const existing = days.get(day)
    if (!existing || (!completeDay(existing) && (completeDay(rows) || rows.length > existing.length)))
      days.set(day, rows)
  }
  return [...days.values()]
    .flat()
    .sort((a, b) => a.date.localeCompare(b.date) || a.time.localeCompare(b.time))
}
const ratio = (a: number | null, b: number | null) =>
  a != null && b != null && b !== 0 ? (a / b) * 100 : null
const datePart = (value: unknown) => String(value ?? '').slice(0, 10)
const valuation = (code: string, row: string[]): DailyValuation[] => {
  const [day, closeText, prior, volumeText, turnover, tradeStatus, pe, pb, ps, pcf, st] = row
  const close = Number(closeText),
    volume = Number(volumeText),
    turn = parseNumber(turnover)
  if (!validDate(day) || !(close > 0)) return []
  return [
    {
      code,
      date: day,
      close,
      prevClose: parseNumber(prior),
      turnoverRate: turn,
      pe: parseNumber(pe),
      pb: parseNumber(pb),
      ps: parseNumber(ps),
      pcf: parseNumber(pcf),
      floatCap: turn && turn > 0 ? ((volume / (turn / 100)) * close) / 1e8 : null,
      marketCap: null,
      isSt: st === '1' ? true : st === '0' ? false : null,
      tradable: tradeStatus === '1' && volume > 0,
    },
  ]
}
const quarterlyPeriods = (start: string, end: string) => {
  const result: string[] = []
  for (let year = Number(start.slice(0, 4)) - 1; year <= Number(end.slice(0, 4)); year++)
    for (const suffix of ['03-31', '06-30', '09-30', '12-31']) {
      const period = year + '-' + suffix
      if (period >= start && period <= end) result.push(period)
    }
  return result.reverse()
}
const categories: [RegExp, HolderType][] = [
  [/社保|社会保障基金|汇金|证券金融|养老保险基金|中华人民共和国财政部/, 'national'],
  [
    /香港中央结算|香港中央結算|HKSCC|HONG KONG SECURITIES CLEARING|UBS|MORGAN STANLEY|QFII|外资|高盛|摩根士丹利|阿布达比/i,
    'foreign',
  ],
  [/保险|人寿|财险|新华保险/, 'insurance'],
  [/私募|高毅资产|景林资产|合伙企业/, 'private'],
  [/证券投资基金|公募|ETF|基金管理|基金公司/, 'fund'],
  [/自然人|个人/, 'individual'],
  [/公司|银行|集团|证券|信托|投资|机构|LIMITED|INC\.?/i, 'institution'],
]
export function longTermHolderCategory(name: string, raw = '') {
  const value = name + ' ' + raw
  const patterns: [string, RegExp][] = [
    ['pension', /养老保险|养老金/],
    ['socialSecurity', /社保|社会保障基金/],
    ['insurance', /保险|人寿|财险/],
    ['qfii', /QFII|合格境外机构投资者|UBS|MORGAN STANLEY|高盛|摩根士丹利|阿布达比/i],
    ['broker', /证券股份有限公司|证券有限责任公司|证券资产管理|证券公司|券商/],
  ]
  return patterns.find(([, pattern]) => pattern.test(value))?.[0]
}
export function holderType(name: string, raw = ''): HolderType {
  return (
    categories.find(([pattern]) => pattern.test(name + ' ' + raw))?.[1] ??
    (/^[\u4e00-\u9fa5]{2,4}$/.test(name) ? 'individual' : 'other')
  )
}

export class TailMinuteSourcePaused extends Error {
  constructor(readonly retryAt: number) {
    super('历史分钟数据源暂时不可用，已等待恢复后继续补齐')
  }
}

export class QuantSources {
  private lastMinuteRequest = 0
  private lastTencentRequest = 0
  private lastSinaRequest = 0
  private eastmoneyCooldown: SourceCooldown
  private reportCooldown: SourceCooldown
  private dumpCooldown: SourceCooldown
  private tencentCooldowns: Record<'daily' | 'minutes', SourceCooldown>
  private sinaCooldown: SourceCooldown
  constructor(
    private market: Market,
    private db: Store,
    private repository: QuantRepository,
  ) {
    pauseBaoStock(Number(this.db.read('quant-baostock-paused')?.until ?? 0))
    this.eastmoneyCooldown = new SourceCooldown(db, 'quant-eastmoney-kline-paused', '东方财富')
    this.reportCooldown = new SourceCooldown(db, 'quant-eastmoney-report-paused', '东方财富报表')
    this.dumpCooldown = new SourceCooldown(db, 'quant-fuyao-dump-paused', 'Fuyao 数据包')
    this.tencentCooldowns = {
      daily: new SourceCooldown(db, 'quant-tencent-daily-paused', '腾讯'),
      minutes: new SourceCooldown(db, 'quant-tencent-minutes-paused', '腾讯'),
    }
    this.sinaCooldown = new SourceCooldown(db, 'quant-sina-kline-paused', '新浪')
  }
  get baoAvailable() {
    const until = baoStockPausedUntil()
    if (!baoStockAvailable() && this.db.read('quant-baostock-paused')?.until !== until)
      this.db.save('quant-baostock-paused', { until })
    return baoStockAvailable()
  }
  get configured() {
    return this.market.fu.configured()
  }
  private report(name: string, params: Row, signal?: AbortSignal) {
    return report(name, params, signal, this.reportCooldown)
  }
  private marketReport(name: string, params: Row, signal: AbortSignal) {
    return marketReport(name, params, signal, this.reportCooldown)
  }
  retryAt(messages: readonly string[]) {
    const text = messages.join('\n')
    if (/BaoStock/i.test(text)) this.baoAvailable
    const pauses = [
      /BaoStock/i.test(text) ? baoStockPausedUntil() : 0,
      /Fuyao/i.test(text) ? Math.max(Number(this.db.read('quant-fuyao-paused')?.until ?? 0), this.dumpCooldown.until) : 0,
      /东方财富/.test(text) ? Math.max(this.eastmoneyCooldown.until, this.reportCooldown.until) : 0,
      /腾讯/.test(text) ? Math.max(this.tencentCooldowns.daily.until, this.tencentCooldowns.minutes.until) : 0,
      /新浪/.test(text) ? this.sinaCooldown.until : 0,
    ]
    return Math.max(0, ...pauses.filter((until) => until > Date.now()))
  }
  async instruments() {
    if (!this.market.fu.basics().length && this.configured) await this.market.fu.sync().catch(() => undefined)
    const industry = this.db.read('industry') ?? {}
    const old = new Map((await this.repository.meta()).map((row) => [row.code, row]))
    if (this.baoAvailable && this.db.read('quant-basic-sync')?.day !== date()) {
      try {
        for (const [symbol, name, listed, delisted, type] of await baoStockBasics()) {
          if (type !== '1' || !/^(sh|sz|bj)\.\d{6}$/.test(symbol)) continue
          const code = symbol.slice(3) + '.' + symbol.slice(0, 2).toUpperCase()
          old.set(code, {
            ...old.get(code),
            code,
            name,
            market: code.slice(-2),
            listed: validDate(listed) ? listed : undefined,
            delisted: validDate(delisted) ? delisted : undefined,
          })
        }
        this.db.save('quant-basic-sync', { day: date() })
      } catch (error) {
        this.db.logs.background('quant-sync', error, 'warn')
      }
    }
    for (const row of this.market.fu.basics())
      old.set(row.tsCode, {
        ...old.get(row.tsCode),
        code: row.tsCode,
        name: row.name,
        market: row.market,
        industry: industry[row.tsCode]?.name ?? old.get(row.tsCode)?.industry,
      })
    if (this.configured && ![...old.keys()].some((code) => code.endsWith('.BJ'))) {
      const beijing = await this.market.fu
        .pages('meta/tickers/list?asset_type=a-share&exchange=BJ&')
        .catch(() => null)
      for (const row of beijing?.item ?? []) {
        if (typeof row.thscode !== 'string' || !/^\d{6}\.BJ$/.test(row.thscode)) continue
        old.set(row.thscode, {
          code: row.thscode,
          name: row.name ?? row.thscode,
          market: 'BJ',
        })
      }
    }
    const rows = [...old.values()].filter((stock) => isAShare(stock.code))
    if (rows.length) await this.repository.saveMeta(rows, date())
    return rows
  }
  async companyNatures(stocks: StockMeta[], signal: AbortSignal) {
    const records = await this.marketReport('RPT_F10_ORG_BASICINFO', {
      columns: 'SECUCODE,ORG_FORM,LISTING_DATE',
      sortColumns: 'SECUCODE', sortTypes: '1', pageSize: 500,
      filter: '(SECURITY_TYPE="A股")', source: 'HSF10', client: 'PC',
    }, signal)
    const byCode = new Map(records.flatMap((record) => {
      const nature = String(record.ORG_FORM ?? '').trim()
      return nature && nature !== '--' && isAShare(record.SECUCODE)
        ? [[record.SECUCODE, { nature, listed: datePart(record.LISTING_DATE) }] as const] : []
    }))
    const rows = stocks.flatMap((stock) => {
      const record = byCode.get(stock.code)
      return record ? [{ ...stock, ownershipNature: record.nature,
        listed: stock.listed ?? (validDate(record.listed) ? record.listed : undefined) }] : []
    })
    requireValue(rows.length, '企业性质数据缺失', 502)
    await this.repository.saveMeta(rows, date())
    return rows.length
  }
  async classifications(
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
    progress: (done: number, total: number) => void,
  ) {
    requireValue(this.configured, '请先配置同花顺行情', 409)
    const today = date()
    const covered = await this.repository.coverageCodes('metadata-board', today, today)
    const membership = new Map(
      stocks.map((stock) => [stock.code, { ...stock, concept: covered.size ? stock.concept : undefined }]),
    )
    if (!covered.size) await this.repository.saveMeta([...membership.values()], today)
    const errors: { code: string; kind: string; message: string }[] = []
    const boards: { tag: string; board: Row }[] = []
    for (const tag of ['industry', 'cn_concept']) {
      try {
        const catalog = await this.market.fu.get('a-share-index/catalog/ths-index-list?tag=' + tag)
        requireValue(catalog.item.length, '板块目录缺失', 502)
        boards.push(...catalog.item.map((board) => ({ tag, board })))
      } catch (error) {
        signal.throwIfAborted()
        errors.push({
          code: tag,
          kind: 'metadata',
          message: error instanceof Error ? error.message : String(error),
        })
      }
    }
    const snapshots = (await this.repository.days(start, end)).map((row) => row.date)
    const total = boards.length + snapshots.length
    let done = 0
    progress(done, total)
    const current = async () => {
      const changes = new Map<string, StockMeta>()
      const completed: string[] = []
      const flush = async () => {
        await this.repository.saveMeta([...changes.values()], today)
        await this.repository.saveCoverageBatch('metadata-board', completed, today, today)
        changes.clear()
        completed.length = 0
      }
      for (const { tag, board } of boards) {
        signal.throwIfAborted()
        const key = tag + ':' + board.thscode
        if (!covered.has(key)) {
          try {
            const path = 'a-share-index/constituents/ths-stock-list?thscode=' + board.thscode
            const first = await this.market.fu.get(path)
            const data =
              first.total != null && first.total !== first.item.length
                ? await this.market.fu.pages(path + '&')
                : first
            requireValue(data.item.length || data.total === 0, '板块成分股缺失', 502)
            for (const member of data.item) {
              const row = membership.get(member.thscode)
              if (!row) continue
              const name = board.name ?? board.index_name ?? board.thscode
              if (tag === 'industry') row.industry = name
              else
                row.concept = [...new Set([...(row.concept ?? '').split('、').filter(Boolean), name])].join(
                  '、',
                )
              changes.set(row.code, row)
            }
            completed.push(key)
            if (completed.length >= 10) await flush()
          } catch (error) {
            signal.throwIfAborted()
            errors.push({
              code: key,
              kind: 'metadata',
              message: error instanceof Error ? error.message : String(error),
            })
          }
        }
        progress(++done, total)
      }
      await flush()
    }
    const historical = async () => {
      const aliases = await this.repository.instrumentAliases()
      const codes = new Set(membership.keys())
      for (const asOf of snapshots) {
        signal.throwIfAborted()
        if (!(await this.repository.coverage('industry-history', 'all', asOf, asOf)).length) {
          try {
            await this.officialIndustryOn(asOf, codes, aliases, signal)
          } catch (error) {
            signal.throwIfAborted()
            if (!this.baoAvailable) {
              errors.push({
                code: asOf,
                kind: 'metadata',
                message: error instanceof Error ? error.message : String(error),
              })
              if (/HTTP (401|403|429)/.test(String(error))) break
              progress(++done, total)
              continue
            }
            try {
              const rows = await baoStockIndustryAt(asOf)
              const values = this.baoIndustryRows(rows, asOf, codes, aliases)
              requireValue(values.length, '历史行业缺失', 502)
              await this.repository.fillHistoricalIndustryGaps(values)
              await this.repository.saveCoverage('industry-history', 'all', asOf, asOf)
            } catch (cause) {
              signal.throwIfAborted()
              errors.push({
                code: asOf,
                kind: 'metadata',
                message: cause instanceof Error ? cause.message : String(cause),
              })
            }
          }
        }
        progress(++done, total)
      }
    }
    await Promise.all([current(), historical()])
    await this.repository.fillDelistingIndustryGaps(start, end)
    await this.completeHistoricalIndustries(start, end, new Set(membership.keys()), signal)
    const industryGaps = await this.repository.historicalIndustryGaps(start, end)
    if (industryGaps.sessions)
      errors.push({
        code: 'ALL',
        kind: 'metadata',
        message: `${industryGaps.stocks} 只股票的 ${industryGaps.sessions} 个历史交易日行业归属待核实`,
      })
    return industryGaps.sessions ? errors : errors.filter((error) => !validDate(error.code))
  }
  private baoIndustryRows(rows: string[][], asOf: string, codes: Set<string>, aliases: Map<string, string>) {
    return rows.flatMap(([update, symbol, _name, industry]) => {
      if (!validDate(update) || update > asOf || !industry || !/^(sh|sz|bj)\.\d{6}$/.test(symbol)) return []
      const original = symbol.slice(3) + '.' + symbol.slice(0, 2).toUpperCase()
      const code = aliases.get(original) ?? original
      const name = industry.replace(/^[A-Z]\d{2}\s*/, '').trim()
      if (!codes.has(code) || !name) return []
      return [{ code, day: update, industry: name, validUntil: asOf, source: 'BaoStock historical CSRC industry' }]
    })
  }
  private async completeHistoricalIndustries(start: string, end: string, codes: Set<string>, signal: AbortSignal) {
    if (!this.baoAvailable) return
    const aliases = await this.repository.instrumentAliases()
    const days = await this.repository.missingHistoricalIndustryDays(start, end)
    let coveredFrom = '9999-12-31'
    for (const day of days) {
      if (day >= coveredFrom) continue
      signal.throwIfAborted()
      try {
        const rows = this.baoIndustryRows(await baoStockIndustryAt(day), day, codes, aliases)
        requireValue(rows.length, '历史行业缺失', 502)
        await this.repository.fillHistoricalIndustryGaps(rows)
        coveredFrom = rows.reduce((latest, row) => row.day > latest ? row.day : latest, '')
      } catch (error) {
        signal.throwIfAborted()
        this.db.logs.background('quant-sync', error, 'warn')
        break
      }
    }
  }
  private async officialIndustryOn(day: string, codes: Set<string>, aliases: Map<string, string>, signal: AbortSignal) {
    const rows = await cnindexMarketIndustry(day, signal)
    const known = [...new Map(rows.map((row) => {
      const code = aliases.get(row.code) ?? row.code
      return [code, { ...row, code }]
    })).values()].filter((row) => codes.has(row.code))
    requireValue(known.length, '国证指数历史行业缺失', 502)
    await this.repository.saveOfficialIndustryHistory(
      known.map((row) => ({ code: row.code, day, industry: row.industry, validUntil: day, source: 'CNIndex historical industry' })),
      known.map((row) => ({ code: row.code, start: day, finish: day, name: row.name, isSt: isRiskName(row.name), source: 'CNIndex daily name history' })),
      [day],
    )
    await this.repository.saveOfficialPe(known.flatMap((row) => row.pe != null ? [{ code: row.code, date: day, pe: row.pe }] : []))
  }
  private async downloadMarket(
    kind: 'daily-k' | 'daily-k-10d' | 'adjustment-factors',
    file: string,
    signal: AbortSignal,
  ) {
    this.dumpCooldown.check()
    const link = await this.market.fu.marketDump(kind, signal)
    try {
      const response = await fetch(link, {
        signal: AbortSignal.any([signal, AbortSignal.timeout(600000)]),
        redirect: 'error',
      })
      if (!response.ok) throw new Problem('数据包下载失败 HTTP ' + response.status, 502, retryAfterHeader(response.headers))
      requireValue(response.body, '数据包下载失败', 502)
      await pipeline(
        Readable.fromWeb(response.body as any),
        createWriteStream(file, { flags: 'wx', mode: 0o600 }),
        { signal },
      )
      this.dumpCooldown.success()
    } catch (error) {
      signal.throwIfAborted()
      throw this.dumpCooldown.fail(error)
    }
  }
  async corporateActions(end: string, signal: AbortSignal) {
    if ((await this.repository.coverage('corporate-actions', 'all', end, end)).length) return
    const folder = await mkdtemp(join(tmpdir(), 'metrix-actions-'))
    try {
      const file = join(folder, 'actions.parquet')
      await this.downloadMarket('adjustment-factors', file, signal)
      signal.throwIfAborted()
      await this.repository.importCorporateActions(file)
      await this.repository.saveCoverage('corporate-actions', 'all', end, end)
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }
  async stockCorporateActions(code: string): Promise<CorporateAction[]> {
    const { item } = await this.market.fu.get('a-share/corporate-actions/adjustment-factors?thscode=' + code)
    const actions = new Map<string, CorporateAction>()
    for (const row of item) {
      const timestamp = parseNumber(row.ex_date_ms)
      requireValue(timestamp != null, '除权除息日期无效', 502)
      const day = date(timestamp)
      if (!validDate(day) || (row.currency && row.currency !== 'CNY')) continue
      const previous = actions.get(day)
      const allotment = parseNumber(row.allotment_ratio) ?? 0
      actions.set(day, {
        code, day,
        dividend: (previous?.dividend ?? 0) + Math.max(0, parseNumber(row.dividend_per_share) ?? 0),
        bonus: (previous?.bonus ?? 0) + (parseNumber(row.per_share_bonus) ?? 0),
        allotment: (previous?.allotment ?? 0) + allotment,
        allotmentCash: (previous?.allotmentCash ?? 0) + allotment * (parseNumber(row.allotment_price) ?? 0),
      })
    }
    return [...actions.values()]
  }
  async marketDump(start: string, end: string, signal: AbortSignal) {
    requireValue(this.configured, '请先配置同花顺行情', 409)
    const folder = await mkdtemp(join(tmpdir(), 'metrix-quant-'))
    try {
      const dailyFile = join(folder, 'daily.parquet'),
        actionFile = join(folder, 'actions.parquet')
      const latest = await this.repository.latestDay()
      const recent =
        latest &&
        Date.parse(end) - Date.parse(latest) < 7 * 86400000 &&
        (Date.parse(end) - Date.parse(start) < 7 * 86400000 ||
          await this.repository.contiguousCoverage('dump', 'all', start, latest < end ? latest : end))
      await this.downloadMarket(recent ? 'daily-k-10d' : 'daily-k', dailyFile, signal)
      await this.downloadMarket('adjustment-factors', actionFile, signal)
      signal.throwIfAborted()
      const count = await this.repository.importMarketDump(
        dailyFile,
        actionFile,
        new Date(Date.parse(start) - 550 * 86400000).toISOString().slice(0, 10),
        end,
      )
      await this.repository.saveCoverage('corporate-actions', 'all', end, end)
      return count
    } finally {
      await rm(folder, { recursive: true, force: true })
    }
  }
  async daily(stock: StockMeta, start: string, end: string, signal: AbortSignal) {
    try {
      const bars = await withBaoStock(async (query) => {
        const symbol = marketCode(stock.code)
        const raw = await baoHistory(
          query,
          symbol,
          'date,open,high,low,close,preclose,volume,amount,turn,tradestatus,peTTM,pbMRQ,psTTM,pcfNcfTTM,isST',
          start,
          end,
          'd',
        )
        signal.throwIfAborted()
        const adjusted = new Map(
          (await baoHistory(query, symbol, 'date,close', start, end, 'd', '1')).map(([day, close]) => [
            day,
            close,
          ]),
        )
        return raw.flatMap((r): DailyBar[] => {
          const [day, o, h, l, c, prev, v, a, t, trade, pe, pb, ps, pcf, st] = r
          const close = Number(c),
            volume = Number(v),
            turn = parseNumber(t),
            adj = Number(adjusted.get(day))
          if (
            !validDate(day) ||
            !(close > 0) ||
            !(adj > 0) ||
            ![o, h, l, v, a].every((value) => value !== '' && Number.isFinite(Number(value)))
          )
            return []
          const tradable = trade === '1' && volume > 0
          return [
            {
              code: stock.code,
              date: day,
              open: Number(o),
              high: Number(h),
              low: Number(l),
              close,
              adjusted: adj,
              prevClose: parseNumber(prev),
              volume,
              amount: Number(a),
              turnoverRate: turn,
              pe: parseNumber(pe),
              pb: parseNumber(pb),
              ps: parseNumber(ps),
              pcf: parseNumber(pcf),
              floatCap: turn && turn > 0 ? ((volume / (turn / 100)) * close) / 1e8 : null,
              marketCap: null,
              isSt: st === '1' ? true : st === '0' ? false : null,
              tradable,
              source: 'BaoStock',
            },
          ]
        })
      })
      if (bars.length) return bars
    } catch (error) {
      signal.throwIfAborted()
      if (!this.configured) throw error
    }
    requireValue(this.configured, '未取得 BaoStock 日线，请配置同花顺数据源', 409)
    const query =
      'a-share/prices/historical?thscode=' +
      stock.code +
      '&interval=1d&start=' +
      milliseconds(start) +
      '&end=' +
      milliseconds(end, true)
    const [raw, adjusted] = await Promise.all([
      this.market.fu.get(query + '&adjust=none'),
      this.market.fu.get(query + '&adjust=backward'),
    ])
    signal.throwIfAborted()
    const adjustedByDate = new Map(adjusted.item.map((row) => [date(row.date_ms), Number(row.close_price)]))
    const sorted = raw.item.sort((a, b) => a.date_ms - b.date_ms)
    return sorted.flatMap((r, i): DailyBar[] => {
      const day = date(r.date_ms),
        close = Number(r.close_price),
        adj = adjustedByDate.get(day)
      if (
        !(close > 0) ||
        !(adj && adj > 0) ||
        day < start ||
        day > end ||
        ![r.open_price, r.high_price, r.low_price, r.volume, r.turnover].every(Number.isFinite)
      )
        return []
      const prior = sorted[i - 1],
        priorAdj = prior && adjustedByDate.get(date(prior.date_ms))
      return [
        {
          code: stock.code,
          date: day,
          open: Number(r.open_price),
          high: Number(r.high_price),
          low: Number(r.low_price),
          close,
          adjusted: adj,
          prevClose: priorAdj ? (close * priorAdj) / adj : null,
          volume: Number(r.volume),
          amount: Number(r.turnover),
          turnoverRate: null,
          pe: null,
          pb: null,
          ps: null,
          pcf: null,
          floatCap: null,
          marketCap: null,
          isSt: null,
          tradable: r.volume > 0,
          source: 'Fuyao',
        },
      ]
    })
  }
  async latestValuations(day: string, signal: AbortSignal) {
    if (!(await this.repository.coverage('market-valuation-day', 'all', day, day)).length) {
      const rows = await this.marketReport(
        'RPT_VALUEANALYSIS_DET',
        {
          filter: `(TRADE_DATE='${day}')`,
          sortColumns: 'TRADE_DATE,SECURITY_CODE',
          sortTypes: '1,1',
          pageSize: 2500,
        },
        signal,
      )
      const values = this.marketValuations(rows)
      requireValue(values.length > 0, '东方财富全市场估值缺失', 502)
      await this.repository.saveValuations(values, 'Eastmoney')
      await this.repository.saveCoverage('market-valuation-day', 'all', day, day)
    }
    if (!this.baoAvailable || (await this.repository.coverage('valuation-day', 'all', day, day)).length)
      return
    const rows = await baoMarketDay(day)
    signal.throwIfAborted()
    const values = rows.flatMap((r) => {
      const [session, symbol, , , , close, prior, volume, , , turn, tradeStatus, , pe, pb, ps, pcf, st] = r
      if (!/^(sh|sz|bj)\.\d{6}$/.test(symbol)) return []
      return valuation(symbol.slice(3) + '.' + symbol.slice(0, 2).toUpperCase(), [
        session,
        close,
        prior,
        volume,
        turn,
        tradeStatus,
        pe,
        pb,
        ps,
        pcf,
        st,
      ])
    })
    requireValue(values.length > 0, 'BaoStock 全市场最新估值缺失', 502)
    await this.repository.saveValuations(values)
    await this.repository.saveCoverage('valuation-day', 'all', day, day)
  }
  async restoreMissingDaily(
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
    progress: (done: number, total: number) => void,
  ) {
    const [existing, noTrading] = await Promise.all([
      this.repository.dailyCodes(start, end),
      this.repository.coverageCodes('no-trading', start, end),
    ])
    const absent = stocks.filter((stock) => !existing.has(stock.code) && !noTrading.has(stock.code))
    const suspended = absent.length ? await this.confirmedSuspensions(absent, start, end, signal) : new Set<string>()
    const active = absent.filter((stock) => !suspended.has(stock.code))
    const prelisting = active.length ? await this.confirmedPrelisting(active, start, end, signal) : new Set<string>()
    const missing = active.filter((stock) => !prelisting.has(stock.code))
    const errors: { code: string; kind: string; message: string }[] = []
    const historyStart = new Date(Date.parse(start) - 550 * 86400000).toISOString().slice(0, 10)
    let offset = 0
    let completed = 0
    progress(0, missing.length)
    const worker = async () => {
      while (offset < missing.length) {
        signal.throwIfAborted()
        const stock = missing[offset++]
        try {
          let bars = await this.publicDaily(stock, historyStart, end, signal)
          let sourceError: unknown
          if (!bars.length) {
            try {
              bars = await this.daily(stock, historyStart, end, signal)
            } catch (error) {
              signal.throwIfAborted()
              sourceError = error
            }
          }
          if (bars.some((bar) => bar.date >= start)) {
            await this.repository.saveDaily(bars, false)
            const valuations = await this.historicalMarketValuations(stock, start, end, signal)
            await this.repository.saveValuations(valuations, 'Eastmoney')
          } else if (await this.confirmNoTrading(stock, bars, start, end, signal)) {
            await this.repository.saveCoverage('no-trading', stock.code, start, end)
          } else {
            if (sourceError) throw sourceError
            throw new Error('历史交易区间无日线记录')
          }
        } catch (error) {
          signal.throwIfAborted()
          errors.push({
            code: stock.code,
            kind: 'daily',
            message: error instanceof Error ? error.message : String(error),
          })
        }
        progress(++completed, missing.length)
      }
    }
    await Promise.all(Array.from({ length: 3 }, worker))
    await this.repository.applyStatusIntervals()
    return errors
  }
  async publicDaily(stock: StockMeta, start: string, end: string, signal: AbortSignal) {
    const first = stock.listed && stock.listed > start ? stock.listed : start
    const last = stock.delisted && stock.delisted < end ? stock.delisted : end
    const providers = [() => this.eastmoneyDaily(stock.code, start, end, signal)]
    if (Date.parse(end) - Date.parse(start) <= 8 * 365 * 86400000)
      providers.push(() => this.sinaDaily(stock.code, start, end, signal))
    if (!stock.code.endsWith('.BJ'))
      providers.push(() => this.tencentDaily(stock.code, first, last, signal))
    for (const load of providers) {
      signal.throwIfAborted()
      try {
        const bars = await load()
        if (bars.length) return bars
      } catch {
        signal.throwIfAborted()
      }
    }
    return []
  }
  private async confirmedSuspensions(stocks: StockMeta[], start: string, end: string, signal: AbortSignal) {
    const codes = new Set(stocks.map((stock) => stock.code))
    const confirmed = new Set<string>()
    try {
      const rows = await this.marketReport('RPT_CUSTOM_SUSPEND_DATA_INTERFACE', {
        filter: `(MARKET="全部")(DATETIME='${end}')`,
        sortColumns: 'SUSPEND_START_DATE,SECURITY_CODE', sortTypes: '-1,1', pageSize: 500,
      }, signal)
      const aliases = await this.repository.instrumentAliases()
      for (const row of rows) {
        const code = aliases.get(row.SECUCODE) ?? row.SECUCODE
        const from = String(row.SUSPEND_START_TIME ?? '')
        const until = row.SUSPEND_END_TIME ? String(row.SUSPEND_END_TIME) : null
        if (codes.has(code) && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(from) &&
          from <= `${start} 09:30:00` && (until ? until >= `${end} 15:00:00` : row.SUSPEND_EXPIRE === '连续停牌'))
          confirmed.add(code)
      }
      await this.repository.saveCoverageBatch('no-trading', [...confirmed], start, end)
    } catch (error) {
      signal.throwIfAborted()
      this.db.logs.background('quant-sync', error, 'warn')
    }
    return confirmed
  }
  private async confirmedPrelisting(stocks: StockMeta[], start: string, end: string, signal: AbortSignal) {
    const confirmed = new Set<string>()
    const candidates = stocks.filter((stock) => !stock.listed || stock.listed > end)
    for (let offset = 0; offset < candidates.length; offset += 100) {
      const batch = candidates.slice(offset, offset + 100)
      const codes = new Set(batch.map((stock) => stock.code))
      try {
        const rows = await this.marketReport('RPTA_APP_IPOAPPLY', {
          columns: 'SECUCODE,SECURITY_CODE,APPLY_DATE,LISTING_DATE,SELECT_LISTING_DATE,OPEN_DATE,UP_DATE',
          filter: `(SECURITY_CODE in (${batch.map((stock) => `"${stock.code.slice(0, 6)}"`).join(',')}))`,
          sortColumns: 'APPLY_DATE,SECURITY_CODE', sortTypes: '-1,1', pageSize: 500,
        }, signal)
        for (const row of rows) {
          if (!codes.has(row.SECUCODE)) continue
          const listed = datePart(row.LISTING_DATE), applied = datePart(row.APPLY_DATE), updated = datePart(row.UP_DATE)
          const waitingForListing = !listed && !row.OPEN_DATE && !row.SELECT_LISTING_DATE &&
            /^\d{4}-\d{2}-\d{2}$/.test(applied) &&
            (applied > end || (updated >= end && Date.parse(date()) - Date.parse(applied) <= 90 * 86400000))
          if (listed > end || waitingForListing) confirmed.add(row.SECUCODE)
        }
      } catch (error) {
        signal.throwIfAborted()
        this.db.logs.background('quant-sync', error, 'warn')
        break
      }
    }
    await this.repository.saveCoverageBatch('no-trading', [...confirmed], start, end)
    return confirmed
  }
  private async confirmNoTrading(
    stock: StockMeta,
    bars: DailyBar[],
    start: string,
    end: string,
    signal: AbortSignal,
  ) {
    if (stock.delisted && stock.delisted < start && bars.length && bars.every((bar) => bar.date < start))
      return true
    if (stock.listed && stock.listed > end) return true
    try {
      const rows = await this.report(
        'RPT_F10_ORG_BASICINFO',
        {
          filter: `(SECUCODE="${stock.code}")`,
          columns: 'SECUCODE,LISTING_DATE',
          sortColumns: 'SECUCODE',
          pageSize: 1,
          source: 'HSF10',
          client: 'PC',
        },
        signal,
      )
      const listed = datePart(rows.find((row) => row.SECUCODE === stock.code)?.LISTING_DATE)
      return /^\d{4}-\d{2}-\d{2}$/.test(listed) && listed > end
    } catch (error) {
      signal.throwIfAborted()
      return false
    }
  }
  private marketValuations(rows: Row[], code?: string): DailyValuation[] {
    return rows.flatMap((row) => {
      const day = datePart(row.TRADE_DATE),
        close = parseNumber(row.CLOSE_PRICE),
        marketCap = parseNumber(row.TOTAL_MARKET_CAP),
        floatCap = parseNumber(row.NOTLIMITED_MARKETCAP_A)
      if (
        !validDate(day) ||
        close == null ||
        close <= 0 ||
        !/^\d{6}\.(SH|SZ|BJ)$/.test(row.SECUCODE) ||
        (code && row.SECUCODE !== code)
      )
        return []
      return [
        {
          code: row.SECUCODE,
          date: day,
          close,
          prevClose: null,
          turnoverRate: null,
          pe: parseNumber(row.PE_TTM),
          pb: parseNumber(row.PB_MRQ),
          ps: parseNumber(row.PS_TTM),
          pcf: parseNumber(row.PCF_OCF_TTM),
          floatCap: floatCap != null && floatCap > 0 ? floatCap / 1e8 : null,
          marketCap: marketCap != null && marketCap > 0 ? marketCap / 1e8 : null,
          isSt: null,
          tradable: null,
        },
      ]
    })
  }
  async stockValuations(stock: StockMeta, start: string, end: string, signal: AbortSignal) {
    const rows = await this.historicalMarketValuations(stock, start, end, signal)
    if (rows.length) await this.repository.saveValuations(rows, 'Eastmoney')
    return rows.length
  }
  private async historicalMarketValuations(
    stock: StockMeta,
    start: string,
    end: string,
    signal: AbortSignal,
  ) {
    const rows = await this.marketReport(
      'RPT_VALUEANALYSIS_DET',
      {
        columns:
          'SECUCODE,TRADE_DATE,CLOSE_PRICE,PE_TTM,PB_MRQ,PS_TTM,PCF_OCF_TTM,TOTAL_MARKET_CAP,NOTLIMITED_MARKETCAP_A',
        filter: `(SECURITY_CODE="${stock.code.slice(0, 6)}")(TRADE_DATE>='${start}')(TRADE_DATE<='${end}')`,
        sortColumns: 'TRADE_DATE',
        sortTypes: '1',
        pageSize: 2500,
      },
      signal,
    )
    return this.marketValuations(rows, stock.code)
  }
  private async historicalCapital(stock: StockMeta, signal: AbortSignal): Promise<CapitalHistory[]> {
    const rows = await this.marketReport(
      'RPT_F10_EH_EQUITY',
      {
        filter: `(SECUCODE="${stock.code}")`,
        columns: 'SECUCODE,END_DATE,NOTICE_DATE,TOTAL_SHARES,LISTED_A_SHARES',
        sortColumns: 'END_DATE,NOTICE_DATE',
        sortTypes: '-1,-1',
        pageSize: 500,
        source: 'HSF10',
        client: 'PC',
      },
      signal,
    )
    const history = rows.flatMap((row) => {
      const day = datePart(row.END_DATE),
        disclosed = datePart(row.NOTICE_DATE),
        totalShares = parseNumber(row.TOTAL_SHARES),
        floatShares = parseNumber(row.LISTED_A_SHARES)
      return row.SECUCODE === stock.code &&
        validDate(day) &&
        validDate(disclosed) &&
        totalShares != null &&
        totalShares > 0 &&
        floatShares != null &&
        floatShares > 0 &&
        floatShares <= totalShares
        ? [{ code: stock.code, day, disclosed, totalShares, floatShares }]
        : []
    })
    return [...new Map(history.map((row) => [`${row.day}:${row.disclosed}`, row])).values()]
  }
  async marketValuationHistory(
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
    progress: (done: number) => void,
  ) {
    const [covered, noTrading, gapCodes] = await Promise.all([
      this.repository.coverageCodes('market-valuation', start, end),
      this.repository.coverageCodes('no-trading', start, end),
      this.repository.marketValuationGaps(start, end),
    ])
    const missing = stocks.filter((stock) => gapCodes.has(stock.code) && !noTrading.has(stock.code))
    let offset = 0,
      completed = stocks.length - missing.length
    const errors: { code: string; kind: string; message: string }[] = []
    progress(completed)
    const worker = async () => {
      while (offset < missing.length) {
        const batch = missing.slice(offset, (offset += 60))
        const values: DailyValuation[] = [],
          success: string[] = [],
          capital: CapitalHistory[] = [],
          fallback: string[] = []
        for (const stock of batch) {
          signal.throwIfAborted()
          try {
            const rows = covered.has(stock.code)
              ? []
              : await this.historicalMarketValuations(stock, start, end, signal)
            if (rows.length) {
              values.push(...rows)
              success.push(stock.code)
              continue
            }
          } catch (error) {
            signal.throwIfAborted()
          }
          try {
            const rows = await this.historicalCapital(stock, signal)
            requireValue(rows.length, '东方财富历史股本无有效记录', 502)
            capital.push(...rows)
            fallback.push(stock.code)
          } catch (cause) {
            signal.throwIfAborted()
            errors.push({
              code: stock.code,
              kind: 'valuation',
              message: cause instanceof Error ? cause.message : String(cause),
            })
          }
        }
        await this.repository.saveValuations(values, 'Eastmoney')
        await this.repository.saveCapitalHistory(capital)
        const coverage = await this.repository.reconstructCapitalValuations(fallback, start, end)
        for (const code of fallback) {
          const row = coverage.get(code)
          if (row && row.complete === row.expected) success.push(code)
          else
            errors.push({
              code,
              kind: 'valuation',
              message: `历史股本估值覆盖 ${row?.complete ?? 0}/${row?.expected ?? 0} 个交易日`,
            })
        }
        await this.repository.saveCoverageBatch('market-valuation', success, start, end)
        progress((completed += batch.length))
      }
    }
    await Promise.all(Array.from({ length: 3 }, worker))
    await this.repository.fillCashflowValuations(start, end)
    return errors
  }
  private async eastmoneyKlines(
    code: string,
    start: string,
    end: string,
    frequency: '5' | '101',
    adjust: '0' | '2',
    signal: AbortSignal,
  ) {
    this.eastmoneyCooldown.check()
    while (Date.now() < this.lastMinuteRequest + 250)
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(1, this.lastMinuteRequest + 250 - Date.now())),
      )
    signal.throwIfAborted()
    this.eastmoneyCooldown.check()
    this.lastMinuteRequest = Date.now()
    const secid = (code.endsWith('.SH') ? '1.' : '0.') + code.slice(0, 6)
    const params = new URLSearchParams({
      secid,
      klt: frequency,
      fqt: adjust,
      beg: start.replaceAll('-', ''),
      end: end.replaceAll('-', ''),
      lmt: frequency === '5' ? '1500' : '2500',
      fields1: 'f1,f2,f3,f4,f5,f6',
      fields2: 'f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61',
    })
    let response: Row
    try {
      response = await json('https://push2his.eastmoney.com/api/qt/stock/kline/get?' + params, { signal })
      requireValue(response.rc === 0, '行情请求失败 ' + response.rc, 502)
      this.eastmoneyCooldown.success()
    } catch (error) {
      signal.throwIfAborted()
      throw this.eastmoneyCooldown.fail(error)
    }
    requireValue(response.rc === 0 && Array.isArray(response.data?.klines), '东方财富行情缺失', 502)
    return response.data.klines as string[]
  }
  private async tencentQuote(path: string, signal: AbortSignal) {
    const dataset = path.startsWith('fqkline') ? 'daily' : 'minutes'
    const cooldown = this.tencentCooldowns[dataset]
    cooldown.check()
    while (Date.now() < this.lastTencentRequest + 300)
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(1, this.lastTencentRequest + 300 - Date.now())),
      )
    signal.throwIfAborted()
    cooldown.check()
    this.lastTencentRequest = Date.now()
    try {
      const data = await json('https://ifzq.gtimg.cn/appstock/app/' + path, { signal })
      requireValue(data.code == null || Number(data.code) === 0, '行情请求失败 ' + data.code, 502)
      cooldown.success()
      return data
    } catch (error) {
      signal.throwIfAborted()
      throw cooldown.fail(error)
    }
  }
  private async tencentDailyRows(
    code: string,
    start: string,
    end: string,
    adjust: 'none' | 'hfq',
    signal: AbortSignal,
  ) {
    const symbol = marketCode(code).replace('.', '')
    const rows = new Map<string, string[]>()
    for (let offset = Date.parse(start); offset <= Date.parse(end); offset += 365 * 86400000) {
      signal.throwIfAborted()
      const first = new Date(offset).toISOString().slice(0, 10)
      const last = new Date(Math.min(Date.parse(end), offset + 364 * 86400000)).toISOString().slice(0, 10)
      const path = 'fqkline/get?param=' + symbol + ',day,' + first + ',' + last + ',640,'
      const data = (await this.tencentQuote(path + adjust, signal)).data?.[symbol]
      const values = adjust === 'hfq' ? (data?.hfqday ?? data?.day) : data?.day
      if (!Array.isArray(values)) continue
      for (const row of values as string[][]) rows.set(row[0], row)
    }
    return [...rows.values()].sort((a, b) => a[0].localeCompare(b[0]))
  }
  private async tencentDaily(code: string, start: string, end: string, signal: AbortSignal) {
    const raw = await this.tencentDailyRows(code, start, end, 'none', signal)
    if (!raw.length) return []
    const adjusted = new Map(
      (await this.tencentDailyRows(code, start, end, 'hfq', signal)).map((row) => [row[0], Number(row[2])]),
    )
    return this.adjustedDailyBars(code, start, end, raw, adjusted, tencentVolumeMultiplier(code), 'Tencent')
  }
  private adjustedDailyBars(
    code: string,
    start: string,
    end: string,
    raw: string[][],
    adjusted: Map<string, number>,
    volumeMultiplier: number,
    source: string,
  ) {
    const result: DailyBar[] = []
    for (const row of raw) {
      const [day, open, closeText, high, low, volumeText] = row
      const close = Number(closeText),
        adj = adjusted.get(day),
        volume = Number(volumeText) * volumeMultiplier
      if (
        !validDate(day) ||
        day < start ||
        day > end ||
        !(close > 0) ||
        !(adj && adj > 0) ||
        !Number.isFinite(volume)
      )
        continue
      const previous = result.at(-1)
      const prevClose = previous ? Math.round(((close * previous.adjusted) / adj) * 100) / 100 : null
      result.push({
        code,
        date: day,
        open: Number(open),
        high: Number(high),
        low: Number(low),
        close,
        adjusted: adj,
        prevClose,
        volume,
        amount: null,
        turnoverRate: null,
        pe: null,
        pb: null,
        ps: null,
        pcf: null,
        floatCap: null,
        marketCap: null,
        isSt: null,
        tradable: volume > 0,
        source,
      })
    }
    return result
  }
  private async tencentMinutes(code: string, start: string, end: string, signal: AbortSignal) {
    const symbol = marketCode(code).replace('.', '')
    const data = await this.tencentQuote('kline/mkline?param=' + symbol + ',m5,,640', signal)
    const rows: unknown = data.data?.[symbol]?.m5
    requireValue(Array.isArray(rows), '腾讯历史分钟行情缺失', 502)
    return (rows as string[][]).flatMap((row): MinuteBar[] => {
      const timestamp = row[0],
        day = timestamp.slice(0, 4) + '-' + timestamp.slice(4, 6) + '-' + timestamp.slice(6, 8),
        time = timestamp.slice(8, 10) + ':' + timestamp.slice(10, 12),
        price = Number(row[2]),
        volume = Number(row[5]) * tencentVolumeMultiplier(code)
      return validMinute(day, time, start, end) && price > 0 && Number.isFinite(volume) && volume >= 0
        ? [{ code, date: day, time, price, volume, amount: null }]
        : []
    })
  }
  private async sinaRequest<T>(url: string, signal: AbortSignal, parse: (body: string) => T) {
    this.sinaCooldown.check()
    while (Date.now() < this.lastSinaRequest + 350)
      await new Promise((resolve) =>
        setTimeout(resolve, Math.max(1, this.lastSinaRequest + 350 - Date.now())),
      )
    signal.throwIfAborted()
    this.sinaCooldown.check()
    this.lastSinaRequest = Date.now()
    try {
      const response = await remote(url, { signal })
      const result = parse(await response.text())
      this.sinaCooldown.success()
      return result
    } catch (error) {
      signal.throwIfAborted()
      throw this.sinaCooldown.fail(error)
    }
  }
  private async sinaKlines(code: string, period: '5' | '240', length: string, signal: AbortSignal) {
    const params = new URLSearchParams({
      symbol: marketCode(code).replace('.', ''),
      scale: period,
      ma: 'no',
      datalen: length,
    })
    const rows = await this.sinaRequest<unknown>(
      'https://quotes.sina.cn/cn/api/jsonp_v2.php/=/CN_MarketDataService.getKLineData?' + params,
      signal,
      (body) => {
        const first = body.indexOf('=('),
          last = body.lastIndexOf(');')
        requireValue(first >= 0 && last > first, '新浪行情格式错误', 502)
        return JSON.parse(body.slice(first + 2, last))
      },
    )
    requireValue(Array.isArray(rows), '新浪历史行情缺失', 502)
    return rows as Row[]
  }
  private async sinaDaily(code: string, start: string, end: string, signal: AbortSignal) {
    const symbol = marketCode(code).replace('.', '')
    const data = (await this.sinaKlines(code, '240', '1970', signal)).filter(
      (row) => row.day >= start && row.day <= end,
    )
    if (!data.length) return []
    const response = await this.sinaRequest<Row>(
      'https://finance.sina.com.cn/realstock/company/' + symbol + '/hfq.js',
      signal,
      (body) => {
        const first = body.indexOf('{'),
          last = body.lastIndexOf('}')
        requireValue(first >= 0 && last > first, '新浪复权因子格式错误', 502)
        return JSON.parse(body.slice(first, last + 1))
      },
    )
    requireValue(Array.isArray(response.data) && response.data.length, '新浪后复权因子缺失', 502)
    const factors = (response.data as Row[])
      .flatMap((row) => {
        const day = String(row.d),
          factor = Number(row.f)
        return validDate(day) && Number.isFinite(factor) && factor > 0 ? [{ day, factor }] : []
      })
      .sort((a, b) => a.day.localeCompare(b.day))
    const adjusted = new Map<string, number>()
    let index = 0,
      factor: number | null = null
    const raw = data
      .sort((a, b) => String(a.day).localeCompare(String(b.day)))
      .map((row) => {
        const day = String(row.day)
        while (index < factors.length && factors[index].day <= day) factor = factors[index++].factor
        if (factor != null) adjusted.set(day, Number(row.close) * factor)
        return [
          day,
          String(row.open),
          String(row.close),
          String(row.high),
          String(row.low),
          String(row.volume),
        ]
      })
    return this.adjustedDailyBars(code, start, end, raw, adjusted, 1, 'Sina')
  }
  private async sinaMinutes(code: string, start: string, end: string, signal: AbortSignal) {
    const rows = await this.sinaKlines(
      code,
      '5',
      Date.parse(date()) - Date.parse(start) <= 18 * 86400000 ? '640' : '1970',
      signal,
    )
    requireValue(Array.isArray(rows), '新浪历史分钟行情缺失', 502)
    const bars = (rows as Row[]).flatMap((row): MinuteBar[] => {
      const timestamp = String(row.day ?? ''),
        day = timestamp.slice(0, 10),
        time = timestamp.slice(11, 16),
        price = Number(row.close),
        volume = Number(row.volume)
      return validMinute(day, time, start, end) && price > 0 && Number.isFinite(volume) && volume >= 0
        ? [{ code, date: day, time, price, volume, amount: parseNumber(row.amount) }]
        : []
    })
    if (code.endsWith('.BJ')) await this.verifySparseSinaSessions(code, start, end, rows, bars)
    return bars
  }
  private async verifySparseSinaSessions(
    code: string,
    start: string,
    end: string,
    raw: Row[],
    bars: MinuteBar[],
  ) {
    const sparse = [...minuteDays(bars)].filter(([, points]) => !completeDay(points))
    if (!sparse.length) return
    const daily = new Map((await this.repository.daily(code, start, end)).map((bar) => [bar.date, bar]))
    const verified = sparse.flatMap(([day, points]) => {
      const session = daily.get(day)
      const records = raw.filter((row) => String(row.day).slice(0, 10) === day)
      const volume = points.reduce((sum, point) => sum + point.volume, 0)
      if (!session?.tradable || !records.length || volume < session.volume || volume > session.volume * 1.03)
        return []
      const prices = [
        Number(records[0].open),
        Math.max(...records.map((row) => Number(row.high))),
        Math.min(...records.map((row) => Number(row.low))),
        Number(records.at(-1)?.close),
      ]
      const expected = [session.open, session.high, session.low, session.close]
      if (!prices.every((price, index) => Math.abs(price - expected[index]) < 0.001)) return []
      return [
        {
          code,
          date: day,
          first: points[0].time,
          last: points.at(-1)!.time,
          volume,
          source: 'Sina / daily OHLC',
        },
      ]
    })
    await this.repository.saveVerifiedMinuteSessions(verified)
  }
  private async eastmoneyDaily(code: string, start: string, end: string, signal: AbortSignal) {
    const raw = await this.eastmoneyKlines(code, start, end, '101', '0', signal)
    const adjusted = await this.eastmoneyKlines(code, start, end, '101', '2', signal)
    const byDate = new Map(
      adjusted.map((line) => {
        const [day, , close] = line.split(',')
        return [day, Number(close)]
      }),
    )
    return raw.flatMap((line): DailyBar[] => {
      const [day, open, closeText, high, low, volumeText, amountText, , , changeAmount, turn] =
        line.split(',')
      const close = Number(closeText),
        adj = byDate.get(day),
        volume = Number(volumeText) * 100,
        amount = Number(amountText)
      const prior = close - Number(changeAmount),
        turnoverRate = parseNumber(turn)
      if (
        !validDate(day) ||
        day < start ||
        day > end ||
        !(close > 0) ||
        !(adj && adj > 0) ||
        !Number.isFinite(volume) ||
        !Number.isFinite(amount)
      )
        return []
      return [
        {
          code,
          date: day,
          open: Number(open),
          high: Number(high),
          low: Number(low),
          close,
          adjusted: adj,
          prevClose: Number.isFinite(prior) && prior > 0 ? prior : null,
          volume,
          amount,
          turnoverRate,
          pe: null,
          pb: null,
          ps: null,
          pcf: null,
          floatCap: turnoverRate && turnoverRate > 0 ? ((volume / (turnoverRate / 100)) * close) / 1e8 : null,
          marketCap: null,
          isSt: null,
          tradable: volume > 0,
          source: 'Eastmoney',
        },
      ]
    })
  }
  private async eastmoneyMinutes(code: string, start: string, end: string, signal: AbortSignal) {
    const lines = await this.eastmoneyKlines(code, start, end, '5', '0', signal)
    return lines.flatMap((line): MinuteBar[] => {
      const [timestamp, , close, , , volume, amount] = line.split(',')
      const day = timestamp.slice(0, 10),
        time = timestamp.slice(11, 16),
        price = Number(close),
        shares = Number(volume) * 100
      return validMinute(day, time, start, end) && price > 0 && Number.isFinite(shares) && shares >= 0
        ? [
            {
              code,
              date: day,
              time,
              price,
              volume: shares,
              amount: parseNumber(amount),
            },
          ]
        : []
    })
  }
  async recentMarketMinutes(
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
    progress: (done: number) => void,
  ) {
    await this.repository.repairMinuteVolumeUnits(start, end)
    const coverage = await this.repository.historicalMinuteCoverage(start, end)
    const missing = stocks.filter((stock) => {
      const record = coverage.get(stock.code)
      return record && record.complete < record.expected
    })
    const errors: { code: string; kind: string; message: string }[] = []
    let offset = 0,
      completed = stocks.length - missing.length
    progress(completed)
    const worker = async () => {
      while (offset < missing.length) {
        const batch = missing.slice(offset, (offset += 50))
        const values: MinuteBar[] = [],
          success: string[] = []
        for (const stock of batch) {
          signal.throwIfAborted()
          try {
            let rows = await this.minutes(stock, start, end, signal)
            requireValue(rows.length, '分钟行情无有效记录', 502)
            const data = coverage.get(stock.code),
              expected = data?.expected ?? 0
            if (data?.complete && completeMinuteDays(rows) < expected)
              rows = mergeMinuteDays(rows, await this.repository.minuteHistory(stock.code, start, end))
            if (
              !stock.code.endsWith('.BJ') &&
              completeMinuteDays(rows) < expected &&
              Date.parse(date()) - Date.parse(start) <= 35 * 86400000
            ) {
              try {
                rows = mergeMinuteDays(rows, await this.sinaMinutes(stock.code, start, end, signal))
              } catch (error) {
                signal.throwIfAborted()
              }
            }
            values.push(...rows)
            const complete = completeMinuteDays(rows)
            if (complete >= expected) success.push(stock.code)
            else
              errors.push({
                code: stock.code,
                kind: 'minutes',
                message: `分钟行情覆盖 ${complete}/${expected} 个交易日`,
              })
          } catch (error) {
            signal.throwIfAborted()
            errors.push({
              code: stock.code,
              kind: 'minutes',
              message: error instanceof Error ? error.message : String(error),
            })
          }
        }
        await this.repository.saveHistoricalMinutes(values)
        await this.repository.saveCoverageBatch('minutes', success, start, end)
        progress((completed += batch.length))
      }
    }
    await Promise.all(Array.from({ length: 4 }, worker))
    const actual = await this.repository.historicalMinuteCoverage(start, end)
    const confirmed: string[] = []
    const unresolved = stocks.flatMap((stock) => {
      const record = actual.get(stock.code)
      if (!record) return []
      if (record.complete >= record.expected) {
        confirmed.push(stock.code)
        return []
      }
      const message = `分钟行情覆盖 ${record.complete}/${record.expected} 个交易日`
      return [
        errors.find((error) => error.code === stock.code && !record.complete) ?? {
          code: stock.code,
          kind: 'minutes',
          message,
        },
      ]
    })
    await this.repository.saveCoverageBatch('minutes', confirmed, start, end)
    return unresolved
  }
  async marketHistory(
    kind: 'daily' | 'minutes',
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
    progress: (done: number) => void,
  ) {
    const dailyGaps = kind === 'daily' ? await this.repository.dailySupplementGaps(start, end) : null
    const covered = dailyGaps ? null : await this.repository.coverageCodes(kind, start, end)
    const missing = stocks.filter((stock) => dailyGaps ? dailyGaps.has(stock.code) : !covered!.has(stock.code))
    let completed = stocks.length - missing.length,
      offset = 0
    progress(completed)
    if (!missing.length) return []
    if (!this.baoAvailable) {
      const errors =
        kind === 'daily'
          ? await this.finishDailySupplement(missing, start, end, signal, [])
          : [{ code: 'ALL', kind, message: 'BaoStock 匿名访问受限，部分历史分钟待补齐' }]
      progress(stocks.length)
      return errors
    }
    const errors: { code: string; kind: string; message: string }[] = []
    const worker = async () => {
      while (offset < missing.length) {
        signal.throwIfAborted()
        if (!this.baoAvailable) return
        const batch = missing.slice(offset, (offset += 40))
        const values: DailyValuation[] = [],
          minutes: MinuteBar[] = [],
          success: string[] = []
        let index = 0
        try {
          await withBaoStock(async (query) => {
            for (; index < batch.length; index++) {
              signal.throwIfAborted()
              const stock = batch[index]
              const raw = await baoHistory(
                query,
                marketCode(stock.code),
                kind === 'daily'
                  ? 'date,close,preclose,volume,turn,tradestatus,peTTM,pbMRQ,psTTM,pcfNcfTTM,isST'
                  : 'date,time,close,volume,amount',
                start,
                end,
                kind === 'daily' ? 'd' : '5',
              )
              const rows =
                kind === 'daily'
                  ? raw.flatMap((row) => valuation(stock.code, row))
                  : this.minuteRows(stock.code, raw)
              if (!rows.length) {
                errors.push({
                  code: stock.code,
                  kind,
                  message: 'BaoStock 无有效记录',
                })
                continue
              }
              if (kind === 'daily') values.push(...(rows as DailyValuation[]))
              else minutes.push(...(rows as MinuteBar[]))
              success.push(stock.code)
            }
          })
        } catch (error) {
          signal.throwIfAborted()
          // Retry the unprocessed symbols using a fresh connection.
          for (const stock of batch.slice(index)) {
            signal.throwIfAborted()
            if (!this.baoAvailable) break
            try {
              const raw = await withBaoStock((query) =>
                baoHistory(
                  query,
                  marketCode(stock.code),
                  kind === 'daily'
                    ? 'date,close,preclose,volume,turn,tradestatus,peTTM,pbMRQ,psTTM,pcfNcfTTM,isST'
                    : 'date,time,close,volume,amount',
                  start,
                  end,
                  kind === 'daily' ? 'd' : '5',
                ),
              )
              const rows =
                kind === 'daily'
                  ? raw.flatMap((row) => valuation(stock.code, row))
                  : this.minuteRows(stock.code, raw)
              requireValue(rows.length, 'BaoStock 无有效记录', 502)
              if (kind === 'daily') values.push(...(rows as DailyValuation[]))
              else minutes.push(...(rows as MinuteBar[]))
              success.push(stock.code)
            } catch (cause) {
              signal.throwIfAborted()
              errors.push({
                code: stock.code,
                kind,
                message: cause instanceof Error ? cause.message : String(cause),
              })
            }
          }
        }
        signal.throwIfAborted()
        if (kind === 'daily') await this.repository.saveValuations(values)
        else await this.repository.saveHistoricalMinutes(minutes)
        await this.repository.saveCoverageBatch(kind, success, start, end)
        progress((completed += batch.length))
      }
    }
    await Promise.all(Array.from({ length: 3 }, worker))
    if (kind === 'daily') {
      const remaining = await this.finishDailySupplement(missing, start, end, signal, errors)
      progress(stocks.length)
      return remaining
    }
    if (!this.baoAvailable) {
      progress(stocks.length)
      errors.push({ code: 'ALL', kind, message: 'BaoStock 匿名访问受限，历史状态数据待数据源恢复后补齐' })
    }
    return errors
  }
  private async finishDailySupplement(
    stocks: StockMeta[], start: string, end: string, signal: AbortSignal,
    errors: { code: string; kind: string; message: string }[],
  ) {
    const statusGaps = await this.repository.statusHistoryGaps(start, end)
    if (stocks.some((stock) => statusGaps.has(stock.code)))
      await this.completeHistoricalStatus(stocks, start, end, signal)
    const remaining = await this.repository.dailySupplementGaps(start, end)
    const failures = new Map(errors.map((error) => [error.code, error]))
    return stocks.filter((stock) => remaining.has(stock.code)).map((stock) => ({
      code: stock.code,
      kind: 'daily',
      message: failures.get(stock.code)?.message ?? '历史风险警示状态或换手率待补齐',
    }))
  }
  private async completeHistoricalStatus(
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
  ) {
    const errors: { code: string; kind: string; message: string }[] = []
    try {
      await this.repository.applyStatusIntervals()
      const gaps = await this.repository.statusHistoryGaps(start, end)
      if (!stocks.some((stock) => gaps.has(stock.code))) return []
      const all = await this.repository.meta()
      const codes = new Set(all.map((stock) => stock.code))
      const aliases = await this.repository.instrumentAliases()
      for (const day of await this.repository.missingStatusDays(start, end)) {
        signal.throwIfAborted()
        try {
          await this.officialIndustryOn(day, codes, aliases, signal)
        } catch (error) {
          signal.throwIfAborted()
          this.db.logs.background('quant-sync', error, 'warn')
          break
        }
      }
      const unresolved = await this.repository.statusHistoryGaps(start, end)
      if (stocks.some((stock) => unresolved.has(stock.code) && stock.code.endsWith('.SZ')))
        await this.historicalSzStatus(all, start, end, signal)
      await this.historicalSinaStatus(stocks, start, end, signal)
    } catch (error) {
      signal.throwIfAborted()
      errors.push({
        code: 'ALL',
        kind: 'daily',
        message: error instanceof Error ? error.message : String(error),
      })
    }
    const missing = await this.repository.statusHistoryGaps(start, end)
    if (missing.size)
      errors.push({
        code: 'ALL',
        kind: 'daily',
        message: `${missing.size} 只股票部分历史风险警示状态待核实，BaoStock 匿名访问受限`,
      })
    return errors
  }
  private async historicalSinaStatus(stocks: StockMeta[], start: string, end: string, signal: AbortSignal) {
    const [gaps, reviewed] = await Promise.all([
      this.repository.statusHistoryGaps(start, end),
      this.repository.coverageCodes('sina-name-history-reviewed', start, end),
    ])
    const missing = stocks.filter(
      (stock) => gaps.has(stock.code) && !reviewed.has(stock.code) && !stock.code.endsWith('.SZ'),
    )
    let failures = 0
    for (let offset = 0; offset < missing.length; offset += 50) {
      const intervals: {
        code: string
        start: string
        finish: string
        name: string
        isSt: boolean
        source: string
      }[] = []
      const confirmed: string[] = []
      for (const stock of missing.slice(offset, offset + 50)) {
        signal.throwIfAborted()
        try {
          const history = await sinaNameHistory(stock.code, signal)
          confirmed.push(stock.code)
          failures = 0
          if (![stock.name, history.name, ...history.names].some(isRiskName))
            intervals.push({
              code: stock.code,
              start,
              finish: end,
              name: history.name,
              isSt: false,
              source: 'Sina security name history',
            })
        } catch (error) {
          signal.throwIfAborted()
          if (++failures >= 5) break
        }
        await new Promise((resolve) => setTimeout(resolve, 400))
      }
      await this.repository.saveStatusIntervals(intervals)
      await this.repository.saveCoverageBatch('sina-name-history-reviewed', confirmed, start, end)
      if (failures >= 5) break
    }
  }
  private async historicalSzStatus(stocks: StockMeta[], start: string, end: string, signal: AbortSignal) {
    if ((await this.repository.coverage('szse-name-history', 'all', start, end)).length) return
    const changes = new Map<string, { day: string; before: string; after: string }[]>()
    let lastDate = '9999-12-31'
    for (let page = 1; page <= 500; page++) {
      signal.throwIfAborted()
      const query = new URLSearchParams({
        SHOWTYPE: 'JSON',
        CATALOGID: 'SSGSGMXX',
        TABKEY: 'tab2',
        PAGENO: String(page),
      })
      const response = await json('https://www.szse.cn/api/report/ShowReport/data?' + query, {
        signal,
        headers: { Referer: 'https://www.szse.cn/www/market/stock/changename/index.html' },
      })
      const report = Array.isArray(response)
        ? response.find((item) => Array.isArray(item.data) && item.data.length)
        : null
      requireValue(report && report.data.length, '深交所历史名称变更报告缺失', 502)
      for (const row of report.data as Row[]) {
        const day = datePart(row.bgrq),
          code = String(row.zqdm ?? '') + '.SZ'
        requireValue(validDate(day) && day <= lastDate, '深交所历史名称变更排序异常', 502)
        lastDate = day
        if (day < start || !isAShare(code) || !row.bgqzqjc || !row.bghzqjc) continue
        const items = changes.get(code) ?? []
        items.push({ day, before: String(row.bgqzqjc), after: String(row.bghzqjc) })
        changes.set(code, items)
      }
      if (lastDate < start || page >= Number(report.metadata?.pagecount)) break
      await new Promise((resolve) => setTimeout(resolve, 120))
    }
    requireValue(lastDate <= start, '深交所历史名称变更起始日覆盖不足', 502)
    const intervals: { code: string; start: string; finish: string; name: string; isSt: boolean }[] = []
    const include = (code: string, first: string, last: string, name: string) => {
      if (first <= last && name.trim() && name !== code)
        intervals.push({
          code,
          start: first,
          finish: last,
          name,
          isSt: /^S?\*?ST/i.test(name.normalize('NFKC').replace(/\s/g, '')),
        })
    }
    for (const stock of stocks.filter((row) => row.code.endsWith('.SZ'))) {
      const events = (changes.get(stock.code) ?? []).slice().reverse()
      let first = start,
        name = events[0]?.before ?? stock.name
      for (const event of events) {
        const last = new Date(Date.parse(event.day) - 86400000).toISOString().slice(0, 10)
        include(stock.code, first, last < end ? last : end, name)
        first = event.day
        name = event.after
      }
      include(stock.code, first, end, name)
    }
    await this.repository.saveStatusIntervals(intervals)
    await this.repository.saveCoverage('szse-name-history', 'all', start, end)
  }
  async minutes(stock: StockMeta, start: string, end: string, signal: AbortSignal) {
    if (!stock.code.endsWith('.BJ') && Date.parse(date()) - Date.parse(start) <= 18 * 86400000) {
      try {
        const rows = await this.tencentMinutes(stock.code, start, end, signal)
        if (rows.length) return rows
      } catch (error) {
        signal.throwIfAborted()
      }
    }
    if (Date.parse(date()) - Date.parse(start) <= 35 * 86400000) {
      try {
        const rows = await this.sinaMinutes(stock.code, start, end, signal)
        if (rows.length) return rows
      } catch (error) {
        signal.throwIfAborted()
      }
    }
    if (Date.parse(end) - Date.parse(start) <= 30 * 86400000) {
      let cause: unknown
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const rows = await this.eastmoneyMinutes(stock.code, start, end, signal)
          if (rows.length) return rows
        } catch (error) {
          signal.throwIfAborted()
          cause = error
        }
      }
      if (!this.baoAvailable) {
        if (cause) throw cause
        requireValue(false, '东方财富分钟行情缺失', 502)
      }
    }
    const rows = await withBaoStock((query) =>
      baoHistory(query, marketCode(stock.code), 'date,time,close,volume,amount', start, end, '5'),
    )
    signal.throwIfAborted()
    return this.minuteRows(stock.code, rows)
  }
  async fillTailMinutes(
    candidates: TailMinuteCandidate[],
    signal: AbortSignal,
    progress: (attempted: number, filled: number) => void,
  ) {
    const byCode = new Map<string, TailMinuteCandidate[]>()
    for (const candidate of candidates) {
      const dates = byCode.get(candidate.code) ?? []
      dates.push(candidate)
      byCode.set(candidate.code, dates)
    }
    const requests = [...byCode.values()].flatMap((dates) => {
      const batches: TailMinuteCandidate[][] = []
      for (const candidate of dates.sort((a, b) => a.date.localeCompare(b.date))) {
        const batch = batches.at(-1)
        const withinRange = batch &&
          Date.parse(candidate.date) - Date.parse(batch[0].date) <= 50 * 86400000 &&
          Date.parse(candidate.date) - Date.parse(batch.at(-1)!.date) <= 18 * 86400000
        if (withinRange) batch.push(candidate)
        else batches.push([candidate])
      }
      return batches
    }).sort((a, b) => b.at(-1)!.date.localeCompare(a.at(-1)!.date))
    if (!candidates.length) return
    const baoRequests = requests.filter((request) => !request[0].code.endsWith('.BJ'))
    const beijingRequests = [...byCode.values()].filter((request) => request[0].code.endsWith('.BJ'))
    let offset = 0, attempted = 0, filled = 0, transportFailures = 0, consecutiveFailures = 0
    let paused: TailMinuteSourcePaused | undefined
    const pause = (error?: unknown) => {
      const code = (error as NodeJS.ErrnoException | undefined)?.code
      const transport = ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH'].includes(code ?? '') ||
        error instanceof Error && /timeout|connection closed/i.test(error.message)
      if (error) consecutiveFailures++
      if (transport) transportFailures++
      if (transportFailures >= 3 || consecutiveFailures >= 8) pauseBaoStock(Date.now() + jitter(300000))
      if (!this.baoAvailable) paused = new TailMinuteSourcePaused(baoStockPausedUntil())
      return !!paused
    }
    const validRows = (request: TailMinuteCandidate[], rows: MinuteBar[]) => {
      const days = minuteDays(rows)
      return request.flatMap((candidate) => {
        const bars = days.get(candidate.date) ?? []
        return completeClosingMinutes(bars, candidate.close, candidate.volume) ? bars : []
      })
    }
    const alternate = async (request: TailMinuteCandidate[], retryBao: boolean) => {
      const beijing = request[0].code.endsWith('.BJ')
      const code = request[0].code
      const sina = beijing
        ? await this.sinaMinutes(code, request[0].date, request.at(-1)!.date, signal).catch(() => [])
        : []
      const result = validRows(request, sina)
      const covered = new Set(result.map((row) => row.date))
      const groups: TailMinuteCandidate[][] = []
      for (const candidate of request.filter((row) => !covered.has(row.date))) {
        const group = groups.at(-1)
        if (group && Date.parse(candidate.date) - Date.parse(group[0].date) <= 28 * 86400000)
          group.push(candidate)
        else groups.push([candidate])
      }
      for (const group of groups) {
        signal.throwIfAborted()
        const { code, date: start } = group[0]
        const end = group.at(-1)!.date
        const rows = !beijing && (retryBao || Date.parse(date()) - Date.parse(start) <= 35 * 86400000)
          ? await this.minutes({ code, market: code.slice(-2), name: code }, start, end, signal).catch(() => [])
          : await this.eastmoneyMinutes(code, start, end, signal).catch(() => [])
        result.push(...validRows(group, rows))
      }
      signal.throwIfAborted()
      return result
    }
    const fillAlternate = async (requests: TailMinuteCandidate[][]) => {
      let alternateOffset = 0
      const alternateWorker = async () => {
        while (alternateOffset < requests.length) {
          signal.throwIfAborted()
          const request = requests[alternateOffset++]
          const rows = await alternate(request, false)
          await this.repository.saveHistoricalMinutes(rows)
          attempted += request.length
          filled += new Set(rows.map((row) => row.date)).size
          progress(attempted, filled)
        }
      }
      await Promise.all(Array.from({ length: 4 }, alternateWorker))
    }
    const worker = async () => {
      while (offset < baoRequests.length && !paused) {
        signal.throwIfAborted()
        const batch = baoRequests.slice(offset, offset += 20)
        let index = 0
        const saved: MinuteBar[] = []
        const process = async (
          request: TailMinuteCandidate[],
          query?: Parameters<Parameters<typeof withBaoStock>[0]>[0],
        ) => {
          signal.throwIfAborted()
          const { code, date: start } = request[0]
          const end = request.at(-1)!.date
          const rows = query
            ? this.minuteRows(code, await baoHistory(query, marketCode(code), 'date,time,close,volume,amount', start, end, '5'))
            : await alternate(request, true)
          if (query) {
            transportFailures = 0
            consecutiveFailures = 0
          }
          signal.throwIfAborted()
          const complete = validRows(request, rows)
          const missing = request.filter((candidate) => !complete.some((row) => row.date === candidate.date))
          const supplement = missing.length && query
            ? await alternate(missing, false)
            : []
          saved.push(...complete, ...supplement)
          attempted += request.length
          filled += new Set([...complete, ...supplement].map((row) => row.date)).size
        }
        while (index < batch.length && !paused) {
          try {
            await withBaoStock(async (query) => {
              for (; index < batch.length && !paused; index++) await process(batch[index], query)
            })
          } catch (error) {
            signal.throwIfAborted()
            if (!pause(error) && index < batch.length) await process(batch[index++])
          }
        }
        await this.repository.saveHistoricalMinutes(saved)
        progress(attempted, filled)
      }
    }
    if (baoRequests.length && pause()) {
      await fillAlternate(baoRequests.filter((request) =>
        Date.parse(date()) - Date.parse(request[0].date) <= 35 * 86400000,
      ))
    } else await Promise.all(Array.from({ length: 4 }, worker))
    const beforeBeijing = filled
    await fillAlternate(beijingRequests)
    const eastmoneyRetryAt = Number(this.db.read('quant-eastmoney-kline-paused')?.until ?? 0)
    if (filled - beforeBeijing < beijingRequests.reduce((count, request) => count + request.length, 0) &&
      eastmoneyRetryAt > Date.now()) {
      throw new TailMinuteSourcePaused(Math.min(paused?.retryAt ?? Infinity, eastmoneyRetryAt))
    }
    if (paused) throw paused
  }
  private minuteRows(code: string, rows: string[][]) {
    return rows.flatMap(([day, t, close, v, a]): MinuteBar[] => {
      const time = t?.slice(8, 10) + ':' + t?.slice(10, 12),
        price = Number(close),
        volume = Number(v)
      return validDate(day) && /^\d{2}:\d{2}$/.test(time) && price > 0 && volume >= 0
        ? [{ code, date: day, time, price, volume, amount: parseNumber(a) }]
        : []
    })
  }
  async financial(stock: StockMeta, signal: AbortSignal, start = date()) {
    const earliest = Math.max(1990, Number(start.slice(0, 4)) - 6) + '-01-01'
    const reports = await financialReports(this.market.fu, stock.code, date(), signal, true, earliest)
    const byPeriod = new Map(
      reports
        .filter((r) => validDate(r.disclosed) && r.disclosed >= r.periodEnd)
        .map((r) => [r.periodEnd, r]),
    )
    const rows = [...byPeriod.values()].map((r) => {
      const get = (label: string) => r.values[label] ?? null
      const prior = byPeriod.get(offsetFinancialPeriod(r.periodEnd, -4))
      const revenue = get('营业收入'),
        profit = get('归母净利润'),
        cost = get('营业成本'),
        equity = get('所有者权益合计'),
        assets = get('资产总计')
      const priorRevenue = prior?.values['营业收入'] ?? null,
        priorProfit = prior?.values['归母净利润'] ?? null
      const comparable = prior && prior.disclosed <= r.disclosed
      const equityPrior = comparable ? (prior?.values['所有者权益合计'] ?? null) : null
      const previousAnnual = byPeriod.get(String(Number(r.periodEnd.slice(0, 4)) - 1) + '-12-31')
      const previousAnnualProfit = previousAnnual?.values['归母净利润'] ?? null,
        previousAnnualRevenue = previousAnnual?.values['营业收入'] ?? null
      const annualAvailable = previousAnnual && previousAnnual.disclosed <= r.disclosed
      const annual = r.periodEnd.endsWith('12-31')
        ? profit
        : annualAvailable &&
            comparable &&
            profit != null &&
            previousAnnualProfit != null &&
            priorProfit != null
          ? profit + previousAnnualProfit - priorProfit
          : null
      const annualRevenue = r.periodEnd.endsWith('12-31')
        ? revenue
        : annualAvailable &&
            comparable &&
            revenue != null &&
            previousAnnualRevenue != null &&
            priorRevenue != null
          ? revenue + previousAnnualRevenue - priorRevenue
          : null
      const values: FactorValues = {
        cumulativeProfit: profit,
        cumulativeRevenue: revenue,
        equity,
        ttmProfit: annual,
        ttmRevenue: annualRevenue,
        roe:
          equity != null && equity > 0 && equityPrior != null && equity + equityPrior > 0
            ? ratio(annual, (equity + equityPrior) / 2)
            : null,
        grossMargin: ratio(revenue != null && cost != null ? revenue - cost : null, revenue),
        netMargin: ratio(profit, revenue),
        debtRatio: ratio(get('负债合计'), assets),
        revenueGrowth:
          comparable && revenue != null && priorRevenue
            ? ((revenue - priorRevenue) / Math.abs(priorRevenue)) * 100
            : null,
        profitGrowth:
          comparable && profit != null && priorProfit
            ? ((profit - priorProfit) / Math.abs(priorProfit)) * 100
            : null,
      }
      return { period: r.periodEnd, disclosed: r.disclosed, values }
    })
    await this.repository.saveFundamentals(stock.code, rows)
    const dividends = (await this.stockCorporateActions(stock.code)).filter((action) => action.dividend > 0)
    await this.repository.saveDividends(
      stock.code,
      dividends.map(({ day, dividend }) => ({ day, dividend })),
    )
  }
  async marketFinancial(
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
    progress: (done: number, total: number) => void,
  ) {
    const universe = new Set(stocks.map((stock) => stock.code))
    const periods = quarterlyPeriods(offsetFinancialPeriod(start.slice(0, 4) + '-12-31', -24), end)
    const errors: { code: string; kind: string; message: string }[] = []
    let done = 0
    for (const period of periods) {
      signal.throwIfAborted()
      try {
        if (!(await this.repository.coverage('financial-quarter', 'all', period, period)).length) {
          const query = (field: string) => ({
            filter: `(${field}='${period}')`,
            sortColumns: field + ',SECUCODE',
            sortTypes: '1,1',
            pageSize: 500,
          })
          const reports = await Promise.allSettled([
            this.marketReport('RPT_LICO_FN_CPD', query('REPORTDATE'), signal),
            this.marketReport('RPT_DMSK_FN_INCOME', query('REPORT_DATE'), signal),
            this.marketReport('RPT_DMSK_FN_BALANCE', query('REPORT_DATE'), signal),
          ])
          signal.throwIfAborted()
          const failed = reports.find(result => result.status === 'rejected')
          if (reports.every(result => result.status === 'rejected') && failed) throw failed.reason
          const [earnings, income, balance] = reports.map(result => result.status === 'fulfilled' ? result.value : [])
          const byCode = (rows: Row[]) =>
            new Map(rows.filter((row) => universe.has(row.SECUCODE)).map((row) => [row.SECUCODE, row]))
          const incomes = byCode(income),
            balances = byCode(balance),
            summaries = byCode(earnings)
          const codes = new Set([...summaries.keys(), ...incomes.keys(), ...balances.keys()])
          const rows = [...codes].flatMap((code) => {
            const summary = summaries.get(code) ?? {},
              profitReport = incomes.get(code) ?? {},
              assetsReport = balances.get(code) ?? {}
            const disclosed = [summary, profitReport, assetsReport]
              .map((row) => datePart(row.NOTICE_DATE))
              .filter((day) => validDate(day) && day >= period)
              .sort()
              .at(-1)
            if (!disclosed) return []
            const revenue = parseNumber(profitReport.TOTAL_OPERATE_INCOME ?? summary.TOTAL_OPERATE_INCOME)
            const profit = parseNumber(profitReport.PARENT_NETPROFIT ?? summary.PARENT_NETPROFIT)
            const cost = parseNumber(profitReport.OPERATE_COST)
            const assets = parseNumber(assetsReport.TOTAL_ASSETS),
              debt = parseNumber(assetsReport.TOTAL_LIABILITIES)
            const values: FactorValues = {
              cumulativeProfit: profit,
              cumulativeRevenue: revenue,
              equity: assets != null && debt != null ? assets - debt : null,
              ttmProfit: period.endsWith('12-31') ? profit : null,
              ttmRevenue: period.endsWith('12-31') ? revenue : null,
              roe: parseNumber(summary.WEIGHTAVG_ROE),
              grossMargin:
                parseNumber(summary.XSMLL) ??
                ratio(revenue != null && cost != null ? revenue - cost : null, revenue),
              netMargin: ratio(profit, revenue),
              debtRatio: ratio(debt, assets),
              revenueGrowth: parseNumber(summary.YSTZ),
              profitGrowth: parseNumber(summary.SJLTZ),
            }
            return [{ code, period, disclosed, values }]
          })
          requireValue(rows.length > 0, '全市场财务报表无有效记录', 502)
          await this.repository.saveMarketFundamentals(rows, 'preferIncoming')
          if (failed) throw failed.reason
          await this.repository.saveCoverage('financial-quarter', 'all', period, period)
        }
      } catch (error) {
        signal.throwIfAborted()
        errors.push({
          code: period,
          kind: 'financial',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      try {
        if (!(await this.repository.coverage('cashflow-quarter', 'all', period, period)).length) {
          const cashReports = await this.marketReport(
            'RPT_DMSK_FN_CASHFLOW',
            {
              filter: `(REPORT_DATE='${period}')`,
              sortColumns: 'REPORT_DATE,SECUCODE',
              sortTypes: '1,1',
              columns: 'SECUCODE,REPORT_DATE,NOTICE_DATE,CCE_ADD',
              pageSize: 500,
            },
            signal,
          )
          const byCode = new Map(
            cashReports.flatMap((row) => {
              const code = row.SECUCODE,
                disclosed = datePart(row.NOTICE_DATE)
              return universe.has(code) && validDate(disclosed) && disclosed >= period
                ? [[code, { code, period, disclosed, netCash: parseNumber(row.CCE_ADD) }] as const]
                : []
            }),
          )
          requireValue(byCode.size, '全市场现金流量表缺失', 502)
          await this.repository.saveCashflows([...byCode.values()])
          await this.repository.saveCoverage('cashflow-quarter', 'all', period, period)
        }
      } catch (error) {
        signal.throwIfAborted()
        errors.push({
          code: period,
          kind: 'financial',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      progress(++done, periods.length)
    }
    const missingFinancial = await this.repository.financialHistoryGaps(start, end)
    const missingStocks = stocks.filter((stock) => missingFinancial.has(stock.code))
    for (const stock of missingStocks) {
      signal.throwIfAborted()
      try {
        const history = await sinaFinancialHistory(stock.code, periods[0] ?? start, end, signal)
        await this.repository.saveMarketFundamentals(history.fundamentals, true)
        await this.repository.saveCashflows(history.cashflows, true)
        requireValue(history.fundamentals.length && history.cashflows.some(row => row.netCash != null), '新浪历史财报仍有缺失，待补齐', 502)
      } catch (error) {
        signal.throwIfAborted()
        errors.push({
          code: stock.code,
          kind: 'financial',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      progress(++done, periods.length + missingStocks.length)
      await new Promise((resolve) => setTimeout(resolve, 400))
    }
    const remaining = missingStocks.length ? await this.repository.financialHistoryGaps(start, end) : new Set<string>()
    const failed = new Set(errors.map(error => error.code))
    for (const stock of missingStocks) {
      if (!remaining.has(stock.code)) await this.repository.saveCoverage('sina-financial-history', stock.code, start, end)
      else if (!failed.has(stock.code)) errors.push({ code: stock.code, kind: 'financial', message: '历史财报待补齐' })
    }
    await this.repository.recalculateFinancials()
    await this.repository.recalculateCashflows()
    await this.repository.reconstructCapitalValuations(
      missingStocks.map((stock) => stock.code),
      start,
      end,
    )
    return errors
  }

  async marketHolders(
    stocks: StockMeta[],
    start: string,
    end: string,
    signal: AbortSignal,
    progress: (done: number, total: number) => void,
  ) {
    const universe = new Map(stocks.map((stock) => [stock.code, stock]))
    const periods = quarterlyPeriods(start, end)
    const errors: { code: string; kind: string; message: string }[] = []
    let done = 0
    for (const period of periods) {
      signal.throwIfAborted()
      try {
        if (!(await this.repository.coverage('holders-quarter', 'all', period, period)).length) {
          const common = {
            filter: `(END_DATE='${period}')`,
            source: 'HSF10',
            client: 'PC',
          }
          const [owners, counts] = await Promise.all([
            this.marketReport(
              'RPT_F10_EH_FREEHOLDERS',
              {
                ...common,
                sortColumns: 'SECUCODE,HOLDER_RANK',
                sortTypes: '1,1',
                pageSize: 2500,
              },
              signal,
            ),
            this.marketReport(
              'RPT_HOLDERNUM_DET',
              {
                ...common,
                sortColumns: 'SECUCODE',
                sortTypes: '1',
                pageSize: 500,
              },
              signal,
            ),
          ])
          const records = owners.flatMap((row): HolderRecord[] => {
            const code = row.SECUCODE,
              stock = universe.get(code),
              holder = String(row.HOLDER_NAME ?? '').trim(),
              disclosed = datePart(row.NOTICE_DATE)
            if (!stock || !holder || !validDate(disclosed) || disclosed < period) return []
            const delta = parseNumber(row.HOLD_NUM_CHANGE),
              raw = String(row.HOLD_NUM_CHANGE ?? '')
            const status = /新进|新增/.test(raw)
              ? 'new'
              : /不变/.test(raw) || delta === 0
                ? 'unchanged'
                : delta == null
                  ? 'unknown'
                  : delta > 0
                    ? 'increase'
                    : 'decrease'
            const cap = parseNumber(row.HOLDER_MARKET_CAP)
            return [
              {
                code,
                name: stock.name,
                holder,
                period,
                disclosed,
                type: holderType(holder, row.HOLDER_TYPE ?? ''),
                longTermCategory: longTermHolderCategory(holder, row.HOLDER_TYPE ?? ''),
                shares: parseNumber(row.HOLD_NUM),
                ratio: parseNumber(row.FREE_HOLDNUM_RATIO),
                marketValue: cap == null ? null : cap / 1e8,
                change: delta,
                rank: parseNumber(row.HOLDER_RANK),
                status,
              },
            ]
          })
          requireValue(records.length > 0, '全市场十大流通股东缺失', 502)
          await this.repository.saveMarketOwners(records, period)
          const uniqueCounts = new Map(
            counts.flatMap((row) => {
              const code = row.SECUCODE,
                disclosed = datePart(row.HOLD_NOTICE_DATE),
                holderCount = parseNumber(row.HOLDER_NUM)
              return universe.has(code) && validDate(disclosed) && disclosed >= period && holderCount != null
                ? [
                    [
                      code,
                      {
                        code,
                        period,
                        disclosed,
                        holderCount,
                        holderCountChange: parseNumber(row.HOLDER_NUM_RATIO),
                      },
                    ] as const,
                  ]
                : []
            }),
          )
          await this.repository.saveMarketCounts([...uniqueCounts.values()])
          await this.repository.saveCoverage('holders-quarter', 'all', period, period)
        }
        const next = offsetFinancialPeriod(period, 1)
        if ((await this.repository.coverage('holders-quarter', 'all', next, next)).length)
          await this.repository.saveOwnerExits(period, next)
      } catch (error) {
        signal.throwIfAborted()
        errors.push({
          code: period,
          kind: 'holders',
          message: error instanceof Error ? error.message : String(error),
        })
      }
      progress(++done, periods.length)
    }
    return errors
  }
  async holders(stock: StockMeta, start: string, end: string, signal: AbortSignal) {
    const dates = await disclosureDates(stock.code, signal)
    const periods = [...dates.keys()].filter((day) => day >= start && day <= end).sort()
    let previous: HolderRecord[] | undefined
    let previousPeriod = ''
    for (const period of periods) {
      signal.throwIfAborted()
      if (previousPeriod !== offsetFinancialPeriod(period, -1)) previous = undefined
      previousPeriod = period
      const records = await freeShareholdersAt(stock.code, period)
      // A missing list is an upstream coverage gap, not an empty portfolio.
      if (!records.length) {
        previous = undefined
        continue
      }
      const disclosed = dates.get(period)!
      const prior = new Map(
        previous?.filter((row) => row.status !== 'exit').map((row) => [row.holder, row]) ?? [],
      )
      const daily = (await this.repository.daily(stock.code, '1900-01-01', period)).at(-1)
      const rows = records.map((r): HolderRecord => {
        const shares = parseNumber(r.hold_num),
          holder = r.holder_name.trim(),
          before = prior.get(holder)
        const delta = shares == null || !previous ? null : shares - (before?.shares ?? 0)
        const status = !previous
          ? 'unknown'
          : !before
            ? 'new'
            : delta == null
              ? 'unknown'
              : delta > 0
                ? 'increase'
                : delta < 0
                  ? 'decrease'
                  : 'unchanged'
        return {
          code: stock.code,
          name: stock.name,
          holder,
          type: holderType(holder, r.holder_type ?? ''),
          longTermCategory: longTermHolderCategory(holder, r.holder_type ?? ''),
          period,
          disclosed: validDate(r.disclosed) && r.disclosed >= period ? r.disclosed : disclosed,
          shares,
          ratio: parseNumber(r.free_holdnum_ratio),
          marketValue: shares != null && daily ? (shares * daily.close) / 1e8 : null,
          change: delta,
          rank: parseNumber(r.rank),
          status,
        }
      })
      const current = new Set(rows.map((r) => r.holder))
      for (const row of prior.values())
        if (!current.has(row.holder))
          rows.push({
            ...row,
            period,
            disclosed,
            shares: null,
            ratio: null,
            marketValue: null,
            change: null,
            rank: null,
            status: 'exit',
          })
      await this.repository.saveOwners(stock.code, period, disclosed, rows)
      previous = rows
    }
    const counts = await this.report(
      'RPT_HOLDERNUM_DET',
      {
        filter: '(SECURITY_CODE="' + stock.code.slice(0, 6) + '")',
        sortColumns: 'END_DATE',
        pageSize: 100,
      },
      signal,
    )
    await this.repository.saveCounts(
      stock.code,
      counts.flatMap((r) => {
        const period = String(r.END_DATE ?? '').slice(0, 10),
          disclosed = String(r.HOLD_NOTICE_DATE ?? r.NOTICE_DATE ?? '').slice(0, 10),
          holderCount = parseNumber(r.HOLDER_NUM)
        return validDate(period) && validDate(disclosed) && disclosed >= period && holderCount != null
          ? [
              {
                period,
                disclosed,
                holderCount,
                holderCountChange: parseNumber(r.HOLDER_NUM_RATIO),
              },
            ]
          : []
      }),
    )
  }
  async benchmark(code: string, start: string, end: string, signal = AbortSignal.timeout(120000)) {
    if (!this.configured) return
    const expected = await this.repository.days(start, end)
    const existing = await this.repository.benchmark(code, start, end)
    const saved = new Set(existing.map((row) => row.date))
    if (expected.length && expected.every((row) => saved.has(row.date))) return
    let rows: { date: string; close: number }[] = []
    if (Date.parse(end) - Date.parse(start) <= 370 * 86400000) {
      try {
        const result = await this.market.fu.get(
          'a-share-index/prices/historical-batch?thscodes=' +
            code +
            '&interval=1d&start=' +
            milliseconds(start) +
            '&end=' +
            milliseconds(end, true),
        )
        rows = (result.item.find((row) => row.thscode === code)?.item ?? []).flatMap((r: Row) =>
          r.close_price > 0 ? [{ date: date(r.date_ms), close: Number(r.close_price) }] : [],
        )
      } catch {
        // Tencent's segmented index history is the fallback for longer periods and provider errors.
      }
    }
    const available = new Set([...saved, ...rows.map((row) => row.date)])
    if (!rows.length || expected.some((row) => !available.has(row.date))) {
      const data = await this.tencentDailyRows(code, start, end, 'none', signal)
      rows.push(
        ...data.flatMap((row) =>
          validDate(row[0]) && Number(row[2]) > 0 ? [{ date: row[0], close: Number(row[2]) }] : [],
        ),
      )
    }
    requireValue(rows.length, '基准指数历史行情缺失', 502)
    await this.repository.saveBenchmark(code, [...new Map(rows.map((row) => [row.date, row])).values()])
    const finalDates = new Set([...saved, ...rows.map((row) => row.date)])
    requireValue(!expected.some((row) => !finalDates.has(row.date)), '基准指数存在缺失交易日', 502)
  }
  async snapshot() {
    const data = await this.market.fu.stocks()
    const time = stamp(data.timestamp)
    const closed = time.slice(11, 16) >= '15:00' && data.timestamp <= Date.now()
    requireValue(
      time.startsWith(date()) && (closed || Math.abs(Date.now() - data.timestamp) < 10 * 60 * 1000),
      '行情未更新至当前交易时段',
      502,
    )
    return { time, rows: data.item }
  }
  async intraday(code: string, day: string, time: string) {
    const sina = () => this.sinaMinutes(code, day, day, AbortSignal.timeout(8000))
    const eastmoney = () => this.eastmoneyMinutes(code, day, day, AbortSignal.timeout(8000))
    const tencent = async () => {
      const result = await intraday(code)
      if (result.date !== day) return []
      return result.points.flatMap((point): MinuteBar[] => point.volume == null ? [] : [{
        code,
        date: day,
        time: point.time,
        price: point.price,
        volume: point.volume,
        amount: null,
      }])
    }
    const providers = code.endsWith('.BJ') ? [sina, eastmoney, tencent] : [eastmoney, tencent, sina]
    const asMinute = (value: string) => Number(value.slice(0, 2)) * 60 + Number(value.slice(3, 5))
    for (const provider of providers) {
      try {
        const rows = (await provider()).filter((row) => row.time <= time)
        if (rows.length && rows[0].time <= '09:35' && asMinute(time) - asMinute(rows.at(-1)!.time) < 5)
          return rows
      } catch {}
    }
    return []
  }
  stockNews(code: string) {
    return news(code, 10)
  }
  insights() {
    return this.market.insights()
  }
  calendar() {
    return this.market.calendar().finally(() => { this.baoAvailable })
  }
  async auction(codes: string[]) {
    const rows: Row[] = []
    for (let i = 0; i < codes.length; i += 100) {
      const result = await this.market.fu.get(
        'a-share/auction/snapshot?stage=final&thscodes=' + codes.slice(i, i + 100).join(','),
      )
      rows.push(...result.item)
    }
    return rows
  }
}
