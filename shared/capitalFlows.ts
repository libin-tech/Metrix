export interface CapitalFlowQuery {
  start: string
  end: string
  code?: string
}

export interface ConnectFlow {
  date: string
  market: 'SH' | 'SZ' | 'total'
  tradedValue: number | null
  buyValue: number | null
  sellValue: number | null
  netBuyValue: number | null
}

export interface MarginFlow {
  date: string
  market: string
  financingBalance: number | null
  securitiesBalance: number | null
  combinedBalance: number | null
  financingBuy: number | null
  financingRepayment: number | null
  financingNetBuy: number | null
  securitiesShares: number | null
}

export interface CapitalFlowResult {
  query: CapitalFlowQuery
  connect: ConnectFlow[]
  margin: MarginFlow[]
  errors: ('connect' | 'margin')[]
}
