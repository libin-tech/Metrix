import type { GenerationStats } from '../shared/researchBrief.js'
import type { FastifyInstance, FastifyRequest } from 'fastify'
import type { DatabaseSync } from 'node:sqlite'
import { z, ZodError } from 'zod'
import { logLevels, logLimit, logViews, type LogLevel, type LogTask, type LogEntry } from '../shared/logs.js'
import { observeExternal } from './external.js'
import { reason, type Route } from './core.js'

const number = z.coerce.number().int().nonnegative().safe()
const filters = z
  .object({
    view: z.enum(logViews).default('requests'),
    level: z.enum(logLevels).optional(),
    start: number.optional(),
    end: number.optional(),
    page: number.min(1).max(logLimit).default(1),
    size: number.min(1).max(100).default(20),
    beforeId: number.optional(),
  })
  .strict()
  .refine(({ start, end }) => start == null || end == null || start <= end)

function summary(error: unknown) {
  if (error instanceof ZodError) return '参数不正确'
  // Only application-defined errors have public messages. Never persist raw exception text.
  return reason(error).slice(0, 256)
}

const views = {
  requests: 'task IS NULL AND source IS NULL',
  external: 'source IS NOT NULL',
  errors: "level IN ('warn', 'error')",
}
const levels: Record<number, LogLevel> = { 4: 'warn', 5: 'error' }

function logLevel(status: number | null, message?: string | null): LogLevel {
  return levels[Math.floor((status ?? 0) / 100)] ?? (message ? 'error' : 'info')
}

export class Logs {
  private generations = new WeakMap<FastifyRequest, GenerationStats>()
  generation(request: FastifyRequest) {
    const stats: GenerationStats = { attempts: 0, inputChars: 0, tokens: 0, elapsedMs: 0, failures: [] }
    this.generations.set(request, stats)
    return stats
  }
  private failures = new WeakMap<FastifyRequest, string>()
  private readonly insert
  private readonly prune

  constructor(private sql: DatabaseSync) {
    sql.exec(`CREATE TABLE IF NOT EXISTS appLogs(
      id INTEGER PRIMARY KEY AUTOINCREMENT, timestamp INTEGER NOT NULL, level TEXT NOT NULL,
      task TEXT, method TEXT, path TEXT, status INTEGER, durationMs INTEGER, message TEXT);
      CREATE INDEX IF NOT EXISTS logsByTime ON appLogs(timestamp DESC,id DESC);
      CREATE INDEX IF NOT EXISTS logsByLevel ON appLogs(level,timestamp DESC,id DESC);`)
    const columns = sql.prepare('PRAGMA table_info(appLogs)').all()
    if (!columns.some((column) => column.name === 'source'))
      sql.exec('ALTER TABLE appLogs ADD COLUMN source TEXT')
    this.insert = sql.prepare(
      'INSERT INTO appLogs(timestamp,level,task,method,path,status,durationMs,message,source) VALUES(?,?,?,?,?,?,?,?,?)',
    )
    this.prune = sql.prepare('DELETE FROM appLogs WHERE id <= ?')
  }

  private write(entry: Partial<Omit<LogEntry, 'id'>> & { level: LogLevel }) {
    try {
      const { lastInsertRowid } = this.insert.run(
        entry.timestamp ?? Date.now(),
        entry.level,
        entry.task ?? null,
        entry.method ?? null,
        entry.path ?? null,
        entry.status ?? null,
        entry.durationMs ?? null,
        entry.message ?? null,
        entry.source ?? null,
      )
      if (Number(lastInsertRowid) > logLimit) this.prune.run(Number(lastInsertRowid) - logLimit)
    } catch {
      console.warn('日志写入失败')
    }
  }

  track<T>(source: string, run: () => T) {
    return observeExternal((entry) => {
      const level = logLevel(entry.status, entry.message)
      this.write({ ...entry, source, level })
    }, run)
  }

  failure(request: FastifyRequest, error: unknown) {
    this.failures.set(request, summary(error))
  }

  background(task: LogTask, error: unknown, level: 'warn' | 'error' = 'error') {
    this.write({ level, message: summary(error), task })
  }

  request(request: FastifyRequest, status: number, elapsedMs: number | null = null) {
    if (!request.url.startsWith('/api/') || request.routeOptions.url === '/api/logs') return
    const model = this.generations.get(request)
    const usage = model && model.attempts ? JSON.stringify(model) : undefined
    const message = [this.failures.get(request), usage].filter(Boolean).join(' · ') || undefined
    const level = logLevel(status, message)
    const route = request.routeOptions.url
    this.write({
      level,
      message,
      method: request.method,
      status,
      path: route?.startsWith('/api/') ? route : '/api/*',
      durationMs: elapsedMs === null ? null : Math.round(elapsedMs),
    })
  }

  private list(query: unknown) {
    const { view, level, start, end, page, size, beforeId } = filters.parse(query)
    // Anchor subsequent pages to the first result set while new requests arrive.
    const anchor = beforeId ?? Number(this.sql.prepare('SELECT MAX(id) AS id FROM appLogs').get()?.id ?? 0)
    const clauses = [views[view], 'id <= ?']
    const values: (number | string)[] = [anchor]
    for (const [clause, value] of [
      ['level = ?', level],
      ['timestamp >= ?', start],
      ['timestamp <= ?', end],
    ] as const) {
      if (value === undefined) continue
      clauses.push(clause)
      values.push(value)
    }
    const from = ' FROM appLogs WHERE ' + clauses.join(' AND ')
    const total = this.sql.prepare('SELECT COUNT(*) AS total' + from).get(...values)!.total
    const records = this.sql
      .prepare('SELECT *' + from + ' ORDER BY timestamp DESC,id DESC LIMIT ? OFFSET ?')
      .all(...values, size, (page - 1) * size)
    const endpoints =
      view === 'external'
        ? this.sql
            .prepare(
              'SELECT method,path,COUNT(*) AS count' +
                from +
                ' GROUP BY method,path ORDER BY count DESC,path,method',
            )
            .all(...values)
        : undefined
    return { records, total, beforeId: anchor, endpoints }
  }

  register(app: FastifyInstance, route: Route) {
    app.addHook('preHandler', (request, _reply, done) => {
      this.track(request.routeOptions.url ?? '/api/*', done)
    })
    app.addHook('onResponse', async (request, reply) => {
      this.request(request, reply.statusCode, reply.elapsedTime)
    })
    route('GET', 'logs', ({ query }) => this.list(query))
  }
}
