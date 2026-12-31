import { DuckDBInstance, listValue, type DuckDBConnection, type DuckDBValue } from '@duckdb/node-api'
import { join } from 'node:path'
import type {
  DailyBar,
  FactorRow,
  FactorValues,
  BacktestResult,
  HolderRecord,
  MinuteBar,
  StockMeta,
  TailResult,
  TailConfig,
  TailMarketScope,
} from '../../shared/quant.js'
import { dailyFactorCacheVersion, dailyFactors, sessionFactors } from './factors.js'
import { factors, percentileKey, percentileYears, percentileMetrics, percentileFactorKeys, tailMarketIncludes, tailMarketPattern } from '../../shared/quant.js'
import { yearsBefore } from '../../shared/technical.js'
import { date, type Row } from '../core.js'
import { offsetFinancialPeriod } from '../../shared/financialPeriods.js'

// Only these fields can bypass the rolling technical cache. Financial joins still use the signal date.
const sessionKeys = new Set([
  'close', 'open', 'high', 'low', 'changePct', 'openPct', 'amplitude', 'volume', 'amount', 'turnoverRate',
  ...factors.filter((factor) => ['basic', 'valuation', 'financial', 'holders'].includes(factor.category))
    .map((factor) => factor.key),
])

const ddl = `
CREATE TABLE IF NOT EXISTS instruments(code VARCHAR PRIMARY KEY,name VARCHAR,market VARCHAR,listed VARCHAR,delisted VARCHAR);
CREATE TABLE IF NOT EXISTS instrument_aliases(alias VARCHAR PRIMARY KEY,code VARCHAR);
CREATE TABLE IF NOT EXISTS classifications(code VARCHAR,day VARCHAR,industry VARCHAR,concept VARCHAR,PRIMARY KEY(code,day));
ALTER TABLE classifications ADD COLUMN IF NOT EXISTS ownershipNature VARCHAR;
CREATE TABLE IF NOT EXISTS historical_industries(code VARCHAR,day VARCHAR,industry VARCHAR,validUntil VARCHAR,source VARCHAR,PRIMARY KEY(code,day));
ALTER TABLE historical_industries ADD COLUMN IF NOT EXISTS validUntil VARCHAR;
ALTER TABLE historical_industries ADD COLUMN IF NOT EXISTS source VARCHAR;
CREATE TABLE IF NOT EXISTS daily(code VARCHAR, date VARCHAR, open DOUBLE, high DOUBLE, low DOUBLE, close DOUBLE, adjusted DOUBLE, prevClose DOUBLE,
  volume DOUBLE, amount DOUBLE, turnoverRate DOUBLE, pe DOUBLE, pb DOUBLE, ps DOUBLE, pcf DOUBLE, floatCap DOUBLE, marketCap DOUBLE, isSt BOOLEAN, tradable BOOLEAN, source VARCHAR, factors VARCHAR, PRIMARY KEY(code,date));
CREATE INDEX IF NOT EXISTS daily_date ON daily(date);
CREATE TABLE IF NOT EXISTS minutes(code VARCHAR,date VARCHAR,time VARCHAR,price DOUBLE,volume DOUBLE,amount DOUBLE,PRIMARY KEY(code,date,time));
CREATE INDEX IF NOT EXISTS minutes_date ON minutes(date);
CREATE TABLE IF NOT EXISTS minute_session_checks(code VARCHAR,date VARCHAR,first VARCHAR,last VARCHAR,volume DOUBLE,source VARCHAR,PRIMARY KEY(code,date));
CREATE TABLE IF NOT EXISTS fundamentals(code VARCHAR,period VARCHAR,disclosed VARCHAR,values VARCHAR,PRIMARY KEY(code,period,disclosed));
CREATE TABLE IF NOT EXISTS cashflows(code VARCHAR,period VARCHAR,disclosed VARCHAR,netCash DOUBLE,ttm DOUBLE,PRIMARY KEY(code,period,disclosed));
CREATE TABLE IF NOT EXISTS capital_history(code VARCHAR,day VARCHAR,disclosed VARCHAR,totalShares DOUBLE,floatShares DOUBLE,PRIMARY KEY(code,day,disclosed));
CREATE TABLE IF NOT EXISTS stock_name_intervals(code VARCHAR,start VARCHAR,finish VARCHAR,name VARCHAR,isSt BOOLEAN,PRIMARY KEY(code,start,finish));
ALTER TABLE stock_name_intervals ADD COLUMN IF NOT EXISTS source VARCHAR;
CREATE TABLE IF NOT EXISTS dividends(code VARCHAR,day VARCHAR,dividend DOUBLE,PRIMARY KEY(code,day));
CREATE TABLE IF NOT EXISTS corporate_actions(code VARCHAR,day VARCHAR,dividend DOUBLE,bonus DOUBLE,allotment DOUBLE,allotmentCash DOUBLE,PRIMARY KEY(code,day));
CREATE TABLE IF NOT EXISTS owners(code VARCHAR,name VARCHAR,holder VARCHAR,type VARCHAR,period VARCHAR,disclosed VARCHAR,shares DOUBLE,ratio DOUBLE,marketValue DOUBLE,change DOUBLE,rank DOUBLE,status VARCHAR,PRIMARY KEY(code,holder,period));
ALTER TABLE owners ADD COLUMN IF NOT EXISTS longTermCategory VARCHAR;
CREATE TABLE IF NOT EXISTS owner_periods(code VARCHAR,period VARCHAR,disclosed VARCHAR,PRIMARY KEY(code,period));
CREATE TABLE IF NOT EXISTS owner_counts(code VARCHAR,period VARCHAR,disclosed VARCHAR,holderCount DOUBLE,holderCountChange DOUBLE,PRIMARY KEY(code,period));
CREATE TABLE IF NOT EXISTS tail_results(date VARCHAR,time VARCHAR,final BOOLEAN,payload VARCHAR,PRIMARY KEY(date,time,final));
CREATE TABLE IF NOT EXISTS tail_intraday(code VARCHAR,date VARCHAR,runTime VARCHAR,time VARCHAR,price DOUBLE,volume DOUBLE,amount DOUBLE,PRIMARY KEY(code,date,runTime,time));
CREATE TABLE IF NOT EXISTS backtest_results(id BIGINT PRIMARY KEY,payload VARCHAR);
CREATE TABLE IF NOT EXISTS benchmarks(code VARCHAR,date VARCHAR,close DOUBLE,PRIMARY KEY(code,date));
CREATE TABLE IF NOT EXISTS sync_coverage(kind VARCHAR,code VARCHAR,start VARCHAR,finish VARCHAR,PRIMARY KEY(kind,code,start,finish));
`
const columns = [
  'code',
  'date',
  'open',
  'high',
  'low',
  'close',
  'adjusted',
  'prevClose',
  'volume',
  'amount',
  'turnoverRate',
  'pe',
  'pb',
  'ps',
  'pcf',
  'floatCap',
  'marketCap',
  'isSt',
  'tradable',
  'source',
] as const
const ownerColumns = [
  'code',
  'name',
  'holder',
  'type',
  'period',
  'disclosed',
  'shares',
  'ratio',
  'marketValue',
  'change',
  'rank',
  'status',
  'longTermCategory',
] as const
const valuationColumns = [
  'code',
  'date',
  'close',
  'prevClose',
  'turnoverRate',
  'pe',
  'pb',
  'ps',
  'pcf',
  'floatCap',
  'marketCap',
  'isSt',
  'tradable',
] as const
export type DailyValuation = Omit<Pick<DailyBar, (typeof valuationColumns)[number]>, 'tradable'> & {
  tradable: boolean | null
}
export interface TailMinuteCandidate {
  code: string
  date: string
  close: number
  volume: number
}
export interface HistoricalTailCandidate extends TailMinuteCandidate {
  floatCap: number
  changePct: number
  openPct: number
  ma5: number
  ma10: number
  ma20: number
  previousDates: string[]
  previousCloses: number[]
  previousVolumes: number[]
}
export interface CapitalHistory {
  code: string
  day: string
  disclosed: string
  totalShares: number
  floatShares: number
}
export type CorporateAction = {
  code: string
  day: string
  dividend: number
  bonus: number | null
  allotment: number | null
  allotmentCash: number | null
}
type FundamentalRow = {
  code: string
  period: string
  disclosed: string
  values: FactorValues
}
type CountRow = {
  code: string
  period: string
  disclosed: string
  holderCount: number
  holderCountChange: number | null
}
export class QuantRepository {
  private db?: DuckDBInstance
  private connection?: DuckDBConnection
  private pending?: Promise<DuckDBConnection>
  private queue: Promise<unknown> = Promise.resolve()
  constructor(private dir: string) {}
  private connect() {
    return (this.pending ??= (async () => {
      this.db = await DuckDBInstance.create(join(this.dir, 'quant.duckdb'), {
        threads: '2',
      })
      this.connection = await this.db.connect()
      await this.connection.run(ddl)
      await this.connection
        .run(`UPDATE owners SET type='national' WHERE type<>'national' AND regexp_matches(holder,'社会保障基金|中华人民共和国财政部');
        UPDATE owners SET type='foreign' WHERE type<>'foreign' AND regexp_matches(holder,'(?i)HKSCC|HONG KONG SECURITIES CLEARING|香港中央結算');
        UPDATE owners SET longTermCategory=CASE
          WHEN regexp_matches(holder,'养老保险|养老金') THEN 'pension'
          WHEN regexp_matches(holder,'社保|社会保障基金') THEN 'socialSecurity'
          WHEN type='insurance' THEN 'insurance'
          WHEN regexp_matches(holder,'(?i)QFII|UBS|MORGAN STANLEY|高盛|摩根士丹利|阿布达比') THEN 'qfii'
          WHEN regexp_matches(holder,'证券股份有限公司|证券有限责任公司|证券资产管理') THEN 'broker'
          ELSE NULL END WHERE longTermCategory IS NULL
          AND (type='insurance' OR regexp_matches(holder,'(?i)养老保险|养老金|社保|社会保障基金|QFII|UBS|MORGAN STANLEY|高盛|摩根士丹利|阿布达比|证券股份有限公司|证券有限责任公司|证券资产管理'));`)
      return this.connection
    })())
  }
  private execute<T>(work: (connection: DuckDBConnection) => Promise<T>) {
    const operation = this.queue.then(async () => work(await this.connect()))
    this.queue = operation.catch(() => undefined)
    return operation
  }
  read<T extends Row = Row>(sql: string, values: DuckDBValue[] = []) {
    return this.execute(
      async (connection) => (await connection.runAndReadAll(sql, values)).getRowObjectsJS() as unknown as T[],
    )
  }
  run(sql: string, values: DuckDBValue[] = []) {
    return this.execute((connection) => connection.run(sql, values))
  }
  async close() {
    await this.queue
    this.connection?.closeSync()
    this.db?.closeSync()
  }
  private write(table: string, fields: readonly string[], rows: DuckDBValue[][], update?: string) {
    if (!rows.length) return Promise.resolve()
    return this.execute(async (connection) => {
      await connection.run('BEGIN TRANSACTION')
      try {
        await connection.run(`CREATE TEMP TABLE staging AS SELECT ${fields.join(',')} FROM ${table} LIMIT 0`)
        const appender = await connection.createAppender('staging', 'main', 'temp')
        try {
          for (const row of rows) {
            for (const value of row) appender.appendValue(value)
            appender.endRow()
          }
          appender.flushSync()
        } finally {
          appender.closeSync()
        }
        await connection.run(
          update ?? `INSERT OR REPLACE INTO ${table} (${fields.join(',')}) SELECT * FROM staging`,
        )
        await connection.run('DROP TABLE staging')
        await connection.run('COMMIT')
      } catch (error) {
        await connection.run('ROLLBACK')
        throw error
      }
    })
  }
  async saveMeta(items: StockMeta[], day: string) {
    await this.write(
      'instruments',
      ['code', 'name', 'market', 'listed', 'delisted'],
      items.map((r) => [r.code, r.name, r.market, r.listed ?? null, r.delisted ?? null]),
    )
    await this.write(
      'classifications',
      ['code', 'day', 'industry', 'concept', 'ownershipNature'],
      items.map((r) => [r.code, day, r.industry ?? null, r.concept ?? null, r.ownershipNature ?? null]),
      'INSERT INTO classifications (code,day,industry,concept,ownershipNature) SELECT * FROM staging ON CONFLICT(code,day) DO UPDATE SET industry=excluded.industry,concept=excluded.concept,ownershipNature=coalesce(excluded.ownershipNature,classifications.ownershipNature)',
    )
  }
  saveHistoricalIndustries(
    rows: {
      code: string
      day: string
      industry: string
      validUntil?: string
      source?: string
    }[],
  ) {
    return this.write(
      'historical_industries',
      ['code', 'day', 'industry', 'validUntil', 'source'],
      rows.map((row) => [row.code, row.day, row.industry, row.validUntil ?? null, row.source ?? 'BaoStock']),
    )
  }
  async historicalIndustryGaps(start: string, end: string) {
    return (
      await this.read<{ sessions: number; stocks: number }>(
        `SELECT count(*)::DOUBLE sessions,count(DISTINCT d.code)::DOUBLE stocks FROM daily d
      WHERE d.tradable AND d.date BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM historical_industries h
        WHERE h.code=d.code AND h.day<=d.date AND (h.validUntil IS NULL OR h.validUntil>=d.date))`,
        [start, end],
      )
    )[0]
  }
  async missingHistoricalIndustryDays(start: string, end: string) {
    return (await this.read<{ date: string }>(
      `SELECT DISTINCT d.date FROM daily d WHERE d.tradable AND d.date BETWEEN ? AND ?
      AND (ends_with(d.code,'.SH') OR ends_with(d.code,'.SZ'))
      AND NOT EXISTS(SELECT 1 FROM historical_industries h WHERE h.code=d.code AND h.day<=d.date
        AND (h.validUntil IS NULL OR h.validUntil>=d.date)) ORDER BY d.date DESC`, [start, end],
    )).map((row) => row.date)
  }
  fillHistoricalIndustryGaps(rows: { code: string; day: string; industry: string; validUntil: string; source: string }[]) {
    return this.write(
      'historical_industries',
      ['code', 'day', 'industry', 'validUntil', 'source'],
      rows.map((row) => [row.code, row.day, row.industry, row.validUntil, row.source]),
      `INSERT INTO historical_industries (code,day,industry,validUntil,source)
      SELECT d.code,d.date,s.industry,d.date,s.source FROM daily d JOIN staging s
        ON d.code=s.code AND d.date BETWEEN s.day AND s.validUntil
      WHERE d.tradable AND NOT EXISTS(SELECT 1 FROM historical_industries h WHERE h.code=d.code AND h.day<=d.date
        AND (h.validUntil IS NULL OR h.validUntil>=d.date))
      QUALIFY row_number() OVER(PARTITION BY d.code,d.date ORDER BY s.day DESC)=1`,
    )
  }
  fillDelistingIndustryGaps(start: string, end: string) {
    return this.run(`INSERT INTO historical_industries (code,day,industry,validUntil,source)
      SELECT d.code,d.date,h.industry,d.date,h.source||' / delisting-period continuation' FROM daily d
      JOIN instruments i ON i.code=d.code AND i.delisted IS NOT NULL AND d.date<=i.delisted
      JOIN LATERAL (SELECT industry,source,coalesce(validUntil,day) AS finish FROM historical_industries
        WHERE code=d.code AND day<=d.date ORDER BY day DESC LIMIT 1) h ON true
      WHERE d.tradable AND d.date BETWEEN ? AND ? AND d.date>h.finish
      AND date_diff('day',try_cast(h.finish AS DATE),try_cast(i.delisted AS DATE)) BETWEEN 1 AND 60
      AND NOT EXISTS(SELECT 1 FROM historical_industries k WHERE k.code=d.code AND k.day>h.finish)
      AND NOT EXISTS(SELECT 1 FROM historical_industries k WHERE k.code=d.code AND k.day<=d.date
        AND (k.validUntil IS NULL OR k.validUntil>=d.date))`, [start, end])
  }
  async meta() {
    return this.read<StockMeta>(`SELECT i.*, c.industry,c.concept, own.ownershipNature FROM instruments i
      LEFT JOIN LATERAL (SELECT industry,concept FROM classifications WHERE code=i.code ORDER BY day DESC LIMIT 1) c ON true
      LEFT JOIN LATERAL (SELECT ownershipNature FROM classifications WHERE code=i.code AND ownershipNature IS NOT NULL ORDER BY day DESC LIMIT 1) own ON true`)
  }
  saveInstrumentAliases(rows: { alias: string; code: string }[]) {
    return this.write(
      'instrument_aliases',
      ['alias', 'code'],
      rows.map((row) => [row.alias, row.code]),
    )
  }
  async instrumentAliases() {
    return new Map(
      (await this.read<{ alias: string; code: string }>('SELECT alias,code FROM instrument_aliases')).map(
        (row) => [row.alias, row.code],
      ),
    )
  }
  async latestDailyQuotes(codes: string[], through: string) {
    if (!codes.length) return []
    return this.read<Pick<DailyBar, 'code' | 'date' | 'open' | 'high' | 'low' | 'close' | 'prevClose'>>(
      `SELECT code,date,open,high,low,close,prevClose FROM daily
       WHERE code IN (${codes.map(() => '?').join(',')}) AND date<=? AND tradable AND close>0
       QUALIFY row_number() OVER (PARTITION BY code ORDER BY date DESC)=1`,
      [...codes, through],
    )
  }
  daily(code: string, start: string, end: string) {
    return this.read<DailyBar>(
      `SELECT ${columns.join(',')} FROM daily WHERE code=? AND date BETWEEN ? AND ? ORDER BY date`,
      [code, start, end],
    )
  }
  async saveDaily(bars: DailyBar[], precompute = true) {
    if (!bars.length) return
    const code = bars[0].code
    const existing = await this.read<DailyBar>(
      `SELECT ${columns.join(',')} FROM daily WHERE code=? ORDER BY date`,
      [code],
    )
    const combined = new Map(existing.map((bar) => [bar.date, bar]))
    const overlap = bars.find((bar) => combined.has(bar.date))
    const previous = overlap && combined.get(overlap.date)
    const multiplier = previous && overlap && overlap.adjusted > 0 ? previous.adjusted / overlap.adjusted : 1
    for (const bar of bars) {
      const old = combined.get(bar.date)
      combined.set(bar.date, {
        ...bar,
        amount: bar.amount ?? old?.amount ?? null,
        adjusted: bar.adjusted * multiplier,
        turnoverRate: bar.turnoverRate ?? old?.turnoverRate ?? null,
        pe: bar.pe ?? old?.pe ?? null,
        pb: bar.pb ?? old?.pb ?? null,
        ps: bar.ps ?? old?.ps ?? null,
        pcf: bar.pcf ?? old?.pcf ?? null,
        floatCap: bar.floatCap ?? old?.floatCap ?? null,
        marketCap: bar.marketCap ?? old?.marketCap ?? null,
        isSt: bar.isSt ?? old?.isSt ?? null,
      })
    }
    const sorted = [...combined.values()].sort((a, b) => a.date.localeCompare(b.date))
    const firstChanged = bars.reduce(
      (earliest, bar) => (earliest < bar.date ? earliest : bar.date),
      bars[0].date,
    )
    const rows = sorted.flatMap((bar, index) => {
      if (bar.date < firstChanged) return []
      if (!precompute) return [[...columns.map((key) => bar[key]), '{}']]
      const window = sorted
        .slice(Math.max(0, index - 299), index + 1)
        .filter((point) => point.tradable && point.close > 0)
      if (!window.length) return [[...columns.map((key) => bar[key]), '{}']]
      const computed = dailyFactors(window)
      return [[...columns.map((key) => bar[key]), JSON.stringify(computed.values)]]
    })
    await this.write('daily', [...columns, 'factors'], rows)
  }
  saveHistoricalTurnover(
    rows: {
      code: string
      date: string
      open: number
      high: number
      low: number
      close: number
      volume: number
      amount: number
    }[],
  ) {
    return this.write(
      'daily',
      ['code', 'date', 'open', 'high', 'low', 'close', 'volume', 'amount'],
      rows.map((row) => [row.code, row.date, row.open, row.high, row.low, row.close, row.volume, row.amount]),
      `UPDATE daily SET amount=s.amount,factors='{}',source=daily.source||' / Sina historical turnover' FROM (
        SELECT a.code,a.date,a.amount FROM staging a JOIN daily d ON a.code=d.code AND a.date=d.date
        WHERE d.amount IS NULL AND a.amount>0 AND a.volume>0 AND abs(a.volume-d.volume)<=100
        AND abs(a.close-d.close)<0.011 AND abs(a.open-d.open)<0.011 AND abs(a.high-d.high)<0.011 AND abs(a.low-d.low)<0.011
        QUALIFY row_number() OVER(PARTITION BY a.code,a.date ORDER BY abs(a.volume-d.volume))=1
      ) s WHERE daily.code=s.code AND daily.date=s.date`,
    )
  }
  async saveMinutes(rows: MinuteBar[]) {
    await this.write(
      'minutes',
      ['code', 'date', 'time', 'price', 'volume', 'amount'],
      rows.map((r) => [r.code, r.date, r.time, r.price, r.volume, r.amount]),
    )
  }
  saveHistoricalMinutes(rows: MinuteBar[]) {
    return this.write(
      'minutes',
      ['code', 'date', 'time', 'price', 'volume', 'amount'],
      rows.map((r) => [r.code, r.date, r.time, r.price, r.volume, r.amount]),
      `DELETE FROM minutes USING (SELECT DISTINCT code,date FROM staging) AS history
       WHERE minutes.code=history.code AND minutes.date=history.date;
       INSERT INTO minutes SELECT * FROM staging`,
    )
  }
  async repairMinuteVolumeUnits(start: string, end: string) {
    await this.run(
      `UPDATE minutes m SET volume=m.volume/100 FROM (
      SELECT x.code,x.date FROM minutes x JOIN daily d ON x.code=d.code AND x.date=d.date
      WHERE x.date BETWEEN ? AND ? AND regexp_matches(x.code,'^68[89][0-9]{3}\\.SH$') AND d.volume>0
      GROUP BY x.code,x.date,d.volume HAVING abs(sum(x.volume)-d.volume*100)<1
    ) s WHERE m.code=s.code AND m.date=s.date`,
      [start, end],
    )
    await this.run(
      `UPDATE tail_intraday t SET volume=m.volume FROM minutes m
      WHERE t.code=m.code AND t.date=m.date AND t.time=m.time AND t.date BETWEEN ? AND ?
      AND regexp_matches(t.code,'^68[89][0-9]{3}\\.SH$') AND t.price=m.price AND m.volume>0 AND abs(t.volume-m.volume*100)<1`,
      [start, end],
    )
  }
  saveVerifiedMinuteSessions(
    rows: {
      code: string
      date: string
      first: string
      last: string
      volume: number
      source: string
    }[],
  ) {
    return this.write(
      'minute_session_checks',
      ['code', 'date', 'first', 'last', 'volume', 'source'],
      rows.map((row) => [row.code, row.date, row.first, row.last, row.volume, row.source]),
    )
  }
  async minuteSessionVerified(code: string, day: string) {
    const rows = await this.read(
      `SELECT 1 FROM minute_session_checks v
      JOIN (SELECT code,date,min(time) first,max(time) last,sum(volume) volume FROM minutes WHERE code=? AND date=? GROUP BY code,date) s
      ON v.code=s.code AND v.date=s.date AND v.first=s.first AND v.last=s.last AND abs(v.volume-s.volume)<1`,
      [code, day],
    )
    return !!rows.length
  }
  saveValuations(
    rows: DailyValuation[],
    source: 'BaoStock' | 'Eastmoney' | 'Eastmoney capital history' = 'BaoStock',
  ) {
    const fields = valuationColumns.filter(
      (field) => !['code', 'date', 'close', 'turnoverRate', 'floatCap'].includes(field),
    )
    const floatCap =
      source === 'BaoStock'
        ? 'CASE WHEN daily.marketCap IS NOT NULL THEN coalesce(daily.floatCap,staging.floatCap) ELSE coalesce(staging.floatCap,daily.floatCap) END'
        : 'coalesce(staging.floatCap,daily.floatCap)'
    return this.write(
      'daily',
      valuationColumns,
      rows.map((row) => valuationColumns.map((field) => row[field])),
      `UPDATE daily SET ${fields.map((field) => `${field}=coalesce(staging.${field},daily.${field})`).join(',')},
       floatCap=${floatCap},
       turnoverRate=coalesce(staging.turnoverRate,CASE WHEN staging.floatCap>0 THEN daily.volume*staging.close*100/(staging.floatCap*1e8) END,daily.turnoverRate),
       factors='{}',source=CASE WHEN contains(daily.source,'${source}') THEN daily.source ELSE daily.source||' / ${source}' END FROM staging
       WHERE daily.code=staging.code AND daily.date=staging.date AND abs(daily.close-staging.close)<0.02`,
    )
  }
  saveCapitalHistory(rows: CapitalHistory[]) {
    return this.write(
      'capital_history',
      ['code', 'day', 'disclosed', 'totalShares', 'floatShares'],
      rows.map((row) => [row.code, row.day, row.disclosed, row.totalShares, row.floatShares]),
    )
  }
  async capitalValuationGaps(start: string, end: string) {
    return new Set(
      (
        await this.read<{ code: string }>(
          `SELECT DISTINCT code FROM daily WHERE date BETWEEN ? AND ? AND tradable
      AND (floatCap IS NULL OR marketCap IS NULL)`,
          [start, end],
        )
      ).map((row) => row.code),
    )
  }
  async marketValuationGaps(start: string, end: string) {
    return new Set((await this.read<{ code: string }>(
      `SELECT DISTINCT code FROM daily WHERE date BETWEEN ? AND ? AND tradable
       AND (floatCap IS NULL OR marketCap IS NULL OR
        ((pe IS NULL OR pb IS NULL OR ps IS NULL) AND NOT contains(source,'Eastmoney')))`,
      [start, end],
    )).map((row) => row.code))
  }
  async fillCashflowValuations(start: string, end: string) {
    await this.run(`UPDATE daily SET pcf=s.pcf,factors='{}',source=daily.source||' / historical cashflow valuation'
      FROM (SELECT d.code,d.date,d.marketCap*1e8/cf.ttm AS pcf FROM daily d
      JOIN LATERAL (SELECT ttm FROM cashflows WHERE code=d.code AND disclosed<d.date ORDER BY period DESC,disclosed DESC LIMIT 1) cf ON true
      WHERE d.date BETWEEN ? AND ? AND d.tradable AND d.pcf IS NULL AND d.marketCap>0 AND cf.ttm<>0) s
      WHERE daily.code=s.code AND daily.date=s.date AND isfinite(s.pcf)`, [start, end])
  }
  async reconstructCapitalValuations(codes: string[], start: string, end: string) {
    if (!codes.length) return new Map<string, { code: string; expected: number; complete: number }>()
    const params = [start, end, ...codes]
    const filter = `date BETWEEN ? AND ? AND code IN (${codes.map(() => '?').join(',')})`
    const rows = await this.read<DailyValuation>(
      `WITH gaps AS MATERIALIZED (
      SELECT * FROM daily WHERE ${filter} AND (floatCap IS NULL OR marketCap IS NULL
        OR (contains(source,'Eastmoney capital history') AND (pe IS NULL OR pb IS NULL OR ps IS NULL OR pcf IS NULL)))
    ), known AS (
      SELECT d.*,c.totalShares,c.floatShares,
        try_cast(json_extract(f.values,'$.ttmProfit') AS DOUBLE) profit,
        try_cast(json_extract(f.values,'$.equity') AS DOUBLE) equity,
        try_cast(json_extract(f.values,'$.ttmRevenue') AS DOUBLE) revenue,cf.ttm netCash
      FROM gaps d
      JOIN LATERAL (SELECT totalShares,floatShares FROM capital_history WHERE code=d.code AND day<=d.date AND disclosed<d.date
        ORDER BY day DESC,disclosed DESC LIMIT 1) c ON true
      LEFT JOIN LATERAL (SELECT values FROM fundamentals WHERE code=d.code AND disclosed<d.date
        ORDER BY period DESC,disclosed DESC LIMIT 1) f ON true
      LEFT JOIN LATERAL (SELECT ttm FROM cashflows WHERE code=d.code AND disclosed<d.date
        ORDER BY period DESC,disclosed DESC LIMIT 1) cf ON true
    ) SELECT code,date,close,NULL prevClose,coalesce(turnoverRate,volume*100/floatShares) turnoverRate,
      coalesce(pe,CASE WHEN profit<>0 THEN close*totalShares/profit END) pe,
      coalesce(pb,CASE WHEN equity>0 THEN close*totalShares/equity END) pb,
      coalesce(ps,CASE WHEN revenue>0 THEN close*totalShares/revenue END) ps,
      coalesce(pcf,CASE WHEN netCash<>0 THEN close*totalShares/netCash END) pcf,
      coalesce(floatCap,close*floatShares/1e8) floatCap,coalesce(marketCap,close*totalShares/1e8) marketCap,
      NULL isSt,NULL tradable FROM known`,
      params,
    )
    await this.saveValuations(rows, 'Eastmoney capital history')
    const coverage = await this.read<{
      code: string
      expected: number
      complete: number
    }>(
      `SELECT code,count(*)::DOUBLE expected,
      count(*) FILTER (WHERE floatCap>0 AND marketCap>0)::DOUBLE complete FROM daily WHERE ${filter} AND tradable GROUP BY code`,
      params,
    )
    return new Map(coverage.map((row) => [row.code, row]))
  }
  minuteBars(day: string, time: string, code?: string) {
    return this.read<MinuteBar>(
      `SELECT * FROM minutes WHERE date=? AND time<=? ${code ? 'AND code=?' : ''} ORDER BY code,time`,
      code ? [day, time, code] : [day, time],
    )
  }
  minuteHistory(code: string, start: string, end: string) {
    return this.read<MinuteBar>(
      'SELECT * FROM minutes WHERE code=? AND date BETWEEN ? AND ? ORDER BY date,time',
      [code, start, end],
    )
  }
  minuteLast(day: string, time: string) {
    return this.read<MinuteBar>(
      'SELECT * FROM minutes WHERE date=? AND time<=? QUALIFY row_number() OVER(PARTITION BY code ORDER BY time DESC)=1',
      [day, time],
    )
  }
  minuteNext(day: string, time: string, end: string) {
    return this.read<MinuteBar>(
      'SELECT * FROM minutes WHERE date=? AND time>? AND time<=? QUALIFY row_number() OVER(PARTITION BY code ORDER BY time)=1',
      [day, time, end],
    )
  }
  minuteBaselines(day: string, time: string) {
    return this.read<{ code: string; volume: number; sessions: number }>(
      `WITH totals AS (
        SELECT code,date,sum(volume) FILTER(WHERE time<=?) volume,min(time) FILTER(WHERE time<=?) first,max(time) FILTER(WHERE time<=?) last,
        min(time) fullFirst,max(time) fullLast,sum(volume) fullVolume FROM minutes
        WHERE date IN (SELECT DISTINCT date FROM daily WHERE date<? ORDER BY date DESC LIMIT 5) GROUP BY code,date
      ) SELECT t.code,avg(t.volume) volume,count(*)::DOUBLE sessions FROM totals t
      JOIN daily d ON t.code=d.code AND t.date=d.date
      WHERE t.volume>0 AND ((t.first<='09:35' AND t.last>=?)
        OR (t.fullFirst<='09:35' AND t.fullLast>='15:00') OR abs(t.fullVolume-d.volume)<=100
        OR EXISTS(SELECT 1 FROM minute_session_checks v WHERE v.code=t.code AND v.date=t.date AND v.first=t.fullFirst AND v.last=t.fullLast AND abs(v.volume-t.fullVolume)<1))
      GROUP BY t.code`,
      [time, time, time, day, time],
    )
  }
  previousMinutes(code: string, day: string, time: string) {
    return this.read<{
      date: string
      volume: number
      first: string
      last: string
      completeSession: boolean
    }>(
      `WITH sessions AS (SELECT code,date,sum(volume) FILTER(WHERE time<=?) volume,min(time) FILTER(WHERE time<=?) first,max(time) FILTER(WHERE time<=?) last,
        min(time) fullFirst,max(time) fullLast,sum(volume) fullVolume FROM minutes
        WHERE code=? AND date IN (SELECT DISTINCT date FROM daily WHERE date<? ORDER BY date DESC LIMIT 5) GROUP BY code,date)
      SELECT s.date,s.volume,s.first,s.last,((s.fullFirst<='09:35' AND s.fullLast>='15:00') OR abs(s.fullVolume-d.volume)<=100
        OR EXISTS(SELECT 1 FROM minute_session_checks v WHERE v.code=s.code AND v.date=s.date AND v.first=s.fullFirst AND v.last=s.fullLast AND abs(v.volume-s.fullVolume)<1)) completeSession
      FROM sessions s JOIN daily d ON s.code=d.code AND s.date=d.date WHERE s.volume>0 ORDER BY s.date DESC`,
      [time, time, time, code, day],
    )
  }
  saveFundamentals(code: string, rows: { period: string; disclosed: string; values: FactorValues }[]) {
    return this.saveMarketFundamentals(rows.map((row) => ({ ...row, code })))
  }
  saveMarketFundamentals(rows: FundamentalRow[], merge: boolean | 'preferIncoming' = false) {
    const [base, preferred] = merge === true ? ['s', 'f'] : ['f', 's']
    return this.write(
      'fundamentals',
      ['code', 'period', 'disclosed', 'values'],
      rows.map((r) => [r.code, r.period, r.disclosed, JSON.stringify(r.values)]),
      merge ? `UPDATE fundamentals f SET values=cast(json_merge_patch(cast(${base}.values AS JSON),
        coalesce((SELECT json_group_object(key,value) FROM json_each(${preferred}.values) WHERE json_type(value)<>'NULL'),'{}')) AS VARCHAR)
        FROM staging s WHERE f.code=s.code AND f.period=s.period AND f.disclosed=s.disclosed;
        INSERT OR IGNORE INTO fundamentals SELECT * FROM staging` : undefined,
    )
  }
  saveCashflows(
    rows: {
      code: string
      period: string
      disclosed: string
      netCash: number | null
    }[],
    missingOnly = false,
  ) {
    return this.write(
      'cashflows',
      ['code', 'period', 'disclosed', 'netCash', 'ttm'],
      rows.map((row) => [row.code, row.period, row.disclosed, row.netCash, null]),
      missingOnly ? `INSERT INTO cashflows SELECT * FROM staging
        ON CONFLICT(code,period,disclosed) DO UPDATE SET netCash=excluded.netCash
        WHERE cashflows.netCash IS NULL AND excluded.netCash IS NOT NULL` :
        `INSERT INTO cashflows SELECT * FROM staging ON CONFLICT(code,period,disclosed) DO UPDATE
        SET netCash=excluded.netCash,ttm=NULL WHERE excluded.netCash IS NOT NULL`,
    )
  }
  async financialHistoryGaps(start: string, end: string) {
    const rows = await this.read<{ code: string }>(
      `WITH stocks AS (SELECT code,max(date) lastDate FROM daily WHERE tradable AND date BETWEEN ? AND ? GROUP BY code)
      SELECT s.code FROM stocks s WHERE NOT EXISTS(SELECT 1 FROM fundamentals f WHERE f.code=s.code AND f.disclosed<s.lastDate
        AND (try_cast(json_extract(f.values,'$.cumulativeProfit') AS DOUBLE) IS NOT NULL OR try_cast(json_extract(f.values,'$.ttmProfit') AS DOUBLE) IS NOT NULL)
        AND (try_cast(json_extract(f.values,'$.equity') AS DOUBLE) IS NOT NULL OR try_cast(json_extract(f.values,'$.roe') AS DOUBLE) IS NOT NULL))
      OR NOT EXISTS(SELECT 1 FROM cashflows cf WHERE cf.code=s.code AND cf.disclosed<s.lastDate AND cf.netCash IS NOT NULL)
      OR EXISTS(SELECT 1 FROM cashflows cf WHERE cf.code=s.code AND cf.disclosed BETWEEN ? AND s.lastDate
        AND NOT EXISTS(SELECT 1 FROM fundamentals f WHERE f.code=cf.code AND f.period=cf.period AND f.disclosed<=s.lastDate
          AND try_cast(json_extract(f.values,'$.cumulativeProfit') AS DOUBLE) IS NOT NULL))
      OR EXISTS(SELECT 1 FROM fundamentals f WHERE f.code=s.code AND f.disclosed BETWEEN ? AND s.lastDate
        AND NOT EXISTS(SELECT 1 FROM cashflows cf WHERE cf.code=f.code AND cf.period=f.period
          AND cf.disclosed<=s.lastDate AND cf.netCash IS NOT NULL))`,
      [start, end, start, start],
    )
    return new Set(rows.map((row) => row.code))
  }
  async recalculateCashflows() {
    await this
      .run(`UPDATE cashflows c SET ttm=CASE WHEN right(c.period,5)='12-31' THEN c.netCash ELSE c.netCash
      +(SELECT a.netCash FROM cashflows a WHERE a.code=c.code AND a.period=cast(cast(left(c.period,4) AS INTEGER)-1 AS VARCHAR)||'-12-31'
        AND a.disclosed<=c.disclosed ORDER BY a.disclosed DESC LIMIT 1)
      -(SELECT p.netCash FROM cashflows p WHERE p.code=c.code AND p.period=cast(cast(left(c.period,4) AS INTEGER)-1 AS VARCHAR)||right(c.period,6)
        AND p.disclosed<=c.disclosed ORDER BY p.disclosed DESC LIMIT 1) END`)
  }
  async recalculateFinancials() {
    const data = await this.read(
      'SELECT code,period,disclosed,values FROM fundamentals ORDER BY code,period,disclosed',
    )
    const rows = data.map((row) => ({
      code: String(row.code),
      period: String(row.period),
      disclosed: String(row.disclosed),
      values: JSON.parse(row.values) as FactorValues,
    }))
    const byCode = new Map<string, Map<string, FundamentalRow[]>>()
    for (const row of rows) {
      const periods = byCode.get(row.code) ?? new Map<string, FundamentalRow[]>()
      const versions = periods.get(row.period) ?? []
      versions.push(row)
      periods.set(row.period, versions)
      byCode.set(row.code, periods)
    }
    const changed: FundamentalRow[] = []
    for (const row of rows) {
      if (!('cumulativeProfit' in row.values)) continue
      const periods = byCode.get(row.code)!
      const available = (period: string) =>
        periods
          .get(period)
          ?.filter((previous) => previous.disclosed <= row.disclosed)
          .at(-1)?.values ?? {}
      const prior = available(offsetFinancialPeriod(row.period, -4)),
        annual = available(String(Number(row.period.slice(0, 4)) - 1) + '-12-31')
      const trailing = (field: string) => {
        const current = row.values[field],
          previous = prior[field],
          previousAnnual = annual[field]
        if (row.period.endsWith('12-31')) return typeof current === 'number' ? current : null
        return typeof current === 'number' &&
          typeof previous === 'number' &&
          typeof previousAnnual === 'number'
          ? current + previousAnnual - previous
          : null
      }
      const profit = trailing('cumulativeProfit'),
        revenue = trailing('cumulativeRevenue')
      const equity = row.values.equity,
        oldEquity = prior.equity
      const averageEquity =
        typeof equity === 'number' && typeof oldEquity === 'number' ? (equity + oldEquity) / 2 : null
      row.values.ttmProfit = profit
      row.values.ttmRevenue = revenue
      if (typeof equity === 'number' && equity <= 0) row.values.roe = null
      else if (profit != null && averageEquity != null)
        row.values.roe = averageEquity > 0 ? (profit / averageEquity) * 100 : null
      changed.push(row)
    }
    for (let offset = 0; offset < changed.length; offset += 10000)
      await this.saveMarketFundamentals(changed.slice(offset, offset + 10000))
  }
  saveDividends(code: string, rows: { day: string; dividend: number }[]) {
    return this.write(
      'dividends',
      ['code', 'day', 'dividend'],
      rows.map((r) => [code, r.day, r.dividend]),
    )
  }
  corporateActions(start: string, end: string) {
    return this.read<CorporateAction>(
      `SELECT * FROM corporate_actions WHERE day BETWEEN ? AND ?
       UNION ALL SELECT d.code,d.day,d.dividend,NULL,NULL,NULL FROM dividends d
       WHERE d.day BETWEEN ? AND ? AND NOT EXISTS
       (SELECT 1 FROM corporate_actions a WHERE a.code=d.code AND a.day=d.day)`,
      [start, end, start, end],
    )
  }
  async verifiedCorporateActions(start: string, end: string, codes: string[]) {
    const covered = (await this.read(
      "SELECT 1 FROM sync_coverage WHERE kind='corporate-actions' AND code='all' AND finish>=? LIMIT 1", [end],
    )).length > 0
    if (!covered) return undefined
    return this.read<CorporateAction>(
      `SELECT * FROM corporate_actions WHERE day BETWEEN ? AND ? AND code IN (${codes.map(() => '?').join(',')})`,
      [start, end, ...codes],
    )
  }
  async importCorporateActions(file: string) {
    return this.execute(async (connection) => {
      await connection.run('BEGIN TRANSACTION')
      try {
        await connection.run(
          `INSERT OR REPLACE INTO corporate_actions
           SELECT thscode code,strftime(to_timestamp(ex_date_ms/1000.0)+INTERVAL 8 HOUR,'%Y-%m-%d') AS day,
           sum(coalesce(dividend_per_share,0)),sum(coalesce(per_share_bonus,0)),
           sum(coalesce(allotment_ratio,0)),sum(coalesce(allotment_ratio,0)*coalesce(allotment_price,0))
           FROM read_parquet(?) WHERE currency='CNY' GROUP BY 1,2`,
          [file],
        )
        await connection.run(
          'INSERT OR REPLACE INTO dividends SELECT code,day,dividend FROM corporate_actions WHERE dividend>0',
        )
        await connection.run('COMMIT')
      } catch (error) {
        await connection.run('ROLLBACK')
        throw error
      }
    })
  }
  async saveOwners(code: string, period: string, disclosed: string, rows: HolderRecord[]) {
    await this.write(
      'owners',
      ownerColumns,
      rows.map((r) => ownerColumns.map((key) => r[key] ?? null)),
    )
    await this.write('owner_periods', ['code', 'period', 'disclosed'], [[code, period, disclosed]])
  }
  async saveMarketOwners(rows: HolderRecord[], period: string) {
    const periods = new Map<string, string>()
    for (const row of rows) {
      const previous = periods.get(row.code)
      if (!previous || row.disclosed > previous) periods.set(row.code, row.disclosed)
    }
    const unique = new Map(rows.map((row) => [row.code + '\x00' + row.holder, row]))
    await this.write(
      'owners',
      ownerColumns,
      [...unique.values()].map((row) => ownerColumns.map((key) => row[key] ?? null)),
    )
    await this.write(
      'owner_periods',
      ['code', 'period', 'disclosed'],
      [...periods].map(([code, disclosed]) => [code, period, disclosed]),
    )
  }
  async saveOwnerExits(previous: string, period: string) {
    await this.run(
      `INSERT OR IGNORE INTO owners
       SELECT p.code,p.name,p.holder,p.type,c.period,c.disclosed,NULL,NULL,NULL,NULL,NULL,'exit',p.longTermCategory
       FROM owners p JOIN owner_periods c ON p.code=c.code AND c.period=?
       WHERE p.period=? AND p.status<>'exit' AND NOT EXISTS
       (SELECT 1 FROM owners n WHERE n.code=p.code AND n.period=c.period AND n.holder=p.holder)`,
      [period, previous],
    )
  }
  saveCounts(
    code: string,
    rows: {
      period: string
      disclosed: string
      holderCount: number
      holderCountChange: number | null
    }[],
  ) {
    return this.saveMarketCounts(rows.map((row) => ({ ...row, code })))
  }
  saveMarketCounts(rows: CountRow[]) {
    return this.write(
      'owner_counts',
      ['code', 'period', 'disclosed', 'holderCount', 'holderCountChange'],
      rows.map((r) => [r.code, r.period, r.disclosed, r.holderCount, r.holderCountChange]),
    )
  }
  async factorRows(day: string, requestedCodes?: string[], requestedFactors?: string[], selectedOnly = false): Promise<FactorRow[]> {
    if (requestedCodes && !requestedCodes.length) return []
    const direct = selectedOnly && requestedFactors?.every((key) => sessionKeys.has(key))
    const fields = direct ? columns.map((key) => 'd.' + key).join(',') : 'd.code,d.date,d.close,d.factors'
    const rows = await this.read(
      `WITH sessions AS MATERIALIZED (SELECT * FROM daily WHERE date=? AND tradable=true ${requestedCodes ? 'AND code IN (' + requestedCodes.map(() => '?').join(',') + ')' : ''}),
      holder_count_history AS (
        SELECT code,period,holderCount,holderCountChange,
          row_number() OVER(PARTITION BY code ORDER BY period DESC) seq,
          lead(holderCount) OVER(PARTITION BY code ORDER BY period DESC) previousCount
        FROM owner_counts WHERE disclosed<? AND code IN (SELECT code FROM sessions)
      ), holder_counts AS (
        SELECT code,max(holderCount) FILTER(WHERE seq=1) holderCount,
          max(coalesce(holderCountChange,(holderCount/nullif(previousCount,0)-1)*100)) FILTER(WHERE seq=1) holderCountChange,
          list(coalesce(holderCountChange,(holderCount/nullif(previousCount,0)-1)*100) ORDER BY seq) FILTER(WHERE seq<=10) holderChanges,
          list(struct_pack(period:=period,holderCount:=holderCount) ORDER BY period) holderHistory,
          CASE WHEN count(*)>=2 AND max(holderCount) FILTER(WHERE seq=1)>0 THEN
            (min(seq) FILTER(WHERE holderCount IS NULL OR holderCount<=0 OR
              previousCount IS NULL OR previousCount<=0 OR holderCount>=previousCount)-1)::DOUBLE
          END holderDeclinePeriods
        FROM holder_count_history GROUP BY code
      )
      SELECT ${fields},coalesce(n.name,i.name) name,i.listed,c.industry,c.concept,own.ownershipNature,hi.industry csrcIndustry,f.values AS financial,annual.reports annualReports,
      (SELECT sum(dividend) FROM dividends WHERE code=d.code AND day<=d.date AND day>CAST(CAST(d.date AS DATE)-INTERVAL 365 DAY AS VARCHAR)) dividend,
      (EXISTS(SELECT 1 FROM sync_coverage WHERE kind='corporate-actions' AND code='all' AND finish>=d.date)
        AND (contains(d.source,'Fuyao') OR EXISTS(SELECT 1 FROM corporate_actions WHERE code=d.code))) dividendCovered,
      h.holderCount,h.holderCountChange,h.holderDeclinePeriods,h.holderChanges,h.holderHistory,o.holderIncreases,o.institutionRatio,o.topTenHolderRatio,o.longTermIncreaseTypes,cf.ttm ttmNetCash
      FROM sessions d LEFT JOIN instruments i ON i.code=d.code
      LEFT JOIN LATERAL (SELECT name FROM stock_name_intervals WHERE code=d.code AND start<=d.date AND finish>=d.date
        AND coalesce(source,'SZSE name history') NOT IN ('Sina security name history','CNINFO risk status')
        ORDER BY CASE WHEN source='CNIndex daily name history' THEN 2 ELSE 1 END DESC,start DESC LIMIT 1) n ON true
      LEFT JOIN LATERAL (SELECT industry,concept FROM classifications WHERE code=d.code AND day<=d.date ORDER BY day DESC LIMIT 1) c ON true
      LEFT JOIN LATERAL (SELECT ownershipNature FROM classifications WHERE code=d.code AND day<=d.date AND ownershipNature IS NOT NULL ORDER BY day DESC LIMIT 1) own ON true
      LEFT JOIN LATERAL (SELECT industry FROM historical_industries WHERE code=d.code AND day<=d.date AND (validUntil IS NULL OR validUntil>=d.date) ORDER BY day DESC LIMIT 1) hi ON true
      LEFT JOIN LATERAL (SELECT values FROM fundamentals WHERE code=d.code AND disclosed<d.date ORDER BY period DESC,disclosed DESC LIMIT 1) f ON true
      LEFT JOIN LATERAL (SELECT list(struct_pack(period:=period,values:=values) ORDER BY period DESC) reports FROM (
        SELECT period,values FROM fundamentals WHERE code=d.code AND disclosed<d.date AND right(period,5)='12-31'
        QUALIFY row_number() OVER(PARTITION BY period ORDER BY disclosed DESC)=1
        ORDER BY period DESC LIMIT 5
      )) annual ON true
      LEFT JOIN LATERAL (SELECT ttm FROM cashflows WHERE code=d.code AND disclosed<d.date ORDER BY period DESC,disclosed DESC LIMIT 1) cf ON true
      LEFT JOIN holder_counts h ON h.code=d.code
      LEFT JOIN LATERAL (SELECT sum(CASE WHEN status IN ('increase','new') THEN 1 ELSE 0 END)::DOUBLE holderIncreases,
        sum(CASE WHEN type IN ('private','fund','national','foreign','insurance','institution') THEN ratio ELSE 0 END) institutionRatio,
        CASE WHEN count(*) FILTER(WHERE status<>'exit')=count(ratio) FILTER(WHERE status<>'exit') THEN sum(ratio) FILTER(WHERE status<>'exit') END topTenHolderRatio,
        CASE WHEN count(*)>0 THEN count(DISTINCT longTermCategory) FILTER(WHERE status IN ('new','increase'))::DOUBLE END longTermIncreaseTypes
        FROM owners WHERE code=d.code AND disclosed<d.date AND period=(SELECT max(period) FROM owner_periods WHERE code=d.code AND disclosed<d.date)) o ON true
      WHERE (i.listed IS NULL OR i.listed<=d.date) AND (i.delisted IS NULL OR i.delisted>=d.date)`,
      [day, ...(requestedCodes ?? []), day],
    )
    const computedByCode = new Map(
      rows.map((row) => [
        String(row.code),
        direct ? sessionFactors(row as DailyBar) : JSON.parse(row.factors || '{}') as FactorValues,
      ]),
    )
    const missing = direct ? [] : [...computedByCode].filter(([, values]) =>
      values.factorCacheVersion !== dailyFactorCacheVersion || !('bullishCandleDays' in values) ||
      !('bias6' in values) || !('macdBottomDivergence' in values),
    ).map(([code]) => code)
    const start = new Date(Date.parse(day) - 550 * 86400000).toISOString().slice(0, 10)
    for (let offset = 0; offset < missing.length; offset += 400) {
      const codes = missing.slice(offset, offset + 400)
      const bars = await this.read<DailyBar>(
        `SELECT ${columns.join(',')} FROM daily WHERE date BETWEEN ? AND ? AND tradable AND code IN (${codes.map(() => '?').join(',')}) ORDER BY code,date`,
        [start, day, ...codes],
      )
      const grouped = new Map<string, DailyBar[]>()
      for (const bar of bars) {
        const group = grouped.get(bar.code) ?? []
        group.push(bar)
        grouped.set(bar.code, group)
      }
      for (const [code, history] of grouped)
        computedByCode.set(code, dailyFactors(history.slice(-300)).values)
      await this.write(
        'daily',
        ['code', 'date', 'factors'],
        [...grouped.keys()].map((code) => [code, day, JSON.stringify(computedByCode.get(code))]),
        'UPDATE daily SET factors=staging.factors FROM staging WHERE daily.code=staging.code AND daily.date=staging.date',
      )
    }
    const result: FactorRow[] = []
    for (const r of rows) {
      const computed = computedByCode.get(String(r.code))!
      const financial = JSON.parse(r.financial ?? '{}')
      const cap =
        computed.marketCap ??
        (typeof computed.pe === 'number' &&
        typeof financial.ttmProfit === 'number' &&
        computed.pe > 0 &&
        financial.ttmProfit > 0
          ? (computed.pe * financial.ttmProfit) / 1e8
          : typeof computed.ps === 'number' &&
              typeof financial.ttmRevenue === 'number' &&
              computed.ps > 0 &&
              financial.ttmRevenue > 0
            ? (computed.ps * financial.ttmRevenue) / 1e8
            : null)
      const valuation = (denominator: unknown, positive = false) =>
        typeof cap === 'number' &&
        typeof denominator === 'number' &&
        (positive ? denominator > 0 : denominator !== 0)
          ? (cap * 1e8) / denominator
          : null
      const annualReports: { period: string; values: string }[] = r.annualReports ?? []
      const annual = annualReports.map((report) => ({ period: report.period, ...JSON.parse(report.values) }))
      const annualRoe = (n: number) => {
        const observations = annual.slice(0, n)
        return observations.length === n && observations.every((report, i) =>
          typeof report.roe === 'number' && Number.isFinite(report.roe) &&
          Number(report.period.slice(0, 4)) === Number(observations[0].period.slice(0, 4)) - i)
          ? Math.min(...observations.map((report) => report.roe)) : null
      }
      const holderHistory: { period: string; holderCount: number | null }[] = r.holderHistory ?? []
      const counts = holderHistory.filter((report) => report.holderCount != null && report.holderCount > 0)
      const latestCount = r.holderCount
      const holderPercentiles = Object.fromEntries(percentileYears.map((years) => {
        const lastPeriod = holderHistory.at(-1)?.period
        const start = lastPeriod ? yearsBefore(lastPeriod, years) : ''
        const sample = counts.filter((report) => report.period > start)
        const enough = lastPeriod && counts[0]?.period <= start && sample.length >= years * 3 && latestCount > 0
        return [percentileKey('holderCount', years), enough
          ? sample.filter((report) => report.holderCount! <= latestCount).length / sample.length : null]
      }))
      result.push({
        code: r.code,
        name: r.name ?? r.code,
        date: r.date,
        score: null,
        values: {
          ...computed,
          ...financial,
          marketCap: cap,
          pe: computed.pe ?? valuation(financial.ttmProfit),
          peAnnual: valuation(annual[0]?.cumulativeProfit ?? annual[0]?.ttmProfit),
          roeAnnual: annualRoe(1),
          roeMin3: annualRoe(3),
          roeMin5: annualRoe(5),
          pb: computed.pb ?? valuation(financial.equity, true),
          ps: computed.ps ?? valuation(financial.ttmRevenue, true),
          pcf: computed.pcf ?? valuation(r.ttmNetCash),
          industry: r.industry,
          concept: r.concept,
          ownershipNature: r.ownershipNature,
          csrcIndustry: r.csrcIndustry,
          listingYears:
            r.listed && r.listed <= day ? (Date.parse(day) - Date.parse(r.listed)) / 31557600000 : null,
          dividendYield:
            (r.dividend != null || r.dividendCovered) && r.close > 0
              ? ((r.dividend ?? 0) / r.close) * 100
              : null,
          holderCount: r.holderCount,
          holderCountChange: r.holderCountChange,
          holderDeclinePeriods: r.holderDeclinePeriods,
          holderIncreases: r.holderIncreases,
          institutionRatio: r.institutionRatio,
          topTenHolderRatio: r.topTenHolderRatio,
          longTermIncreaseTypes: r.longTermIncreaseTypes,
          ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => ['holderCountChange' + (i + 1), r.holderChanges?.[i] ?? null])),
          ...holderPercentiles,
        },
      })
    }
    const requested = new Set(requestedFactors ?? percentileFactorKeys)
    const dailyPercentiles = percentileMetrics.filter((metric) => metric !== 'holderCount')
      .flatMap((metric) => percentileYears.filter((years) => requested.has(percentileKey(metric, years)))
        .map((years) => ({ metric, years, key: percentileKey(metric, years) })))
    if (dailyPercentiles.length && result.length) {
      const histories = await this.pricePercentiles(day, result.map((row) => row.code), dailyPercentiles)
      for (const row of result) Object.assign(row.values, histories.get(row.code) ?? {})
    }
    return result
  }
  private async pricePercentiles(
    day: string,
    codes: string[],
    requests: { metric: 'price' | 'pe' | 'pb'; years: number; key: string }[],
  ) {
    const oldest = yearsBefore(day, Math.max(...requests.map((request) => request.years)))
    const metrics = new Set(requests.map((request) => request.metric))
    const columns = ['d.code', 'd.date']
    if (metrics.has('price')) columns.push('CASE WHEN d.adjusted>0 THEN d.adjusted END price')
    const valuations = metrics.has('pe') || metrics.has('pb')
    const cap = "coalesce(d.marketCap,CASE WHEN d.pe>0 AND try_cast(json_extract(f.values,'$.ttmProfit') AS DOUBLE)>0 THEN d.pe*try_cast(json_extract(f.values,'$.ttmProfit') AS DOUBLE)/1e8 WHEN d.ps>0 AND try_cast(json_extract(f.values,'$.ttmRevenue') AS DOUBLE)>0 THEN d.ps*try_cast(json_extract(f.values,'$.ttmRevenue') AS DOUBLE)/1e8 END)"
    if (metrics.has('pe')) columns.push(`coalesce(d.pe,${cap}*1e8/nullif(try_cast(json_extract(f.values,'$.ttmProfit') AS DOUBLE),0)) pe`)
    if (metrics.has('pb')) columns.push(`coalesce(d.pb,${cap}*1e8/nullif(try_cast(json_extract(f.values,'$.equity') AS DOUBLE),0)) pb`)
    const expressions = requests.map(({ metric, years, key }) => {
      const start = yearsBefore(day, years)
      const value = 'h.' + metric, current = 'c.' + metric
      const valid = `h.date>='${start}' AND ${value}>0`
      const total = `count(*) FILTER(WHERE ${valid})`
      // Require substantial observations and coverage near the start of the selected calendar window.
      return `CASE WHEN max(${current})>0 AND ${total}>=${180 * years}
        AND min(h.date) FILTER(WHERE ${valid})<=cast(cast('${start}' AS DATE)+INTERVAL 35 DAY AS VARCHAR)
        THEN (count(*) FILTER(WHERE ${valid} AND ${value}<=${current}))::DOUBLE/nullif(${total},0) END AS "${key}"`
    })
    const data = await this.read(`WITH history AS MATERIALIZED (
      SELECT ${columns.join(',')} FROM daily d
      ${valuations ? `LEFT JOIN LATERAL (SELECT values FROM fundamentals
        WHERE code=d.code AND disclosed<d.date AND (d.pe IS NULL OR d.pb IS NULL)
        ORDER BY period DESC,disclosed DESC LIMIT 1) f ON true` : ''}
      WHERE d.tradable AND d.date BETWEEN ? AND ? AND d.code IN (${codes.map(() => '?').join(',')})
    ), current_values AS (SELECT * FROM history WHERE date=?)
    SELECT c.code,${expressions.join(',')} FROM current_values c JOIN history h ON h.code=c.code GROUP BY c.code`,
      [oldest, day, ...codes, day],
    )
    return new Map(data.map(({ code, ...values }) => [String(code), values as FactorValues]))
  }
  async previousDay(day: string) {
    return (await this.read('SELECT max(date) AS "day" FROM daily WHERE date<?', [day]))[0]?.day as
      string | null
  }
  async minuteTotals(day: string) {
    return this.read<{
      code: string
      volume: number
      amount: number
      time: string
    }>(
      'SELECT code,sum(volume) volume,sum(amount) amount,max(time) time FROM minutes WHERE date=? GROUP BY code',
      [day],
    )
  }
  async ownerPeriods() {
    return this.read<{ period: string }>('SELECT DISTINCT period FROM owner_periods ORDER BY period DESC')
  }
  async ownerRows(period: string) {
    return this.read<HolderRecord>('SELECT * FROM owners WHERE period=? ORDER BY holder,code', [period])
  }
  async ownerHistory(holder: string) {
    return this.read<HolderRecord>('SELECT * FROM owners WHERE holder=? ORDER BY period DESC,code', [holder])
  }
  holderStockFacts(period: string) {
    return this.read<{ code: string; marketCap: number | null; price: number | null; holderDeclinePeriods: number | null }>(
      `WITH codes AS (SELECT DISTINCT code FROM owners WHERE period=?),
      counts AS (
        SELECT code,holderCount,lead(holderCount) OVER(PARTITION BY code ORDER BY period DESC) prior,
          row_number() OVER(PARTITION BY code ORDER BY period DESC) seq
        FROM owner_counts WHERE period<=? AND code IN (SELECT code FROM codes)
      ), declines AS (SELECT code,CASE WHEN count(*)>=2 THEN
        (min(seq) FILTER(WHERE holderCount IS NULL OR holderCount<=0 OR prior IS NULL OR prior<=0 OR holderCount>=prior)-1)::DOUBLE END holderDeclinePeriods
        FROM counts GROUP BY code)
      SELECT c.code,d.marketCap,d.close price,h.holderDeclinePeriods FROM codes c
      LEFT JOIN LATERAL (SELECT marketCap,close FROM daily WHERE code=c.code AND date<=? AND tradable ORDER BY date DESC LIMIT 1) d ON true
      LEFT JOIN declines h ON h.code=c.code`, [period, period, period],
    )
  }
  ownerPositionHistory(holder: string) {
    return this.read<HolderRecord & {
      industry: string | null
      latestPrice: number | null
      latestDate: string | null
      intervalVwap: number | null
      periodPrice: number | null
      shareAction: boolean
    }>(`WITH selected AS MATERIALIZED (SELECT * FROM owners WHERE holder=?),
      latest AS (
        SELECT code,date,close,adjusted FROM daily WHERE tradable AND code IN (SELECT code FROM selected)
        QUALIFY row_number() OVER(PARTITION BY code ORDER BY date DESC)=1
      )
      SELECT s.*,i.industry,l.close latestPrice,l.date latestDate,p.close periodPrice,
        EXISTS(SELECT 1 FROM corporate_actions WHERE code=s.code
          AND day>cast(last_day(cast(s.period AS DATE)-INTERVAL 3 MONTH) AS VARCHAR) AND day<=s.period
          AND (coalesce(bonus,0)<>0 OR coalesce(allotment,0)<>0)) shareAction,
        CASE WHEN v.samples>=30 AND v.firstDate<=cast(cast(s.period AS DATE)-INTERVAL 2 MONTH AS VARCHAR)
          AND v.lastDate>=cast(cast(s.period AS DATE)-INTERVAL 15 DAY AS VARCHAR)
          AND l.adjusted>0 AND l.close>0 THEN v.vwap*l.close/l.adjusted END intervalVwap
      FROM selected s LEFT JOIN latest l ON l.code=s.code
      LEFT JOIN LATERAL (SELECT industry FROM classifications WHERE code=s.code AND day<=s.period ORDER BY day DESC LIMIT 1) i ON true
      LEFT JOIN LATERAL (SELECT close FROM daily WHERE code=s.code AND date<=s.period AND tradable ORDER BY date DESC LIMIT 1) p ON true
      LEFT JOIN LATERAL (
        SELECT sum(amount*adjusted/nullif(close,0))/nullif(sum(volume),0) vwap,count(*) samples,min(date) firstDate,max(date) lastDate
        FROM daily WHERE code=s.code AND date>cast(last_day(cast(s.period AS DATE)-INTERVAL 3 MONTH) AS VARCHAR)
          AND date<=s.period AND tradable AND amount>0 AND volume>0 AND adjusted>0
      ) v ON true ORDER BY s.period DESC,s.code`, [holder])
  }
  ownerReturns(holder: string) {
    return this.read<{
      code: string
      period: string
      disclosed: string
      entryDate: string | null
      return20: number | null
      return60: number | null
      return1M: number | null
      return3M: number | null
      return6M: number | null
      return12M: number | null
    }>(
      `WITH events AS MATERIALIZED (
        SELECT code,period,disclosed FROM owners WHERE holder=? AND status IN ('new','increase')
      ), bars AS MATERIALIZED (
        SELECT code,date,adjusted,open,close,row_number() OVER(PARTITION BY code ORDER BY date) idx
        FROM daily WHERE tradable AND date>(SELECT min(disclosed) FROM events) AND code IN (SELECT code FROM events)
      ), entry AS (
        SELECT e.code,e.period,e.disclosed,b.date entryDate,b.idx,b.open*b.adjusted/nullif(b.close,0) price
        FROM events e ASOF LEFT JOIN bars b ON e.code=b.code AND e.disclosed<b.date
      )
      SELECT e.code,e.period,e.disclosed,e.entryDate,(b20.adjusted/nullif(e.price,0)-1)*100 return20,
        (b60.adjusted/nullif(e.price,0)-1)*100 return60,
        ${[1,3,6,12].map((months) => `(m${months}.adjusted/nullif(e.price,0)-1)*100 return${months}M`).join(',')}
      FROM entry e LEFT JOIN bars b20 ON e.code=b20.code AND b20.idx=e.idx+20
      LEFT JOIN bars b60 ON e.code=b60.code AND b60.idx=e.idx+60
      ${[1,3,6,12].map((months) => `LEFT JOIN LATERAL (
        SELECT adjusted FROM bars WHERE code=e.code AND date>=cast(cast(e.entryDate AS DATE)+INTERVAL ${months} MONTH AS VARCHAR)
        ORDER BY date LIMIT 1) m${months} ON true`).join(' ')}
      ORDER BY e.period DESC,e.code`,
      [holder],
    )
  }
  ownerWinRates(period: string) {
    return this.read<{ holder: string; samples: number; winRate: number; averageReturn: number }>(
      `WITH events AS MATERIALIZED (
        SELECT holder,code,disclosed FROM owners WHERE period<=? AND status IN ('new','increase')
          AND holder IN (SELECT DISTINCT holder FROM owners WHERE period=?)
      ), bars AS MATERIALIZED (
        SELECT code,date,open,close,adjusted,row_number() OVER(PARTITION BY code ORDER BY date) idx
        FROM daily WHERE tradable AND date>(SELECT min(disclosed) FROM events) AND code IN (SELECT code FROM events)
      ), entries AS (
        SELECT e.holder,e.code,b.idx,b.open*b.adjusted/nullif(b.close,0) price
        FROM events e ASOF LEFT JOIN bars b ON e.code=b.code AND e.disclosed<b.date
      ), returns AS (
        SELECT e.holder,(b.adjusted/nullif(e.price,0)-1)*100 result
        FROM entries e JOIN bars b ON b.code=e.code AND b.idx=e.idx+20 WHERE e.price>0
      ) SELECT holder,count(result)::DOUBLE samples,count(*) FILTER(WHERE result>0)::DOUBLE/count(result)*100 winRate,
        avg(result) averageReturn FROM returns WHERE result IS NOT NULL GROUP BY holder`, [period,period],
    )
  }
  async latestDay() {
    return (await this.read('SELECT max(date) AS "day" FROM daily'))[0]?.day as string | null
  }
  async dailyCodes(start: string, end: string) {
    return new Set(
      (await this.read('SELECT DISTINCT code FROM daily WHERE date BETWEEN ? AND ?', [start, end])).map(
        (row) => String(row.code),
      ),
    )
  }
  async statusHistoryGaps(start: string, end: string) {
    return new Set(
      (
        await this.read<{ code: string }>(
          'SELECT DISTINCT code FROM daily WHERE date BETWEEN ? AND ? AND tradable AND isSt IS NULL',
          [start, end],
        )
      ).map((row) => row.code),
    )
  }
  async dailySupplementGaps(start: string, end: string) {
    return new Set(
      (
        await this.read<{ code: string }>(
          `SELECT DISTINCT code FROM daily WHERE date BETWEEN ? AND ? AND tradable
          AND (isSt IS NULL OR turnoverRate IS NULL)`,
          [start, end],
        )
      ).map((row) => row.code),
    )
  }
  async missingStatusDays(start: string, end: string) {
    return (await this.read<{ date: string }>(
      `SELECT DISTINCT d.date FROM daily d WHERE d.date BETWEEN ? AND ? AND d.tradable AND d.isSt IS NULL
       AND NOT EXISTS (SELECT 1 FROM sync_coverage c WHERE c.kind='industry-history' AND c.code='all'
         AND c.start<=d.date AND c.finish>=d.date) ORDER BY d.date`,
      [start, end],
    )).map((row) => row.date)
  }
  async saveStatusIntervals(
    rows: {
      code: string
      start: string
      finish: string
      name: string
      isSt: boolean
      source?: string
    }[],
  ) {
    await this.write(
      'stock_name_intervals',
      ['code', 'start', 'finish', 'name', 'isSt', 'source'],
      rows.map((row) => [
        row.code,
        row.start,
        row.finish,
        row.name,
        row.isSt,
        row.source ?? 'SZSE name history',
      ]),
    )
    await this.applyStatusIntervals()
  }
  applyStatusIntervals() {
    return this
      .run(`UPDATE daily SET isSt=n.isSt,factors='{}',source=daily.source||' / '||coalesce(n.source,'SZSE name history')
      FROM (SELECT d.code,d.date,n.isSt,n.source FROM daily d JOIN stock_name_intervals n ON d.code=n.code AND d.date BETWEEN n.start AND n.finish
        WHERE d.isSt IS NULL QUALIFY row_number() OVER(PARTITION BY d.code,d.date ORDER BY CASE WHEN n.source='CNIndex daily name history' THEN 3 WHEN n.source='Sina security name history' THEN 0 ELSE 2 END DESC,n.start DESC)=1) n
      WHERE daily.code=n.code AND daily.date=n.date`)
  }
  async saveOfficialIndustryHistory(
    industries: {
      code: string
      day: string
      industry: string
      validUntil?: string
      source?: string
    }[],
    names: {
      code: string
      start: string
      finish: string
      name: string
      isSt: boolean
      source?: string
    }[],
    days: string[],
  ) {
    await this.saveHistoricalIndustries(industries)
    await this.saveStatusIntervals(names)
    await this
      .run(`UPDATE daily SET isSt=n.isSt,factors='{}',source=daily.source||' / CNIndex daily name history'
      FROM stock_name_intervals n WHERE n.source='CNIndex daily name history' AND daily.code=n.code AND daily.date BETWEEN n.start AND n.finish AND daily.isSt IS DISTINCT FROM n.isSt`)
    await this.write(
      'sync_coverage',
      ['kind', 'code', 'start', 'finish'],
      days.map((day) => ['industry-history', 'all', day, day]),
    )
  }
  saveOfficialPe(rows: { code: string; date: string; pe: number }[]) {
    return this.write(
      'daily',
      ['code', 'date', 'pe'],
      rows.map((row) => [row.code, row.date, row.pe]),
      `UPDATE daily SET pe=s.pe,factors='{}',source=daily.source||' / CNIndex rolling PE' FROM staging s WHERE daily.code=s.code AND daily.date=s.date AND daily.pe IS NULL AND s.pe>0`,
    )
  }
  async historicalMinuteCoverage(start: string, end: string) {
    return new Map(
      (
        await this.read<{ code: string; expected: number; complete: number }>(
          `WITH expected AS (SELECT code,date,volume FROM daily WHERE tradable AND date BETWEEN ? AND ?),
       sessions AS (SELECT code,date,min(time) first,max(time) last,sum(volume) volume FROM minutes WHERE date BETWEEN ? AND ? GROUP BY code,date)
       SELECT e.code,count(*)::DOUBLE expected,
       count(*) FILTER (WHERE s.volume>0 AND ((s.first<='09:35' AND s.last>='15:00') OR abs(s.volume-e.volume)<=100
       OR EXISTS(SELECT 1 FROM minute_session_checks v WHERE v.code=s.code AND v.date=s.date AND v.first=s.first AND v.last=s.last AND abs(v.volume-s.volume)<1)))::DOUBLE complete
       FROM expected e LEFT JOIN sessions s ON e.code=s.code AND e.date=s.date GROUP BY e.code`,
          [start, end, start, end],
        )
      ).map((row) => [row.code, row]),
    )
  }
  dailyOn(day: string) {
    return this.read<DailyBar>(`SELECT ${columns.join(',')} FROM daily WHERE date=? ORDER BY code`, [day])
  }
  riskStatuses(days: string[], codes: string[]) {
    if (!days.length || !codes.length) return Promise.resolve([])
    return this.read<{ date: string; code: string; isSt: boolean | null; name: string | null }>(
      `SELECT d.date,d.code,d.isSt,n.name FROM daily d
      LEFT JOIN LATERAL (SELECT name FROM stock_name_intervals WHERE code=d.code AND start<=d.date AND finish>=d.date
        AND coalesce(source,'SZSE name history') NOT IN ('Sina security name history','CNINFO risk status')
        ORDER BY CASE WHEN source='CNIndex daily name history' THEN 2 ELSE 1 END DESC,start DESC LIMIT 1) n ON true
      WHERE d.date IN (${days.map(() => '?').join(',')}) AND d.code IN (${codes.map(() => '?').join(',')})`,
      [...days, ...codes],
    )
  }
  initialNoLimitSessions(start: string, end: string) {
    return this.read<{ code: string; date: string }>(
      `WITH initial AS (
      SELECT d.code,d.date,row_number() OVER(PARTITION BY d.code ORDER BY d.date) AS session,
        CASE WHEN right(d.code,2)='BJ' THEN 1 ELSE 5 END allowance
      FROM instruments i JOIN daily d ON i.code=d.code
      WHERE i.listed BETWEEN CAST(CAST(? AS DATE)-INTERVAL 20 DAY AS VARCHAR) AND ?
        AND d.date BETWEEN i.listed AND CAST(CAST(i.listed AS DATE)+INTERVAL 20 DAY AS VARCHAR)
        AND (right(d.code,2)='BJ' OR regexp_matches(d.code,'^68[89][0-9]{3}\\.SH$|^30[01][0-9]{3}\\.SZ$') OR i.listed>='2023-04-10')
    ) SELECT code,date FROM initial WHERE session<=allowance AND date BETWEEN ? AND ?`,
      [start, end, start, end],
    )
  }
  days(start: string, end: string) {
    return this.read<{ date: string }>(
      'SELECT DISTINCT date FROM daily WHERE date BETWEEN ? AND ? ORDER BY date',
      [start, end],
    )
  }
  coverage(kind: string, code: string, start: string, end: string) {
    return this.read(
      'SELECT 1 FROM sync_coverage WHERE kind=? AND code=? AND start<=? AND finish>=? LIMIT 1',
      [kind, code, start, end],
    )
  }
  async contiguousCoverage(kind: string, code: string, start: string, end: string) {
    const intervals = await this.read<{ start: string; finish: string }>(
      'SELECT start,finish FROM sync_coverage WHERE kind=? AND code=? AND finish>=? AND start<=? ORDER BY start,finish',
      [kind, code, start, end],
    )
    let next = start
    for (const interval of intervals) {
      if (interval.start > next) break
      if (interval.finish >= end) return true
      if (interval.finish >= next) next = new Date(Date.parse(interval.finish) + 86400000).toISOString().slice(0, 10)
    }
    return false
  }
  saveCoverage(kind: string, code: string, start: string, end: string) {
    return this.write('sync_coverage', ['kind', 'code', 'start', 'finish'], [[kind, code, start, end]])
  }
  async coverageCodes(kind: string, start: string, end: string) {
    return new Set(
      (
        await this.read('SELECT DISTINCT code FROM sync_coverage WHERE kind=? AND start<=? AND finish>=?', [
          kind,
          start,
          end,
        ])
      ).map((row) => String(row.code)),
    )
  }
  saveCoverageBatch(kind: string, codes: string[], start: string, end: string) {
    return this.write(
      'sync_coverage',
      ['kind', 'code', 'start', 'finish'],
      codes.map((code) => [kind, code, start, end]),
    )
  }
  saveTail(result: TailResult) {
    return this.write(
      'tail_results',
      ['date', 'time', 'final', 'payload'],
      [[result.date, result.time, result.final, JSON.stringify(result)]],
    )
  }
  saveTailMinutes(runTime: string, rows: MinuteBar[]) {
    return this.write(
      'tail_intraday',
      ['code', 'date', 'runTime', 'time', 'price', 'volume', 'amount'],
      rows.map((row) => [row.code, row.date, runTime, row.time, row.price, row.volume, row.amount]),
      `DELETE FROM tail_intraday USING (SELECT DISTINCT code,date,runTime FROM staging) AS runs
      WHERE tail_intraday.code=runs.code AND tail_intraday.date=runs.date AND tail_intraday.runTime=runs.runTime;
      INSERT INTO tail_intraday SELECT * FROM staging`,
    )
  }
  tailMinuteBars(day: string, time: string, code: string) {
    return this.read<MinuteBar>(
      'SELECT code,date,time,price,volume,amount FROM tail_intraday WHERE code=? AND date=? AND runTime=? ORDER BY time',
      [code, day, time],
    )
  }
  async tailResults(day?: string) {
    const rows = await this.read(
      `SELECT payload FROM tail_results ${day ? 'WHERE date=?' : 'QUALIFY row_number() OVER(PARTITION BY date ORDER BY final DESC,time DESC)=1'} ORDER BY date DESC,time DESC,final DESC LIMIT 100`,
      day ? [day] : [],
    )
    return rows.map((r) => JSON.parse(r.payload) as TailResult)
  }
  async tailResultsBetween(start: string, end: string) {
    const rows = await this.read<{ payload: string }>(
      `SELECT payload FROM tail_results WHERE date BETWEEN ? AND ?
       QUALIFY row_number() OVER(PARTITION BY date ORDER BY final DESC,time DESC)=1
       ORDER BY date`,
      [start, end],
    )
    return rows.map((row) => JSON.parse(row.payload) as TailResult)
  }
  dailyCloses(codes: string[], start: string, end: string) {
    if (!codes.length) return Promise.resolve([])
    return this.read<Pick<DailyBar, 'code' | 'date' | 'open' | 'close' | 'adjusted' | 'prevClose' | 'tradable' | 'isSt'>>(
      `SELECT code,date,open,close,adjusted,prevClose,tradable,isSt FROM daily
       WHERE date BETWEEN ? AND ? AND code IN (${codes.map(() => '?').join(',')})`,
      [start, end, ...codes],
    )
  }
  tailTradingDays(start: string, end: string) {
    return this.read<{ date: string }>(
      `SELECT date FROM daily WHERE date BETWEEN ? AND ?
       UNION SELECT date FROM benchmarks WHERE date BETWEEN ? AND ?
       UNION SELECT date FROM tail_results WHERE date BETWEEN ? AND ?
       ORDER BY date`,
      [start, end, start, end, start, end],
    )
  }
  tailMarketBreadths(start: string, end: string, scope: TailMarketScope) {
    return this.read<{ date: string; breadth: number }>(
      `SELECT date,avg(CASE WHEN close>prevClose THEN 1.0 ELSE 0.0 END)*100 AS breadth
       FROM daily WHERE date BETWEEN ? AND ? AND tradable AND close>0 AND prevClose>0
         AND regexp_matches(code,?)
       GROUP BY date ORDER BY date`,
      [start, end, tailMarketPattern(scope)],
    )
  }
  async historicalTailCandidates(start: string, end: string, settings: TailConfig) {
    const warmup = date(Date.parse(start + 'T00:00:00+08:00') - 550 * 86400000)
    const candidates = await this.read<HistoricalTailCandidate>(
      `WITH market_days AS (
        SELECT date,lag(date,5) OVER(ORDER BY date) AS fifthDay
        FROM (SELECT DISTINCT date FROM daily WHERE date BETWEEN ? AND ?)
      ), history AS (
        SELECT code,date,close,open,prevClose,volume,isSt,
          lag(close) OVER stock priorClose,
          lag(adjusted) OVER stock priorAdjusted,
          lag(floatCap) OVER stock priorFloatCap,
          lag(date,5) OVER stock fifthDay,
          list(date) OVER (stock ROWS BETWEEN 5 PRECEDING AND 1 PRECEDING) previousDates,
          list(close) OVER (stock ROWS BETWEEN 5 PRECEDING AND 1 PRECEDING) previousCloses,
          list(volume) OVER (stock ROWS BETWEEN 5 PRECEDING AND 1 PRECEDING) previousVolumes,
          sum(adjusted) OVER (stock ROWS BETWEEN 4 PRECEDING AND 1 PRECEDING) sum4,
          sum(adjusted) OVER (stock ROWS BETWEEN 9 PRECEDING AND 1 PRECEDING) sum9,
          sum(adjusted) OVER (stock ROWS BETWEEN 19 PRECEDING AND 1 PRECEDING) sum19,
          count(*) OVER (stock ROWS BETWEEN 19 PRECEDING AND 1 PRECEDING) count19
        FROM daily WHERE date BETWEEN ? AND ? AND tradable AND close>0 AND adjusted>0 AND volume>0
        WINDOW stock AS (PARTITION BY code ORDER BY date)
      ), basic AS (
        SELECT h.*, h.close*h.priorAdjusted/h.prevClose AS currentAdjusted,
          h.priorFloatCap*h.close/h.priorClose AS currentFloatCap,
          (h.close/h.prevClose-1)*100 AS changePct,
          (h.open/h.prevClose-1)*100 AS openPct
        FROM history h JOIN market_days m USING(date)
        WHERE h.date BETWEEN ? AND ? AND h.isSt=false AND h.prevClose>0 AND h.open>0
          AND h.fifthDay=m.fifthDay AND h.count19=19
      ), candidates AS (
        SELECT code,date,close,volume,currentFloatCap AS floatCap,changePct,openPct,previousDates,previousCloses,previousVolumes,
          (sum4+currentAdjusted)/5*close/currentAdjusted AS ma5,
          (sum9+currentAdjusted)/10*close/currentAdjusted AS ma10,
          (sum19+currentAdjusted)/20*close/currentAdjusted AS ma20
        FROM basic WHERE currentFloatCap BETWEEN ? AND ? AND changePct BETWEEN ? AND ? AND openPct<=?
      )
      SELECT code,date,close,volume,floatCap,changePct,openPct,ma5,ma10,ma20,previousDates,previousCloses,previousVolumes
      FROM candidates WHERE ma5>ma10 AND ma10>ma20
      ORDER BY date,code`,
      [warmup, end, warmup, end, start, end, settings.floatMin, settings.floatMax,
        settings.changeMin, settings.changeMax, settings.openMax],
    )
    return candidates.filter((row) => tailMarketIncludes(row.code, settings.marketScope))
  }
  historicalTailMinutes(candidates: readonly { code: string; date: string }[]) {
    if (!candidates.length) return Promise.resolve([])
    return this.read<MinuteBar>(
      `SELECT m.* FROM minutes m JOIN (
        SELECT unnest(?::VARCHAR[]) AS code,unnest(?::VARCHAR[]) AS date
      ) c ON m.code=c.code AND m.date=c.date WHERE m.time<='15:00' ORDER BY m.date,m.code,m.time`,
      [listValue(candidates.map((row) => row.code)), listValue(candidates.map((row) => row.date))],
    )
  }
  async tailAdjacentDays(day: string) {
    return (
      await this.read<{ previousDate: string | null; nextDate: string | null }>(
        `SELECT
      max(date) FILTER (WHERE date<?) previousDate,min(date) FILTER (WHERE date>?) nextDate
      FROM (SELECT DISTINCT date FROM daily UNION SELECT DISTINCT date FROM tail_results)`,
        [day, day],
      )
    )[0]
  }
  saveBacktestResult(id: number, result: BacktestResult) {
    return this.write('backtest_results', ['id', 'payload'], [[BigInt(id), JSON.stringify(result)]])
  }
  async backtestResult(id: number) {
    const result = (await this.read('SELECT payload FROM backtest_results WHERE id=?', [BigInt(id)]))[0]
    return result ? (JSON.parse(result.payload) as BacktestResult) : null
  }
  async deleteBacktestResult(id: number) {
    await this.run('DELETE FROM backtest_results WHERE id=?', [BigInt(id)])
  }
  saveBenchmark(code: string, rows: { date: string; close: number }[]) {
    return this.write(
      'benchmarks',
      ['code', 'date', 'close'],
      rows.map((r) => [code, r.date, r.close]),
    )
  }
  benchmark(code: string, start: string, end: string) {
    return this.read<{ date: string; close: number }>(
      'SELECT date,close FROM benchmarks WHERE code=? AND date BETWEEN ? AND ? ORDER BY date',
      [code, start, end],
    )
  }
  async importMarketDump(dailyFile: string, actionFile: string, start: string, end: string) {
    return this.execute(async (connection) => {
      await connection.run('BEGIN TRANSACTION')
      try {
        await connection.run(
          `
          CREATE TEMP TABLE incoming_actions AS SELECT thscode code,
            strftime(to_timestamp(ex_date_ms / 1000.0)+INTERVAL 8 HOUR,'%Y-%m-%d') AS day,
            sum(coalesce(dividend_per_share,0)) dividend,sum(coalesce(per_share_bonus,0)) bonus,
            sum(coalesce(allotment_ratio,0)) allotment,sum(coalesce(allotment_ratio,0)*coalesce(allotment_price,0)) allotmentCash
          FROM read_parquet(?) WHERE currency='CNY' GROUP BY 1,2`,
          [actionFile],
        )
        await connection.run(
          `
          CREATE TEMP TABLE incoming_daily AS
          WITH raw AS (
            SELECT thscode code,strftime(to_timestamp(date_ms/1000.0)+INTERVAL 8 HOUR,'%Y-%m-%d') AS date,
              open_price::DOUBLE AS open,high_price::DOUBLE AS high,low_price::DOUBLE AS low,close_price::DOUBLE AS close,volume::DOUBLE volume,turnover::DOUBLE amount
            FROM read_parquet(?) WHERE currency='CNY' AND "interval"='1d' AND adjusted='none' AND close_price>0 AND volume>=0
            QUALIFY row_number() OVER(PARTITION BY thscode,date_ms ORDER BY date_ms)=1
          ), previous AS (
            SELECT *,lag(close) OVER(PARTITION BY code ORDER BY date) prior FROM raw
          ), actions AS (
            SELECT p.*,CASE WHEN a.day IS NOT NULL AND p.prior>0 THEN
              (p.prior-a.dividend+a.allotmentCash)/(1+a.bonus+a.allotment) ELSE p.prior END AS previousClose
            FROM previous p LEFT JOIN incoming_actions a ON p.code=a.code AND p.date=a.day
          ), adjusted AS (
            SELECT *,close*exp(sum(CASE WHEN prior>0 AND previousClose>0 THEN ln(prior/previousClose) ELSE 0 END)
              OVER(PARTITION BY code ORDER BY date ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW)) adj FROM actions
          ), anchors AS (
            SELECT a.code,arg_min(d.adjusted/a.adj,a.date) AS scale FROM adjusted a JOIN daily d ON d.code=a.code AND d.date=a.date GROUP BY a.code
          )
          SELECT a.code,a.date,a.open,a.high,a.low,a.close,a.adj*coalesce(b.scale,1) AS adjusted,a.previousClose AS prevClose,a.volume,a.amount,
            NULL::DOUBLE turnoverRate,NULL::DOUBLE pe,NULL::DOUBLE pb,NULL::DOUBLE ps,NULL::DOUBLE pcf,NULL::DOUBLE floatCap,NULL::DOUBLE marketCap,
            NULL::BOOLEAN isSt,a.volume>0 AS tradable,'Fuyao Parquet' AS source,'{}' AS factors
          FROM adjusted a LEFT JOIN anchors b ON a.code=b.code WHERE a.date BETWEEN ? AND ?`,
          [dailyFile, start, end],
        )
        await connection.run('INSERT OR IGNORE INTO daily SELECT * FROM incoming_daily')
        await connection.run(
          'INSERT OR REPLACE INTO dividends SELECT code,day,dividend FROM incoming_actions WHERE dividend>0',
        )
        await connection.run('INSERT OR REPLACE INTO corporate_actions SELECT * FROM incoming_actions')
        await connection.run(
          'INSERT OR IGNORE INTO instruments SELECT DISTINCT code,code,right(code,2),NULL,NULL FROM incoming_daily',
        )
        const rows = (
          await connection.runAndReadAll('SELECT count(*)::DOUBLE AS count FROM incoming_daily')
        ).getRowObjectsJS()
        await connection.run('DROP TABLE incoming_daily')
        await connection.run('DROP TABLE incoming_actions')
        await connection.run('COMMIT')
        return Number(rows[0].count)
      } catch (error) {
        await connection.run('ROLLBACK')
        throw error
      }
    })
  }
  async status() {
    const queries = [
      ['daily', 'date'],
      ['minutes', 'date'],
      ['fundamentals', 'period'],
      ['cashflows', 'period'],
      ['capital_history', 'day'],
      ['owners', 'period'],
      ['owner_counts', 'period'],
      ['classifications', 'day'],
      ['corporate_actions', 'day'],
      ['benchmarks', 'date'],
    ]
    const result: Row = {}
    for (const [table, field] of queries) {
      const [row] = await this.read(
        `SELECT count(*)::DOUBLE AS count,count(DISTINCT code)::DOUBLE AS stocks,min(${field}) AS start,max(${field}) AS finish FROM ${table}`,
      )
      result[table] = row
    }
    result.historical_industries = (
      await this.read(
        `SELECT count(*)::DOUBLE count,count(DISTINCT code)::DOUBLE stocks,min(day) start,max(coalesce(validUntil,day)) finish FROM historical_industries`,
      )
    )[0]
    result.stock_name_intervals = (
      await this.read(
        `SELECT count(*)::DOUBLE count,count(DISTINCT code)::DOUBLE stocks,min(start) start,max(finish) finish FROM stock_name_intervals`,
      )
    )[0]
    const [historicalMinutes] = await this.read(
      'SELECT count(*)::DOUBLE AS count,count(DISTINCT code)::DOUBLE AS stocks,min(date) AS start,max(date) AS finish FROM minutes WHERE date<?',
      [date()],
    )
    result.historical_minutes = historicalMinutes
    const [valuation] = await this.read(
      `SELECT count(pe)::DOUBLE AS pe,count(floatCap)::DOUBLE AS floatCap,count(marketCap)::DOUBLE AS marketCap,count(isSt)::DOUBLE AS st,
       count(floatCap)::DOUBLE AS count,count(DISTINCT CASE WHEN floatCap IS NOT NULL THEN code END)::DOUBLE AS stocks,
       min(date) FILTER (WHERE floatCap IS NOT NULL) AS start,max(date) FILTER (WHERE floatCap IS NOT NULL) AS finish FROM daily`,
    )
    result.valuations = valuation
    return result
  }
}
