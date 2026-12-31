export interface ResearchStock {
  stockCode: string
  stockName: string
  market: string
}

export interface CompanyProfile {
  name: string
  industry: string
  exchange: string
  listedOn: string
  headquarters: string
  business: string
  description: string
}

export interface Executive {
  id: string
  name: string
  position: string
  since: string
  education: string
  shares: number | null
}

export interface HolderCount {
  date: string
  count: number | null
  previousDate: string
  previousCount: number | null
  changePct: number | null
}

export interface HolderCountClose {
  date: string
  tradingDate: string
  close: number
}

export interface HolderChange {
  date: string
  start: string
  end: string
  name: string
  direction: string
  shares: number | null
  changePct: number | null
  afterPct: number | null
}

interface ShareholderHolding {
  date?: string | null
  rank: number | string
  holder_name: string
  holder_type?: string | null
  share_type?: string | null
  hold_num?: number | string | null
  change_num?: number | string | null
  change_ratio?: number | string | null
}

export interface FreeShareholder extends ShareholderHolding {
  free_holdnum_ratio?: number | string | null
}

export interface TopShareholder extends ShareholderHolding {
  total_holdnum_ratio: number | null
}

export const researchShareholderPeriodFeeds = ['topShareholders', 'institutionHoldings', 'fundHoldings'] as const
export type ResearchShareholderPeriodFeed = typeof researchShareholderPeriodFeeds[number]
export type ShareholderPeriods = Record<ResearchShareholderPeriodFeed, string[]>

export interface InstitutionHolding {
  type: string
  name: string
  count: number | null
  shares: number | null
  floatRatio: number | null
  totalRatio: number | null
}

export interface FundHolding {
  code: string
  name: string
  shares: number | null
  marketValue: number | null
  floatRatio: number | null
  totalRatio: number | null
  netAssetRatio: number | null
}

export interface ShareUnlock {
  date: string
  type: string
  shares: number | null
  floatRatio: number | null
  totalRatio: number | null
}

export interface EarningsAmounts {
  revenue: number | null
  parentProfit: number | null
  adjustedProfit: number | null
  grossMargin: number | null
  netMargin: number | null
}

export interface EarningsResults extends EarningsAmounts {
  revenueGrowth: number | null
  profitGrowth: number | null
  adjustedProfitGrowth: number | null
}

export interface QuarterlyEarnings extends EarningsResults {
  revenueQuarterGrowth: number | null
  profitQuarterGrowth: number | null
  adjustedProfitQuarterGrowth: number | null
}

export interface ResearchEvent {
  id: string
  title: string
  date: string
  summary?: string
  source?: string
  url?: string
  rating?: string
  dates?: { label: 'plan' | 'implementation' | 'record' | 'exDividend'; date: string }[]
  results?: EarningsResults
  quarterResults?: QuarterlyEarnings
}

export interface DividendEvent extends ResearchEvent {
  reportPeriod: string
  exDividendDate: string
  cashPerShare: number | null
  estimatedCashTotal: number | null
  basicEps: number | null
}

export const equityFundingKinds = ['fundingIpo', 'fundingAdditional', 'fundingRights'] as const

export interface EquityFundingRecord {
  kind: (typeof equityFundingKinds)[number]
  date: string
  noticeDate: string
  listingDate: string
  issuePrice: number | null
  issueShares: number | null
  netProceeds: number | null
}

export interface InstitutionReport extends ResearchEvent {
  institutionId: string
  targetLow: number | null
  targetHigh: number | null
}

export const eventCategories = ['earnings', 'news', 'dividends', 'announcements', 'reports'] as const
export const valuationMetrics = ['peTtm', 'pe', 'pb', 'pcf', 'marketCap'] as const

export type ValuationMetric = (typeof valuationMetrics)[number]
export type ValuationPoint = { date: string } & Record<ValuationMetric, number | null>

export interface ResearchQuote {
  quoteSource?: string
  historySource?: string
  dataTime: string
  quote: { lastPrice: number | null; changePct: number | null }
  bars: {
    timestamp: number
    date: string
    open: number
    high: number
    low: number
    close: number
    volume: number | null
    amount: number | null
  }[]
}

export interface ResearchPriceHistory {
  dataTime: string
  bars: { date: string; close: number; volume: number | null }[]
}

export interface FinancialReport {
  name: string
  periodEnd: string
  disclosed: string
  values: Record<string, number | null>
}

export type ResearchCacheMode = 'only' | 'load'
export interface ResearchSnapshot<T> {
  data: T
  expiresAt: number
}

export interface ResearchSeriesPoint {
  disclosed?: string
  date: string
  values: Record<string, number | null>
  caption?: string
}

export const businessDimensions = ['product', 'region', 'industry'] as const
export type BusinessDimension = typeof businessDimensions[number]

export const industryMetrics = ['marketCap', 'assets', 'revenue', 'netProfit', 'grossMargin', 'netMargin', 'roe'] as const
export type IndustryMetric = typeof industryMetrics[number]

export interface IndustryPeer {
  code: string
  name: string
  values: Record<IndustryMetric, number | null>
}

export interface IndustryPosition {
  classification: string[]
  reportPeriod: string | null
  quoteDate: string | null
  peers: IndustryPeer[]
}

export interface BusinessSegment {
  name: string
  revenue: number | null
  revenueShare: number | null
  grossMargin: number | null
  subtotal: boolean
}

export interface BusinessComposition {
  period: string
  dimensions: Record<BusinessDimension, BusinessSegment[]>
}

export interface InvestmentHighlight {
  title: string
  content: string
}

export interface ResearchData {
  profile: CompanyProfile | null
  executives: Executive[]
  holderCounts: HolderCount[]
  holderCountPrices: HolderCountClose[]
  holderChanges: HolderChange[]
  topFreeShareholders: FreeShareholder[]
  shareholderPeriods: ShareholderPeriods
  topShareholders: TopShareholder[]
  institutionHoldings: InstitutionHolding[]
  fundHoldings: FundHolding[]
  shareUnlocks: ShareUnlock[]
  earnings: ResearchEvent[]
  news: ResearchEvent[]
  dividends: ResearchEvent[]
  dividendHistory: DividendEvent[]
  equityFunding: EquityFundingRecord[]
  announcements: ResearchEvent[]
  reports: ResearchEvent[]
  institutionReports: InstitutionReport[]
  valuation: ValuationPoint[]
  valuationSnapshot: ValuationPoint | null
  quote: ResearchQuote
  strengthHistory: ResearchPriceHistory
  financials: FinancialReport[]
  cashFlows: ResearchSeriesPoint[]
  businessComposition: BusinessComposition | null
  industryPosition: IndustryPosition | null
  assetStructure: ResearchSeriesPoint[]
  profitabilityHistory: ResearchSeriesPoint[]
  expenseHistory: ResearchSeriesPoint[]
  investmentHighlights: InvestmentHighlight[]
  mainControl: ResearchSeriesPoint[]
  marketHeat: { attention: ResearchSeriesPoint[]; desire: ResearchSeriesPoint[] }
  capitalTrends: ResearchSeriesPoint[]
}

export type ResearchFeed = keyof ResearchData
export type ResearchSnapshotFeed = 'financials' | 'cashFlows' | 'assetStructure' | 'institutionReports' | 'quote' | 'strengthHistory'
  | 'investmentHighlights' | 'mainControl' | 'marketHeat' | 'capitalTrends' | 'dividendHistory' | 'valuation' | 'profitabilityHistory' | 'equityFunding'
  | 'businessComposition' | 'industryPosition' | 'expenseHistory'
  | 'holderCounts' | 'holderCountPrices' | 'shareholderPeriods' | ResearchShareholderPeriodFeed | 'shareUnlocks'
export const researchCacheMs = 86400000
