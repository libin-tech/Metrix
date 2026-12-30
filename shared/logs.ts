export const logLevels = ['info', 'warn', 'error'] as const
export const logViews = ['requests', 'external', 'errors'] as const
export const logLimit = 10000

export type LogLevel = (typeof logLevels)[number]
export type LogView = (typeof logViews)[number]
export type LogTask =
  'financial-analysis' | 'stockSync' | 'rotation' | 'portfolio' | 'dashboard' | 'quant-sync' | 'quant-backtest' | 'quant-scheduler' | 'quant-tail-history' | 'chat-tracking'
export interface LogEntry {
  id: number
  timestamp: number
  level: LogLevel
  task: LogTask | null
  source: string | null
  method: string | null
  path: string | null
  status: number | null
  durationMs: number | null
  message: string | null
}

export interface LogQuery {
  view: LogView
  level?: LogLevel
  start?: number
  end?: number
  page: number
  size: number
  beforeId?: number
}

export interface LogPage {
  records: LogEntry[]
  total: number
  beforeId: number
  endpoints?: { method: string; path: string; count: number }[]
}
