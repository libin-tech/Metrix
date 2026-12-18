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

export const factors = [
  factor('market', 'basic', '市场', 'Exchange', 'text'),
  factor('industry', 'basic', '行业', 'Industry', 'text'),
  factor('csrcIndustry', 'basic', '证监会历史行业', 'Historical CSRC industry', 'text'),
  factor('concept', 'basic', '概念', 'Concept', 'text'),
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
  ...[5, 10, 20, 60].map((n) =>
    factor('return' + n, 'price', '近' + n + '日涨幅（%）', n + '-day return (%)'),
  ),
  factor('pe', 'valuation', 'PE(TTM)', 'PE (TTM)'),
  factor('pb', 'valuation', 'PB', 'PB'),
  factor('ps', 'valuation', 'PS(TTM)', 'PS (TTM)'),
  factor('pcf', 'valuation', 'PCF(TTM)', 'PCF (TTM)'),
  factor('dividendYield', 'valuation', '股息率（%）', 'Dividend yield (%)'),
  ...[5, 10, 20, 30, 60, 120, 250].map((n) => factor('ma' + n, 'technical', 'MA' + n, 'MA' + n)),
  ...[5, 10, 20, 60].map((n) => factor('ema' + n, 'technical', 'EMA' + n, 'EMA' + n)),
  ...[6, 12, 24].map((n) => factor('rsi' + n, 'technical', 'RSI' + n, 'RSI' + n)),
  ...['K', 'D', 'J'].map((k) => factor('kdj' + k, 'technical', 'KDJ ' + k, 'KDJ ' + k)),
  factor('dif', 'technical', 'MACD DIF', 'MACD DIF'),
  factor('dea', 'technical', 'MACD DEA', 'MACD DEA'),
  factor('macd', 'technical', 'MACD 柱', 'MACD histogram'),
  factor('macdCross', 'technical', 'MACD 金叉', 'MACD bullish cross', 'boolean'),
  factor('macdBottomDivergence', 'technical', 'MACD底背离', 'MACD bullish divergence', 'boolean'),
  factor('kdjCross', 'technical', 'KDJ 金叉', 'KDJ bullish cross', 'boolean'),
  factor('bollUpper', 'technical', 'BOLL 上轨', 'BOLL upper'),
  factor('bollMiddle', 'technical', 'BOLL 中轨', 'BOLL middle'),
  factor('bollLower', 'technical', 'BOLL 下轨', 'BOLL lower'),
  factor('bullishMa', 'technical', '均线多头排列', 'Bullish MA alignment', 'boolean'),
  factor('breakout20', 'technical', '突破20日最高价', '20-day breakout', 'boolean'),
  factor('positiveDays', 'technical', '连续上涨天数', 'Consecutive rising sessions'),
  factor('bullishCandleDays', 'technical', '连续阳线天数', 'Consecutive bullish candles'),
  factor('bias6', 'technical', 'BIAS6', 'BIAS6'),
  factor('volume', 'volume', '成交量（股）', 'Volume (shares)'),
  factor('amount', 'volume', '成交额（亿元）', 'Turnover (CNY 100m)'),
  factor('turnoverRate', 'volume', '换手率（%）', 'Turnover rate (%)'),
  factor('volumeRatio', 'volume', '量比（5日）', 'Volume ratio (5 sessions)'),
  ...[5, 10, 20].map((n) => factor('volumeMa' + n, 'volume', n + '日均量', n + '-day average volume')),
  factor('roe', 'financial', 'ROE（%）', 'ROE (%)'),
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
  factor('intradayRatio', 'intraday', '同时段量比', 'Same-time volume ratio'),
  factor('intradayTrend', 'intraday', '尾盘30分钟涨幅（%）', 'Last 30-minute return (%)'),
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
  conditions: ConditionGroup
  weights: FactorWeight[]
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
  conditions: { logic: 'and', conditions: [] },
  weights: [],
  sort: { factor: 'amount', direction: 'desc' },
  limit: 100,
  markets: [],
  codes: [],
  mode: 'daily',
})
export interface TailConfig {
  enabled: boolean
  floatMin: number
  floatMax: number
  changeMin: number
  changeMax: number
  openMax: number
  volumeMin: number
  volumeMax: number
  limit: number
  weights: { volumePrice: number; trend: number; intraday: number; volume: number }
}
export const defaultTailConfig: TailConfig = {
  enabled: true,
  floatMin: 50,
  floatMax: 100,
  changeMin: 2,
  changeMax: 5,
  openMax: 3,
  volumeMin: 1.2,
  volumeMax: 2,
  limit: 5,
  weights: { volumePrice: 30, trend: 25, intraday: 25, volume: 20 },
}
export function tailStrategy(settings = defaultTailConfig): StrategyDefinition {
  return {
    ...defaultStrategy(),
    name: 'tail',
    mode: 'tail',
    limit: settings.limit,
    conditions: {
      logic: 'and',
      conditions: [
        condition('isSt', 'eq', false),
        condition('floatCap', 'between', settings.floatMin, settings.floatMax),
        condition('changePct', 'between', settings.changeMin, settings.changeMax),
        condition('openPct', 'lte', settings.openMax),
        condition('intradayRatio', 'between', settings.volumeMin, settings.volumeMax),
        condition('bullishMa', 'eq', true),
        condition('volumeTrend', 'eq', true),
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
    conditions: { logic: 'and', conditions: [condition('isSt', 'eq', false), ...conditions] },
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
export interface BacktestResult {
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
  period: string
  disclosed: string
  shares: number | null
  ratio: number | null
  marketValue: number | null
  change: number | null
  rank: number | null
  status: 'new' | 'increase' | 'decrease' | 'unchanged' | 'exit' | 'unknown'
}
export interface TailResult {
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
}
