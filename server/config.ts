import { readFileSync } from 'node:fs'
import type { FastifyRequest } from 'fastify'
import { z } from 'zod'
import { secretFields, secretKinds, secretMask, type SecretKind } from '../shared/configSecrets.js'
import { fuyaoDefaults, maxRequestGapMs } from '../shared/fuyao.js'
import {
  defaultMaxTokens,
  protocols,
  modelDefaults,
  modelEndpoint,
  supportedProtocol,
} from '../shared/models.js'
import { label, requireValue, type Route, type Row } from './core.js'
import type { Store } from './store.js'

const modelSelection = z.object({ expectedActiveId: z.number().int().positive().nullable().optional() })
function checkModelSelection(body: unknown, configs: Row[]) {
  const { expectedActiveId } = modelSelection.parse(body)
  if (expectedActiveId === undefined) return
  const active = configs.find((item) => item.isActive && supportedProtocol(item.modelType))
  requireValue(expectedActiveId === (active?.id ?? null), '启用的模型已变更，请重新保存并确认', 409)
}

const activation = { isActive: z.boolean().default(true) }
const timing = {
  timeout: z.number().int().min(1).max(1800).default(60),
  apiKey: z.string().trim().nullish(),
  ...activation,
}
const modelFields = z.object({
  ...timing,
  modelName: label,
  modelType: z.enum(protocols),
  apiBaseUrl: z.string().trim().optional(),
  temperature: z.number().min(0).max(2).default(0.7),
  maxTokens: z.number().int().positive().max(1000000).default(defaultMaxTokens),
})
function validateModel(row: z.infer<typeof modelFields>) {
  const apiBaseUrl = row.apiBaseUrl ?? modelDefaults[row.modelType].baseUrl
  requireValue(modelEndpoint(row.modelType, apiBaseUrl), '模型地址无效')
  requireValue(row.modelType !== 'ANTHROPIC' || !!row.apiKey, '请填写 Anthropic API Key')
  return { ...row, apiBaseUrl }
}
export const aiSchema = modelFields.transform(validateModel)
export const testSchema = modelFields.extend({ id: z.number().int().positive().nullish() })
export type ModelConfig = z.infer<typeof aiSchema>
const source = {
  ...timing,
  apiUrl: z.url(),
  requestInterval: z.number().int().min(1).max(3600).default(30),
  remark: z.string().nullish(),
}
const schemas = {
  'ai-model': aiSchema,
  'market-data': z.object({
    ...source,
    apiUrl: z.enum([fuyaoDefaults.apiUrl, fuyaoDefaults.apiUrl + '/']),
    requestGapMs: z.number().int().min(0).max(maxRequestGapMs).default(fuyaoDefaults.requestGapMs),
    sourceName: z.literal('FUYAO'),
    dataType: label,
    apiKey: z.string().trim().min(1).max(4096),
  }),
  'news-source': z.object({
    ...source,
    apiUrl: z.enum(['https://api.bochaai.com', 'https://api.bochaai.com/']),
    sourceName: z.literal('BOCHA'),
    apiKey: z.string().trim().min(1).max(4096),
  }),
  notification: z.object({
    ...activation,
    channelType: z.literal('FEISHU'),
    webhookUrl: label,
    secret: z.string().nullish(),
  }),
}
const secretResources = {
  aiModel: 'ai-model',
  marketData: 'market-data',
  newsSource: 'news-source',
  notification: 'notification',
} as const satisfies Record<SecretKind, keyof typeof schemas>

const secretRequest = z
  .object({
    kind: z.enum(secretKinds),
    id: z.number().int().positive().safe(),
    field: z.enum(secretFields),
  })
  .strict()

// Docker forwards the host's loopback publication through the container's default IPv4 gateway.
function composeGateway() {
  if (!process.env.METRIX_LOOPBACK_PORT || process.platform !== 'linux') return
  try {
    const route = readFileSync('/proc/net/route', 'utf8')
      .split('\n')
      .map((line) => line.split(/\s+/))
      .find(([, dest]) => dest === '00000000')
    if (route?.[2]) return [...Buffer.from(route[2], 'hex').reverse()].join('.')
  } catch {
    return undefined
  }
}
const gateway = composeGateway()
function requireLocalEditor(request: FastifyRequest) {
  const { origin, host, forwarded, 'x-forwarded-for': proxy } = request.headers
  const localOrigin = origin && /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)
  const loopback = ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(request.ip)
  const published =
    gateway && request.ip === gateway && host?.endsWith(':' + process.env.METRIX_LOOPBACK_PORT)
  requireValue(localOrigin && !forwarded && !proxy && (loopback || published), '仅允许从本机设置页查看', 403)
}
function redact(row: Row) {
  const copy = { ...row }
  for (const field of secretFields) if (row[field]) copy[field] = secretMask
  return copy
}
export class Config {
  constructor(private db: Store) {}
  decode(row: Row) {
    const result = { ...row }
    for (const field of secretFields) if (row[field]) result[field] = this.db.open(row[field])
    return result
  }
  private record(kind: string, id: unknown) {
    const record = this.db.get(kind, id)
    requireValue(kind !== 'ai-model' || supportedProtocol(record.modelType), '记录不存在', 404)
    return record
  }
  private list(kind: string) {
    return this.db.list(kind).filter((row) => kind !== 'ai-model' || supportedProtocol(row.modelType))
  }
  active(kind: string): Row | undefined {
    const row = this.list(kind).find((r) => r.isActive)
    if (row) return this.decode(row)
  }
  resolve(kind: string, input: Row, key?: unknown) {
    const prev = key ? this.db.get(kind, key) : undefined
    const row = { ...input }
    for (const field of secretFields) {
      if (row[field] !== secretMask) continue
      requireValue(
        prev?.[field] &&
          prev.apiBaseUrl === input.apiBaseUrl &&
          prev.apiUrl === input.apiUrl &&
          prev.modelType === input.modelType,
        '变更服务地址或类型时请重新输入密钥',
      )
      row[field] = this.db.open(prev[field])
    }
    return row
  }
  register(route: Route, onMarketChange: () => void) {
    const db = this.db
    route('POST', 'settings/reveal', ({ body, request }) => {
      requireLocalEditor(request)
      const { kind, id, field } = secretRequest.parse(body)
      const record = this.record(secretResources[kind], id)
      requireValue(record[field], '未保存该字段', 404)
      return { value: db.open(record[field]) }
    })
    for (const [kind, schema] of Object.entries(schemas)) {
      const save = (body: unknown, key?: string) =>
        db.transaction(() => {
          const row = this.resolve(kind, schema.parse(body), key)
          for (const field of secretFields) if (row[field]) row[field] = db.seal(row[field])
          const configs = db.list(kind)
          if (kind === 'ai-model' && row.isActive) checkModelSelection(body, configs)
          for (const other of configs) {
            if (!row.isActive || !other.isActive || other.id === Number(key)) continue
            db.update(kind, other.id, { isActive: false })
          }
          const saved = key ? db.update(kind, key, row) : db.create(kind, row)
          if (kind === 'market-data') queueMicrotask(onMarketChange)
          return redact(saved)
        })
      route('GET', kind, () => this.list(kind).map(redact))
      route('GET', kind + '/active', () =>
        this.list(kind)
          .filter((r) => r.isActive)
          .map(redact),
      )
      route('GET', kind + '/:id', ({ params }) => redact(this.record(kind, params.id)))
      route('POST', kind, ({ body }) => save(body))
      route('PUT', kind + '/:id', ({ params, body }) => save(body, params.id))
      route('DELETE', kind + '/:id', ({ params }) => {
        db.remove(kind, params.id)
        if (kind === 'market-data') onMarketChange()
      })
    }
  }
}
