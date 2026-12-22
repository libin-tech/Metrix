import { Problem } from './core.js'
import type { Store } from './store.js'

export const jitter = (delay: number) => Math.ceil(delay * (1 + Math.random() * 0.5))

export function transientSourceFailure(error: unknown) {
  const message = error instanceof Error ? error.message : String(error)
  return /HTTP (?:403|408|425|429|5\d\d)\b|限流|风控|访问受限|请求受限|暂停请求|连接|超时|暂不可用|数据源失败|请求失败|查询失败|下载失败|获取失败|响应格式|未返回有效数据|尚未就绪|待补齐|待数据源恢复|服务暂不可用|timeout|ECONN|ENET|EHOST|fetch failed|source (?:failure|unavailable)|rate.?limit|too many requests/i.test(message)
}

export function retryAfter(error: unknown) {
  return error instanceof Problem ? error.retryAt ?? 0 : 0
}

export function nextSyncRetry(attempt: number, earliest = 0) {
  const delay = [5, 15, 30, 60][Math.min(attempt, 3)] * 60_000
  return Math.max(Date.now() + jitter(delay), earliest ? earliest + jitter(30_000) : 0)
}

export class SourceCooldown {
  constructor(private db: Store, private key: string, private name: string) {}

  get until() {
    return Number(this.db.read(this.key)?.until ?? 0)
  }

  check() {
    const until = this.until
    if (Date.now() < until) throw new Problem(`${this.name} 数据源暂不可用，已暂停请求`, 503, until)
  }

  success() {
    const state = this.db.read(this.key)
    if (state && state.until <= Date.now() && state.failures) this.db.save(this.key, { until: 0, failures: 0 })
  }

  fail(error: unknown) {
    const state = this.db.read(this.key)
    const providerUntil = retryAfter(error)
    const earliest = providerUntil > Date.now() ? providerUntil + jitter(5000) : 0
    const activeUntil = state && state.until > Date.now() ? Number(state.until) : 0
    if (activeUntil && earliest > activeUntil) this.db.save(this.key, { ...state, until: earliest })
    if (activeUntil) return new Problem(`${this.name} 数据源暂不可用，已暂停请求`, 503, Math.max(activeUntil, earliest))
    const message = error instanceof Error ? error.message : String(error)
    const failures = Math.min(Number(state?.failures ?? 0) + 1, 6)
    const limited = /(?:HTTP|请求失败) (?:403|429)\b|风控|限流|访问受限|请求受限|rate.?limit/i.test(message)
    const delay = limited ? 5 * 60_000 : Math.min(5 * 60_000, 15_000 * 2 ** (failures - 1))
    const until = Math.max(Date.now() + jitter(delay), earliest)
    this.db.save(this.key, { until, failures })
    const detail = error instanceof Problem ? message : '数据源连接失败或响应异常'
    return new Problem(`${this.name} ${detail}，已暂停请求`, 503, until)
  }
}
