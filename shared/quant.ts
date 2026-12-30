export type FactorValue = number | string | boolean | null
export type FactorValues = Record<string, FactorValue>
export type FactorKind = 'number' | 'text' | 'boolean'
export type FactorCategory =
  'basic' | 'price' | 'valuation' | 'technical' | 'volume' | 'financial' | 'holders' | 'intraday'
export interface FactorDefinition {
  key: string
  category: FactorCategory
  kind: FactorKind
  zh: string
  en: string
}
const factor = (
  key: string,
  category: FactorCategory,
  zh: string,
  en: string,
  kind: FactorKind = 'number',
): FactorDefinition => ({ key, category, kind, zh, en })

export const percentileYears = [1, 3, 5, 8, 10] as const
export const percentileMetrics = ['price', 'pe', 'pb', 'holderCount'] as const
export const percentileKey = (metric: (typeof percentileMetrics)[number], years: number) =>
  metric + 'Percentile' + years
export const percentileFactorKeys = percentileMetrics.flatMap((metric) =>
  percentileYears.map((years) => percentileKey(metric, years)),
)
const percentileNames = {
  price: ['价格', 'Price'],
  pe: ['PE', 'PE'],
  pb: ['PB', 'PB'],
  holderCount: ['股东户数', 'Shareholder count'],
}

export const factors = [
  factor('market', 'basic', '市场', 'Exchange', 'text'),
  factor('industry', 'basic', '行业', 'Industry', 'text'),
  factor('csrcIndustry', 'basic', '证监会历史行业', 'Historical CSRC industry', 'text'),
  factor('concept', 'basic', '概念', 'Concept', 'text'),
  factor('ownershipNature', 'basic', '企业性质', 'Company ownership nature', 'text'),
  factor('listingYears', 'basic', '上市年限', 'Years listed'),
  factor('marketCap', 'basic', '总市值（亿元）', 'Market cap (CNY 100m)'),
  factor('floatCap', 'basic', '流通市值（亿元）', 'Float cap (CNY 100m)'),
  factor('isSt', 'basic', 'ST 标记', 'ST status', 'boolean'),
  factor('close', 'price', '价格', 'Price'),
  factor('open', 'price', '开盘价', 'Open'),
  factor('high', 'price', '最高价', 'High'),
  factor('low', 'price', '最低价', 'Low'),
  factor('changePct', 'price', '涨跌幅（%）', 'Change (%)'),
  factor('openPct', 'price', '高开幅度（%）', 'Opening gap (%)'),
  factor('amplitude', 'price', '振幅（%）', 'Amplitude (%)'),
  ...[1, 5, 10, 20, 60].map((n) =>
    factor('return' + n, 'price', '近' + n + '日涨幅（%）', n + '-day return (%)'),
  ),
  factor('pe', 'valuation', 'PE(TTM)', 'PE (TTM)'),
  factor('peAnnual', 'valuation', '静态 PE', 'PE (last fiscal year)'),
  factor('pb', 'valuation', 'PB', 'PB'),
  factor('ps', 'valuation', 'PS(TTM)', 'PS (TTM)'),
  factor('pcf', 'valuation', 'PCF(TTM)', 'PCF (TTM)'),
  factor('dividendYield', 'valuation', '股息率（%）', 'Dividend yield (%)'),
  ...[5, 10, 20, 30, 60, 90, 120, 250].map((n) => factor('ma' + n, 'technical', 'MA' + n, 'MA' + n)),
  ...[5, 10, 12, 20, 30, 60, 90, 250].map((n) => factor('ema' + n, 'technical', 'EMA' + n, 'EMA' + n)),
  ...[6, 12, 24].map((n) => factor('rsi' + n, 'technical', 'RSI' + n, 'RSI' + n)),
  ...['K', 'D', 'J'].map((k) => factor('kdj' + k, 'technical', 'KDJ ' + k, 'KDJ ' + k)),
  factor('dif', 'technical', 'MACD DIF', 'MACD DIF'),
  factor('dea', 'technical', 'MACD DEA', 'MACD DEA'),
  factor('macd', 'technical', 'MACD 柱', 'MACD histogram'),
  ...(['macd', 'kdj', 'rsi'] as const).flatMap((key) => [
    factor(key + 'Cross', 'technical', key.toUpperCase() + ' 金叉', key.toUpperCase() + ' bullish cross', 'boolean'),
    factor(key + 'DeadCross', 'technical', key.toUpperCase() + ' 死叉', key.toUpperCase() + ' bearish cross', 'boolean'),
    ...[0, 60].flatMap((period) => {
      const suffix = period ? String(period) : ''
      return [
        factor(key + 'BottomDivergence' + suffix, 'technical', key.toUpperCase() + ' 底背离' + (period ? '（60日）' : ''), key.toUpperCase() + ' bullish divergence' + (period ? ' (60 sessions)' : ''), 'boolean'),
        factor(key + 'TopDivergence' + suffix, 'technical', key.toUpperCase() + ' 顶背离' + (period ? '（60日）' : ''), key.toUpperCase() + ' bearish divergence' + (period ? ' (60 sessions)' : ''), 'boolean'),
      ]
    }),
  ]),
  factor('bollUpper', 'technical', 'BOLL 上轨', 'BOLL upper'),
  factor('bollMiddle', 'technical', 'BOLL 中轨', 'BOLL middle'),
  factor('bollLower', 'technical', 'BOLL 下轨', 'BOLL lower'),
  factor('bullishMa', 'technical', '均线多头排列', 'Bullish MA alignment', 'boolean'),
  factor('bearishMa', 'technical', '均线空头排列', 'Bearish MA alignment', 'boolean'),
  factor('bollUpperBreakout', 'technical', '突破布林上轨', 'Bollinger upper breakout', 'boolean'),
  factor('bollLowerTouch', 'technical', '触及布林下轨', 'Bollinger lower touch', 'boolean'),
  factor('bollLowerBreakdown', 'technical', '跌破布林下轨', 'Bollinger lower breakdown', 'boolean'),
  factor('breakout20', 'technical', '突破20日最高价', '20-day breakout', 'boolean'),
  factor('positiveDays', 'technical', '连续上涨天数', 'Consecutive rising sessions'),
  factor('bullishCandleDays', 'technical', '连续阳线天数', 'Consecutive bullish candles'),
  factor('negativeDays', 'technical', '连续下跌天数', 'Consecutive falling sessions'),
  factor('bearishCandleDays', 'technical', '连续阴线天数', 'Consecutive bearish candles'),
  factor('smallBearishCandleDays', 'technical', '连续小阴线天数', 'Consecutive small bearish candles'),
  factor('upDays20', 'technical', '近20日上涨天数', 'Rising sessions (20 days)'),
  factor('downDays20', 'technical', '近20日下跌天数', 'Falling sessions (20 days)'),
  factor('lowDays', 'technical', '连续低位天数', 'Consecutive sessions near lows'),
  factor('highDays', 'technical', '连续高位天数', 'Consecutive sessions near highs'),
  ...[6, 12, 24].map((n) => factor('bias' + n, 'technical', 'BIAS' + n, 'BIAS' + n)),
  ...[12, 50].map((n) => factor('expma' + n, 'technical', 'EXPMA' + n, 'EXPMA' + n)),
  factor('mtm', 'technical', 'MTM(12) 动量', 'MTM (12)'),
  factor('mtmMa', 'technical', 'MTM 6日均线', 'MTM 6-day MA'),
  factor('volume', 'volume', '成交量（股）', 'Volume (shares)'),
  factor('amount', 'volume', '成交额（亿元）', 'Turnover (CNY 100m)'),
  factor('turnoverRate', 'volume', '换手率（%）', 'Turnover rate (%)'),
  factor('volumeRatio', 'volume', '量比（5日）', 'Volume ratio (5 sessions)'),
  ...[5, 10, 20].map((n) => factor('volumeMa' + n, 'volume', n + '日均量', n + '-day average volume')),
  ...[5, 10, 20].map((n) => factor('turnoverMa' + n, 'volume', n + '日均换手率（%）', n + '-day average turnover (%)')),
  factor('volumeIncreaseDays', 'volume', '连续放量天数', 'Consecutive rising-volume sessions'),
  factor('volumeDecreaseDays', 'volume', '连续缩量天数', 'Consecutive falling-volume sessions'),
  factor('priorVolumeDecreaseDays', 'volume', '前一交易日起连续缩量天数', 'Consecutive falling volume before current session'),
  factor('roe', 'financial', 'ROE（%）', 'ROE (%)'),
  factor('roeAnnual', 'financial', '最近年报 ROE（%）', 'Latest annual ROE (%)'),
  factor('roeMin3', 'financial', '最近3年最低 ROE（%）', 'Minimum annual ROE (3 years, %)'),
  factor('roeMin5', 'financial', '最近5年最低 ROE（%）', 'Minimum annual ROE (5 years, %)'),
  factor('grossMargin', 'financial', '毛利率（%）', 'Gross margin (%)'),
  factor('netMargin', 'financial', '净利率（%）', 'Net margin (%)'),
  factor('revenueGrowth', 'financial', '营收同比（%）', 'Revenue growth (%)'),
  factor('profitGrowth', 'financial', '净利润同比（%）', 'Net profit growth (%)'),
  factor('debtRatio', 'financial', '资产负债率（%）', 'Debt ratio (%)'),
  factor('holderCount', 'holders', '股东户数', 'Shareholder count'),
  factor('holderCountChange', 'holders', '股东户数变化（%）', 'Shareholder count change (%)'),
  factor('holderDeclinePeriods', 'holders', '股东数连续减少期数', 'Consecutive shareholder count decreases'),
  factor('institutionRatio', 'holders', '机构持股占流通比（%）', 'Institutional float holding (%)'),
  factor('holderIncreases', 'holders', '增持股东家数', 'Holders with increases'),
  factor('topTenHolderRatio', 'holders', '十大流通股东合计持股占比（%）', 'Top-ten floating ownership (%)'),
  factor('longTermIncreaseTypes', 'holders', '长期资金增持类别数', 'Long-term investor categories increasing'),
  ...Array.from({ length: 10 }, (_, i) =>
    factor('holderCountChange' + (i + 1), 'holders', '股东户数第' + (i + 1) + '期环比（%）', 'Shareholder count change, period ' + (i + 1) + ' (%)'),
  ),
  ...percentileMetrics.flatMap((metric) =>
    percentileYears.map((years) =>
      factor(percentileKey(metric, years), metric === 'holderCount' ? 'holders' : 'valuation',
        percentileNames[metric][0] + '分位（' + years + '年）', percentileNames[metric][1] + ' percentile (' + years + ' years)'),
    ),
  ),
  factor('intradayRatio', 'intraday', '同时段量比', 'Same-time volume ratio'),
  factor('intradayTrend', 'intraday', '尾盘30分钟涨幅（%）', 'Last 30-minute return (%)'),
  factor('vwapPremium', 'intraday', '最新价相对分时均价溢价（%）', 'Price premium over VWAP (%)'),
  factor('volumeTrend', 'intraday', '多头放量上涨', 'Bullish volume trend', 'boolean'),
  factor('tailScore', 'intraday', '尾盘综合评分', 'Closing selection score'),
  factor('volumePriceScore', 'intraday', '量价配合评分', 'Price-volume score'),
  factor('trendScore', 'intraday', '多头趋势评分', 'Trend score'),
  factor('closingTrendScore', 'intraday', '尾盘强度评分', 'Closing trend score'),
  factor('volumeScore', 'intraday', '放量程度评分', 'Volume score'),
] as const

export const factorByKey = new Map(factors.map((item) => [item.key, item]))
export const operators = ['gte', 'lte', 'gt', 'lt', 'eq', 'ne', 'between', 'contains'] as const
export type Operator = (typeof operators)[number]
export type Operand = { type: 'value'; value: number | string | boolean } | { type: 'factor'; factor: string }
export interface FactorCondition {
  factor: string
  operator: Operator
  operand: Operand
  upper?: number
}
export interface ConditionGroup {
  logic: 'and' | 'or'
  conditions: (FactorCondition | ConditionGroup)[]
}
export function countConditions(group: ConditionGroup): number {
  return group.conditions.reduce((count, item) => count + ('logic' in item ? countConditions(item) : 1), 0)
}
export function hasCompleteConditions(group: ConditionGroup): boolean {
  return group.conditions.length > 0 && group.conditions.every((item) => !('logic' in item) || hasCompleteConditions(item))
}
export function hasStrategyFields(strategy: StrategyDefinition) {
  return !!strategy.name.trim() && !!strategy.description?.trim() && hasCompleteConditions(strategy.conditions)
}
export interface FactorWeight {
  factor: string
  weight: number
  direction: 'asc' | 'desc'
}
export interface FactorScoreDetail {
  factor: string
  value: number
  direction: FactorWeight['direction']
  score: number
  weightPercent: number | null
  contribution: number | null
}
export interface StrategyDefinition {
  name: string
  description?: string
  conditions: ConditionGroup
  weights: FactorWeight[]
  sizeNeutral?: boolean
  excludeSt?: boolean
  sort: { factor: string; direction: 'asc' | 'desc' }
  limit: number
  markets: string[]
  codes: string[]
  mode: 'daily' | 'tail'
}
export interface FactorRow {
  code: string
  name: string
  date: string
  values: FactorValues
  score: number | null
  scoreDetails?: FactorScoreDetail[]
  scoreWeightSource?: 'matched-config' | 'unavailable'
}
export const condition = (
  factor: string,
  operator: Operator,
  value: number | string | boolean,
  upper?: number,
): FactorCondition => ({
  factor,
  operator,
  operand: { type: 'value', value },
  ...(upper == null ? {} : { upper }),
})
export const compareFactor = (factor: string, operator: Operator, other: string): FactorCondition => ({
  factor,
  operator,
  operand: { type: 'factor', factor: other },
})
export const defaultStrategy = (): StrategyDefinition => ({
  name: '',
  description: '',
  conditions: { logic: 'and', conditions: [] },
  weights: [],
  excludeSt: true,
  sort: { factor: 'amount', direction: 'desc' },
  limit: 100,
  markets: [],
  codes: [],
  mode: 'daily',
})
export const tailMarketScopes = ['all', 'shsz'] as const
export type TailMarketScope = (typeof tailMarketScopes)[number]
const tailMarketPatterns: Record<TailMarketScope, RegExp> = {
  all: /^(?:6\d{5}\.SH|[03]\d{5}\.SZ|\d{6}\.BJ)$/,
  shsz: /^(?:6\d{5}\.SH|[03]\d{5}\.SZ)$/,
}
export const tailMarketIncludes = (code: string, scope: TailMarketScope = 'all') =>
  tailMarketPatterns[scope].test(code)
export const tailMarketPattern = (scope: TailMarketScope = 'all') => tailMarketPatterns[scope].source

export interface TailConfig {
  enabled: boolean
  marketScope: TailMarketScope
  floatMin: number
  floatMax: number
  changeMin: number
  changeMax: number
  openMax: number
  volumeMin: number
  volumeMax: number
  intradayTrendMax: number | null
  vwapPremiumMax: number | null
  marketReturn5Min: number | null
  marketReturn5Max: number | null
  marketBreadthChangeMin: number | null
  exitStopLoss: number | null
  exitTakeProfit: number | null
  limit: number
  weights: { volumePrice: number; trend: number; intraday: number; volume: number }
}
export const defaultTailConfig: TailConfig = {
  enabled: true,
  marketScope: 'all',
  floatMin: 50,
  floatMax: 100,
  changeMin: 2,
  changeMax: 5,
  openMax: 3,
  volumeMin: 1.2,
  volumeMax: 2,
  intradayTrendMax: null,
  vwapPremiumMax: null,
  marketReturn5Min: null,
  marketReturn5Max: null,
  marketBreadthChangeMin: null,
  exitStopLoss: null,
  exitTakeProfit: null,
  limit: 5,
  weights: { volumePrice: 30, trend: 25, intraday: 25, volume: 20 },
}
export function tailStrategy(settings = defaultTailConfig): StrategyDefinition {
  return {
    ...defaultStrategy(),
    name: 'tail',
    mode: 'tail',
    markets: settings.marketScope === 'shsz' ? ['SH', 'SZ'] : [],
    limit: settings.limit,
    conditions: {
      logic: 'and',
      conditions: [
        condition('floatCap', 'between', settings.floatMin, settings.floatMax),
        condition('changePct', 'between', settings.changeMin, settings.changeMax),
        condition('openPct', 'lte', settings.openMax),
        condition('intradayRatio', 'between', settings.volumeMin, settings.volumeMax),
        condition('bullishMa', 'eq', true),
        condition('volumeTrend', 'eq', true),
        ...(settings.intradayTrendMax == null ? [] : [condition('intradayTrend', 'lte', settings.intradayTrendMax)]),
        ...(settings.vwapPremiumMax == null ? [] : [condition('vwapPremium', 'lte', settings.vwapPremiumMax)]),
      ],
    },
    sort: { factor: 'tailScore', direction: 'desc' },
  }
}
function preset(
  name: string,
  conditions: FactorCondition[],
  scoring: [string, FactorWeight['direction']][],
  sort: StrategyDefinition['sort'] = { factor: 'amount', direction: 'desc' },
): StrategyDefinition {
  return {
    ...defaultStrategy(),
    name,
    conditions: { logic: 'and', conditions },
    weights: scoring.map(([factor, direction]) => ({ factor, direction, weight: 50 })),
    sort,
  }
}
export const builtInStrategies = [
  preset(
    'breakout',
    [condition('breakout20', 'eq', true), condition('volumeRatio', 'gte', 1.5)],
    [
      ['volumeRatio', 'desc'],
      ['amount', 'desc'],
    ],
  ),
  preset(
    'limitUpVolume',
    [condition('changePct', 'gte', 9), condition('volumeRatio', 'gte', 2)],
    [
      ['changePct', 'desc'],
      ['volumeRatio', 'desc'],
    ],
  ),
  preset(
    'kdjReverse',
    [condition('kdjCross', 'eq', true), condition('kdjK', 'lte', 30)],
    [
      ['kdjK', 'asc'],
      ['amount', 'desc'],
    ],
  ),
  preset(
    'bullish',
    [condition('bullishMa', 'eq', true), compareFactor('close', 'gt', 'ma20')],
    [
      ['return10', 'desc'],
      ['amount', 'desc'],
    ],
  ),
  preset(
    'macdReverse',
    [condition('macdCross', 'eq', true), condition('dif', 'lte', 0)],
    [
      ['rsi12', 'asc'],
      ['amount', 'desc'],
    ],
  ),
  preset(
    'value',
    [condition('pe', 'between', 0.1, 15), condition('pb', 'between', 0.1, 2)],
    [
      ['pe', 'asc'],
      ['pb', 'asc'],
    ],
    { factor: 'pe', direction: 'asc' },
  ),
  preset(
    'quality',
    [condition('roe', 'gte', 12), condition('profitGrowth', 'gte', 0)],
    [
      ['roe', 'desc'],
      ['profitGrowth', 'desc'],
    ],
    { factor: 'roe', direction: 'desc' },
  ),
  preset(
    'dividend',
    [condition('dividendYield', 'gte', 3), condition('pe', 'gt', 0)],
    [
      ['dividendYield', 'desc'],
      ['pe', 'asc'],
    ],
    { factor: 'dividendYield', direction: 'desc' },
  ),
  preset(
    'ownership',
    [condition('holderIncreases', 'gte', 2)],
    [
      ['holderIncreases', 'desc'],
      ['amount', 'desc'],
    ],
    { factor: 'holderIncreases', direction: 'desc' },
  ),
  preset(
    'strongStreak',
    [
      condition('bullishCandleDays', 'gte', 3),
      condition('return5', 'gte', 5),
      condition('bias6', 'lte', 10),
      compareFactor('volume', 'gte', 'volumeMa5'),
      condition('volumeRatio', 'gte', 1.5),
      condition('turnoverRate', 'gte', 3),
    ],
    [
      ['bullishCandleDays', 'desc'],
      ['return5', 'desc'],
    ],
  ),
  preset(
    'pullbackEngulf',
    [condition('return5', 'lte', -3), condition('changePct', 'gte', 3), condition('volumeRatio', 'gte', 2)],
    [
      ['changePct', 'desc'],
      ['volumeRatio', 'desc'],
    ],
  ),
  preset(
    'trendPullback',
    [
      condition('bullishMa', 'eq', true),
      compareFactor('close', 'gte', 'ma20'),
      condition('return60', 'gte', 10),
      condition('turnoverRate', 'gte', 2),
    ],
    [
      ['return60', 'desc'],
      ['turnoverRate', 'desc'],
    ],
  ),
  preset(
    'bottomDivergenceReversal',
    [
      condition('return60', 'lte', -30),
      condition('macdBottomDivergence', 'eq', true),
      condition('holderDeclinePeriods', 'gte', 2),
    ],
    [
      ['holderDeclinePeriods', 'desc'],
      ['return60', 'asc'],
    ],
  ),
  tailStrategy(),
]
export interface DailyBar {
  code: string
  date: string
  open: number
  high: number
  low: number
  close: number
  adjusted: number
  prevClose: number | null
  volume: number
  amount: number | null
  turnoverRate: number | null
  pe: number | null
  pb: number | null
  ps: number | null
  pcf: number | null
  floatCap: number | null
  marketCap: number | null
  isSt: boolean | null
  tradable: boolean
  source: string
}
export interface MinuteBar {
  code: string
  date: string
  time: string
  price: number
  volume: number
  amount: number | null
}
export interface StockMeta {
  code: string
  name: string
  market: string
  industry?: string
  concept?: string
  ownershipNature?: string
  listed?: string
  delisted?: string
}
export interface BacktestParams {
  strategy: StrategyDefinition
  tailSettings?: TailConfig
  start: string
  end: string
  initialCash: number
  benchmark: string
  rebalanceDays: number
  holdingDays: number
  maxPositions: number
  allocation: 'equal' | 'score'
  commission: number
  stampDuty: number
  slippage: number
  stopLoss: number
  takeProfit: number
  maxWeight: number
}
export interface BacktestTrade {
  date: string
  time: string
  code: string
  name: string
  side: 'buy' | 'sell'
  shares: number
  price: number
  fee: number
  reason: string
  profit?: number
}
export interface EquityPoint {
  date: string
  value: number
  benchmark: number | null
  drawdown: number
  invested: number
}
export interface FactorCoverage {
  universe: number
  evaluated: number
  missing: Record<string, number>
}
export interface SignalQuality extends FactorCoverage {
  date: string
  execution: string | null
  selected: number
  minuteCoverage?: number
}
export interface Contribution { name: string; code: string; profit: number }
export interface Attribution {
  stocks: Contribution[]
  industries: Contribution[]
  losses: Contribution[]
  fees: number
  slippage: number
  timing: number | null
  quality: SignalQuality[]
}
export interface BacktestResult {
  attribution?: Attribution
  equity: EquityPoint[]
  trades: BacktestTrade[]
  rebalances: { date: string; codes: string[] }[]
  holdings: { code: string; name: string; shares: number; cost: number; value: number }[]
  metrics: {
    totalReturn: number
    annualReturn: number
    maxDrawdown: number
    sharpe: number | null
    winRate: number | null
    profitRatio: number | null
    excessReturn: number | null
  }
  missingDates: string[]
  coverage: { start: string; end: string; days: number; stocks: number }
}
export interface SyncParams {
  start: string
  end: string
  codes: string[]
  kinds: ('daily' | 'financial' | 'holders' | 'minutes' | 'metadata')[]
}
export interface DailySyncStatus {
  state: 'unconfigured' | 'uninitialized' | 'scheduled' | 'retry' | 'running' | 'waiting'
  nextAt: string | null
  estimated: boolean
}
export interface QuantTask {
  id: number
  status: 'queued' | 'running' | 'completed' | 'partial' | 'failed' | 'cancelled'
  progress: number
  total: number
  error?: string
  createTime: string
  updateTime: string
}
export type HolderType =
  'individual' | 'private' | 'fund' | 'national' | 'foreign' | 'insurance' | 'institution' | 'other'
export interface HolderRecord {
  code: string
  name: string
  holder: string
  type: HolderType
  longTermCategory?: string | null
  period: string
  disclosed: string
  shares: number | null
  ratio: number | null
  marketValue: number | null
  change: number | null
  rank: number | null
  status: 'new' | 'increase' | 'decrease' | 'unchanged' | 'exit' | 'unknown'
}
export interface TailMarketEvaluation {
  status: 'passed' | 'filtered' | 'unavailable'
  fiveDayReturn: number | null
  breadth: number | null
  previousBreadth: number | null
  breadthChange: number | null
}
export interface TailResult {
  factorCoverage?: FactorCoverage
  date: string
  time: string
  final: boolean
  universe: number
  candidates: number
  evaluated: number
  rows: FactorRow[]
  coverage: number
  source: string
  scoreWeights?: TailConfig['weights']
  marketFilter?: TailMarketEvaluation
}
export const tailPerformanceMonths = [1, 3, 6, 12] as const
export const tailPerformanceHorizons = [1, 3, 5] as const
export type TailExitRules = Pick<TailConfig, 'exitStopLoss' | 'exitTakeProfit'>
export interface TailPerformanceMetric {
  days: number
  samples: number
  winRate: number | null
  averageReturn: number | null
}
export interface TailPerformancePeriod {
  months: number
  start: string
  metrics: TailPerformanceMetric[]
}
export interface TailPerformanceReport {
  status: 'running' | 'waiting' | 'completed' | 'partial' | 'failed'
  stage: 'planning' | 'minutes' | 'calculating'
  marketScope: TailMarketScope
  exitRules?: TailExitRules
  start: string
  end: string
  signalEnd: string | null
  totalDays: number
  completedDays: number
  marketFilteredDays: number
  marketMissingDays: number
  totalCandidates: number
  missingCandidates: number
  minutesTotal: number
  minutesAttempted: number
  minutesFilled: number
  missingDays: string[]
  periods: TailPerformancePeriod[]
  topOnePeriods: TailPerformancePeriod[]
  error?: string
  retryAt?: number
}
