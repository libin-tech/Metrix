import { Logs } from './logs.js'
import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { randomBytes, createCipheriv, createDecipheriv } from 'node:crypto'
import { requireValue, stamp, type Row, id } from './core.js'

export type Entity = Row & { id: number; createTime: string; updateTime: string }
function entity(row: Row): Entity {
  return { ...JSON.parse(row.body), id: row.id, createTime: row.createTime, updateTime: row.updateTime }
}
export class Store {
  readonly sql: DatabaseSync
  readonly logs: Logs
  private readonly key: Buffer
  constructor(dir: string) {
    mkdirSync(dir, { recursive: true, mode: 0o700 })
    const file = join(dir, 'secret.key')
    if (!existsSync(file)) writeFileSync(file, randomBytes(32), { flag: 'wx', mode: 0o600 })
    this.key = readFileSync(file)
    requireValue(this.key.length === 32, '密钥文件无效')
    this.sql = new DatabaseSync(join(dir, 'metrix.db'))
    this.sql.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=3000;
 CREATE TABLE IF NOT EXISTS records(id INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,body TEXT NOT NULL CHECK(json_valid(body)),createTime TEXT NOT NULL,updateTime TEXT NOT NULL);
 CREATE INDEX IF NOT EXISTS bySession ON records(kind,json_extract(body,'$.sessionId'),id) WHERE kind='message';
 CREATE INDEX IF NOT EXISTS byKind ON records(kind,id);
 CREATE UNIQUE INDEX IF NOT EXISTS holdingCode ON records(json_extract(body,'$.accountId'),json_extract(body,'$.stockCode')) WHERE kind='holding';
 CREATE UNIQUE INDEX IF NOT EXISTS financialCode ON records(json_extract(body,'$.stockCode')) WHERE kind='financial-analysis';
 CREATE TABLE IF NOT EXISTS cache(key TEXT PRIMARY KEY,value TEXT NOT NULL,at INTEGER NOT NULL);
 CREATE TABLE IF NOT EXISTS research_cache(key TEXT PRIMARY KEY,value TEXT NOT NULL CHECK(json_valid(value)),expires_at INTEGER NOT NULL);
 CREATE INDEX IF NOT EXISTS research_cache_expiry ON research_cache(expires_at);`)
    this.logs = new Logs(this.sql)
    this.migrate()
  }
  private migrate() {
    if (Number(this.sql.prepare('PRAGMA user_version').get()?.user_version) >= 1) return
    const retired = JSON.stringify(['analysis', 'market-review', 'notification', 'news-source'])
    this.transaction(() => {
      this.sql.prepare('DELETE FROM records WHERE kind IN (SELECT value FROM json_each(?))').run(retired)
      this.sql.prepare(`
        DELETE FROM appLogs WHERE EXISTS (
          SELECT 1 FROM json_each(?) AS retired
          WHERE appLogs.task = retired.value OR appLogs.source = retired.value
             OR appLogs.path = '/api/' || retired.value OR appLogs.path GLOB '/api/' || retired.value || '/*'
             OR appLogs.source = '/api/' || retired.value OR appLogs.source GLOB '/api/' || retired.value || '/*'
        )
      `).run(retired)
      this.sql.exec("DELETE FROM cache WHERE key = 'scheduled'; PRAGMA user_version = 1;")
    })
  }
  transaction<T>(fn: () => T): T {
    this.sql.exec('BEGIN IMMEDIATE')
    try {
      const result = fn()
      this.sql.exec('COMMIT')
      return result
    } catch (e) {
      this.sql.exec('ROLLBACK')
      throw e
    }
  }
  list(kind: string) {
    return this.sql
      .prepare('SELECT * FROM records WHERE kind=? ORDER BY id DESC')
      .all(kind)
      .map(entity)
  }
  financialRecord(code: string) {
    const row = this.sql
      .prepare("SELECT * FROM records WHERE kind='financial-analysis' AND json_extract(body,'$.stockCode')=?")
      .get(code)
    return row && entity(row)
  }
  financialHistory() {
    return this.sql
      .prepare(
        `SELECT id, createTime, updateTime, json_extract(body,'$.stockCode') AS stockCode,
      json_extract(body,'$.stockName') AS stockName, json_extract(body,'$.status') AS status
      FROM records WHERE kind='financial-analysis' ORDER BY updateTime DESC, id DESC`,
      )
      .all()
  }
  chatResearch() {
    return this.sql.prepare(`
      SELECT id, createTime, json_extract(body,'$.title') AS title, json_extract(body,'$.revision') AS revision,
      json_extract(body,'$.tracking.enabled') AS tracking, json_extract(body,'$.tracking.history[0].checked') AS checked,
      json_extract(body,'$.tracking.history[0].failed') AS failed
      FROM records WHERE kind='chat-research' ORDER BY id DESC
    `).all()
  }
  messages(key: number) {
    this.get('session', key)
    return this.sql
      .prepare(
        "SELECT * FROM records WHERE kind='message' AND json_extract(body,'$.sessionId')=? ORDER BY id",
      )
      .all(key)
      .map(entity)
  }
  byStatus(kind: string, status: string) {
    return this.sql
      .prepare("SELECT * FROM records WHERE kind=? AND json_extract(body,'$.status')=? ORDER BY id DESC")
      .all(kind, status)
      .map(entity)
  }
  get(kind: string, key: unknown) {
    const row = this.sql.prepare('SELECT * FROM records WHERE kind=? AND id=?').get(kind, id.parse(key))
    requireValue(row, '记录不存在', 404)
    return entity(row)
  }
  create(kind: string, body: Row) {
    const now = stamp()
    return entity(
      this.sql
        .prepare('INSERT INTO records(kind,body,createTime,updateTime) VALUES(?,?,?,?) RETURNING *')
        .get(kind, JSON.stringify(body), now, now)!,
    )
  }
  update(kind: string, key: unknown, patch: Row) {
    const { id, createTime, updateTime, ...old } = this.get(kind, key)
    return entity(
      this.sql
        .prepare('UPDATE records SET body=?,updateTime=? WHERE id=? RETURNING *')
        .get(JSON.stringify({ ...old, ...patch }), stamp(), id)!,
    )
  }
  remove(kind: string, key: unknown) {
    const row = this.get(kind, key)
    this.sql.prepare('DELETE FROM records WHERE id=?').run(row.id)
  }
  read(key: string, ttl = Infinity): Row | undefined {
    const item = this.sql.prepare('SELECT value,at FROM cache WHERE key=?').get(key)
    if (item && Date.now() - Number(item.at) < ttl) return JSON.parse(String(item.value))
  }
  save(key: string, value: Row) {
    this.sql
      .prepare('INSERT OR REPLACE INTO cache(key,value,at) VALUES(?,?,?)')
      .run(key, JSON.stringify(value), Date.now())
  }
  seal(value: string) {
    const iv = randomBytes(12),
      cipher = createCipheriv('aes-256-gcm', this.key, iv)
    return Buffer.concat([iv, cipher.update(value, 'utf8'), cipher.final(), cipher.getAuthTag()]).toString(
      'base64',
    )
  }
  open(value: string) {
    const data = Buffer.from(value, 'base64'),
      cipher = createDecipheriv('aes-256-gcm', this.key, data.subarray(0, 12))
    cipher.setAuthTag(data.subarray(-16))
    return Buffer.concat([cipher.update(data.subarray(12, -16)), cipher.final()]).toString('utf8')
  }
}
