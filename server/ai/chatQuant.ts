import type { ChatScope, ChatStock } from '../../shared/chat.js'
import { yearsBefore } from '../../shared/technical.js'
import { wyckoffLabels } from '../../shared/wyckoff.js'
import { analyzeWyckoff } from '../quant/wyckoff.js'
import { date } from '../core.js'
import { spreadCorrelation, summarizeSpread, type PriceSpread } from '../quant/priceSpread.js'
import { columns, dataset, format, money, type Snapshot } from './chatData.js'

function windowFor({ range }: ChatScope) {
  const end = date()
  const start =
    range?.unit === 'days'
      ? date(Date.now() - (2 * range.count + 30) * 86400000)
      : yearsBefore(end, range?.count ?? 1)
  return { start, end }
}
function coverage(scope: ChatScope, points: { date: string }[], partial: boolean, en: boolean) {
  const { range } = scope
  const short =
    range?.unit === 'days'
      ? points.length < range.count
      : Date.parse(points[0]?.date) - Date.parse(windowFor(scope).start) > 7 * 86400000
  return partial || short
    ? en
      ? 'Partial price history. Only displayed sessions were used.'
      : '行情区间覆盖不全，仅按所示交易日计算。'
    : ''
}
function adjustment(provider: boolean, en: boolean) {
  if (provider) return en ? 'Provider-adjusted closes' : '行情源前复权'
  return en ? 'Corporate-action-adjusted closes' : '按除权除息事件前复权'
}
export async function wyckoffSnapshot(
  engine: PriceSpread,
  stock: ChatStock,
  scope: ChatScope,
  en: boolean,
): Promise<Snapshot> {
  const result = await engine.wyckoff({ code: stock.code, ...windowFor(scope) })
  const points = scope.range?.unit === 'days' ? result.points.slice(-scope.range.count) : result.points
  const analysis = points.length === result.points.length ? result : analyzeWyckoff(points)
  const { support, resistance, volumeRatio, volumeBalance, stage } = analysis
  const asOf = points.at(-1)?.date ?? ''
  if (!asOf)
    return { asOf, facts: [], warning: en ? 'No adjusted OHLCV data.' : '缺少有效复权日线和成交量。' }
  const labels = wyckoffLabels[en ? 'en' : 'zh']
  const facts = [
    [
      adjustment(result.adjustmentBasis === 'provider', en),
      points[0].date + ' – ' + asOf,
      (en ? 'Rule-based phase · ' : '规则识别阶段 · ') + labels.stages[stage],
    ].join(' · '),
    ...(stage === 'insufficient'
      ? []
      : [
          (en ? 'Prior 60-session support / resistance ' : '此前 60 日支撑 / 阻力 ') +
            money(support) +
            ' / ' +
            money(resistance),
          (en ? 'Relative volume (20D) ' : '前 20 日量比 ') +
            format(volumeRatio, '×') +
            (en ? ' · Volume balance ' : ' · 涨跌成交量差占比 ') +
            format(volumeBalance, '%'),
        ]),
    ...analysis.signals
      .filter((s) => s.date >= points[0].date)
      .slice(-5)
      .map((s) => [s.date, labels.events[s.event], money(s.price), format(s.volumeRatio, '×')].join(' · ')),
  ]
  const warning = [
    coverage(scope, points, result.coverage.source === 'partial', en),
    stage === 'insufficient' && (en ? 'Phase requires 101 sessions.' : '不足 101 个交易日，无法判断阶段。'),
  ]
    .filter(Boolean)
    .join(' ')
  return {
    asOf,
    facts,
    warning: warning || undefined,
    datasets: [
      {
        ...stock,
        asOf,
        ...columns(points, ['close', 'open', 'high', 'low', 'volume']),
        metrics: { support, resistance, volumeRatio, volumeBalance },
      },
    ],
  }
}

export async function spreadSnapshot(
  engine: PriceSpread,
  members: ChatStock[],
  scope: ChatScope,
  en: boolean,
): Promise<Snapshot> {
  const [a, b] = members
  const result = await engine.compare({
    codeA: a.code,
    codeB: b.code,
    adjustment: 'forward',
    ...windowFor(scope),
  })
  const points = scope.range?.unit === 'days' ? result.points.slice(-scope.range.count) : result.points
  const asOf = points.at(-1)?.date ?? ''
  if (!asOf)
    return { asOf, facts: [], warning: en ? 'No common trading sessions.' : '两只股票没有可用的共同交易日。' }
  const spread = summarizeSpread(points.map((p) => p.spread))
  const correlation = spreadCorrelation(points)
  const pair = { name: a.name + ' / ' + b.name, code: a.code + ' / ' + b.code }
  const chart = dataset(pair, points, ['spread', 'ratio'])
  chart.metrics = { correlation, spread: spread.current, spreadZ: spread.zScore, ratio: chart.metrics.ratio }
  const warning = [
    coverage(
      scope,
      points,
      result.history.some((h) => h.source === 'partial'),
      en,
    ),
    correlation == null &&
      (en
        ? 'At least four common closes and nonconstant returns are required.'
        : '需至少四个共同收盘价且双方收益率均有波动，相关系数不可用。'),
    points.length < 21 && (en ? 'Small sample.' : '共同交易日较少，结果可能不稳定。'),
  ]
    .filter(Boolean)
    .join(' ')
  return {
    asOf,
    datasets: [chart],
    warning: warning || undefined,
    facts: [
      [
        pair.name,
        adjustment(result.adjustmentBasis === 'provider', en),
        points[0].date + ' – ' + asOf,
        (en ? 'Common sessions ' : '共同交易日 ') + points.length,
      ].join(' · '),
      (en
        ? 'Pearson correlation of returns between common closes '
        : '相邻共同收盘日收益率的皮尔逊相关系数 ') + format(correlation),
      a.name +
        ' − ' +
        b.name +
        (en ? ' spread ' : ' 价差 ') +
        money(spread.current) +
        (en ? ' · Mean ' : ' · 均值 ') +
        money(spread.mean) +
        ' · Z ' +
        format(spread.zScore),
      pair.name + (en ? ' price ratio ' : ' 价格比 ') + format(chart.metrics.ratio, '×'),
    ],
  }
}
