import type { DatabaseSync, StatementSync } from 'node:sqlite'
import { researchCacheMs } from '../../shared/research.js'

interface CacheOptions<T> {
  expiresAt?: number
  accept?: (value: T) => boolean
}

export class ResearchCache {
  private readonly pending = new Map<string, Promise<unknown>>()
  private readonly deleteKey: StatementSync
  private readonly read: StatementSync
  private readonly write: StatementSync
  private readonly removeExpired: StatementSync
  private readonly removeFeed: StatementSync

  constructor(db: DatabaseSync) {
    this.deleteKey = db.prepare('DELETE FROM research_cache WHERE key=?')
    this.read = db.prepare('SELECT value, expires_at FROM research_cache WHERE key=? AND expires_at>?')
    this.write = db.prepare(`
      INSERT INTO research_cache(key,value,expires_at) VALUES(?,?,?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value, expires_at=excluded.expires_at
    `)
    this.removeExpired = db.prepare('DELETE FROM research_cache WHERE expires_at<=?')
    this.removeFeed = db.prepare('DELETE FROM research_cache WHERE key GLOB ?')
  }

  lookup<T>(key: string) {
    const previous = this.read.get(key, Date.now())
    return previous ? { data: JSON.parse(String(previous.value)) as T, expiresAt: Number(previous.expires_at) } : null
  }

  load<T>(key: string, fetch: () => Promise<T>, options: CacheOptions<T> = {}): Promise<T> {
    const previous = this.lookup<T>(key)
    if (previous) return Promise.resolve(previous.data)
    const pending = this.pending.get(key)
    if (pending) return pending as Promise<T>

    const request = fetch().then((data) => {
      const now = Date.now()
      const expiresAt = options.expiresAt ?? now + researchCacheMs
      if (this.pending.get(key) === request && expiresAt > now && (options.accept?.(data) ?? true)) {
        this.removeExpired.run(now)
        this.write.run(key, JSON.stringify(data), expiresAt)
      }
      return data
    }).finally(() => {
      if (this.pending.get(key) === request) this.pending.delete(key)
    })
    this.pending.set(key, request)
    return request
  }

  evict(key: string) {
    this.pending.delete(key)
    this.deleteKey.run(key)
  }

  invalidate(feed: string) {
    const prefix = feed + ':'
    this.removeFeed.run(prefix + '*')
    for (const key of this.pending.keys()) {
      if (key.startsWith(prefix)) this.pending.delete(key)
    }
  }
}
