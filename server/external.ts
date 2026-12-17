import { AsyncLocalStorage } from 'node:async_hooks'
import { modelDefaults } from '../shared/models.js'

type ExternalCall = {
  timestamp: number
  method: string
  path: string
  status: number | null
  durationMs: number
  message: string | null
}

// Each callback belongs to the initiating route or task and its own workspace database.
const observers = new AsyncLocalStorage<(entry: ExternalCall) => void>()
export function observeExternal<T>(record: (entry: ExternalCall) => void, run: () => T): T {
  return observers.run(record, run)
}

const templates: Record<string, string> = {
  'open.feishu.cn': '/open-apis/bot/v2/hook/:token',
  'qt.gtimg.cn': '/q=:codes',
}
const publicHosts = new Set([
  'fuyao.aicubes.cn',
  'api.bochaai.com',
  'vip.stock.finance.sina.com.cn',
  'datacenter-web.eastmoney.com',
  'push2ex.eastmoney.com',
  'emappdata.eastmoney.com',
  'search-api-web.eastmoney.com',
  'emweb.securities.eastmoney.com',
  'push2his.eastmoney.com',
  'web.ifzq.gtimg.cn',
  'ifzq.gtimg.cn',
])

function httpTarget(url: string) {
  if (!URL.canParse(url)) return '/*'
  const { hostname, host, pathname } = new URL(url)
  const model = Object.values(modelDefaults).find(({ endpoint }) => pathname.endsWith(endpoint))
  // Configured model gateways may embed credentials anywhere in their base path.
  if (model) return host + model.endpoint
  return host + (templates[hostname] ?? (publicHosts.has(hostname) ? pathname : '/*'))
}

export function beginExternal(method: string, target: string) {
  const record = observers.getStore()
  const timestamp = Date.now()
  const started = performance.now()
  return (status: number | null, message: string | null = null) => {
    if (!record) return
    const durationMs = Math.round(performance.now() - started)
    const path = method === 'TCP' ? target : httpTarget(target)
    record({ timestamp, method, path, status, durationMs, message })
  }
}
