import type { FastifyInstance, FastifyRequest } from 'fastify'
import { beginExternal } from './external.js'
import { z } from 'zod'
export type Row = Record<string, any>
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
    readonly retryAt?: number,
  ) {
    super(message)
  }
}
export function requireValue(test: unknown, message: string, status = 400): asserts test {
  if (!test) throw new Problem(message, status)
}
export const stamp = (ms = Date.now()) => new Date(ms + 28800000).toISOString().slice(0, 19).replace('T', ' ')
export const date = (ms = Date.now()) => stamp(ms).slice(0, 10)
export const marketPeriod = (ms = Date.now()) => {
  const time = stamp(ms).slice(11, 16)
  return date(ms) + (time < '09:30' ? '-before' : time < '15:00' ? '-live' : '-closed')
}
export const id = z.coerce.number().int().positive().safe()
export const positive = z.coerce.number().finite().positive()
export const label = z.string().trim().min(1).max(256)
export function success(data: unknown) {
  return { code: 200, message: 'success', data: data ?? null, timestamp: Date.now() }
}
export function routes(app: FastifyInstance) {
  return (
    method: 'GET' | 'POST' | 'PUT' | 'DELETE',
    path: string,
    handler: (input: {
      body: unknown
      query: Record<string, string>
      params: Record<string, string>
      request: FastifyRequest
    }) => unknown,
  ) => {
    app.route({
      method,
      url: '/api/' + path,
      handler: async (request) =>
        success(
          await handler({
            body: request.body,
            params: request.params as Record<string, string>,
            query: request.query as Record<string, string>,
            request,
          }),
        ),
    })
  }
}
export type Route = ReturnType<typeof routes>
export function reason(e: unknown) {
  return e instanceof Problem ? e.message : '服务暂不可用，请检查配置或稍后重试'
}
export function retryAfterHeader(headers: Headers) {
  const retry = headers.get('Retry-After')
  const until = retry == null ? 0 : /^\d+$/.test(retry) ? Date.now() + Number(retry) * 1000 : Date.parse(retry)
  return Number.isFinite(until) && until > Date.now() ? until : undefined
}
export async function remote(url: string, opts: RequestInit = {}, deadline: number | AbortSignal = 15) {
  const timeout = typeof deadline === 'number' ? AbortSignal.timeout(deadline * 1000) : deadline
  const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout
  signal.throwIfAborted()
  const finish = beginExternal(opts.method ?? 'GET', url)
  let response: Response
  try {
    response = await fetch(url, { ...opts, signal, redirect: 'error' })
  } catch {
    const message = signal.aborted ? '请求已取消或超时' : '数据源连接失败'
    finish(null, message)
    throw new Problem('数据源连接失败或超时', 502)
  }
  const message = '上游服务返回 HTTP ' + response.status
  finish(response.status, response.ok ? null : message)
  if (!response.ok) throw new Problem(message, 502, retryAfterHeader(response.headers))
  return response
}
