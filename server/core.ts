import type { FastifyInstance, FastifyRequest } from 'fastify'
import { z } from 'zod'
export type Row = Record<string, any>
export class Problem extends Error {
  constructor(
    message: string,
    readonly status = 400,
  ) {
    super(message)
  }
}
export function requireValue(test: unknown, message: string, status = 400): asserts test {
  if (!test) throw new Problem(message, status)
}
export const stamp = (ms = Date.now()) => new Date(ms + 28800000).toISOString().slice(0, 19).replace('T', ' ')
export const date = (ms = Date.now()) => stamp(ms).slice(0, 10)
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
export async function remote(url: string, opts: RequestInit = {}, seconds = 15) {
  const timeout = AbortSignal.timeout(seconds * 1000)
  const signal = opts.signal ? AbortSignal.any([timeout, opts.signal]) : timeout
  const response = await fetch(url, { ...opts, signal, redirect: 'error' }).catch(() => {
    throw new Problem('数据源连接失败或超时', 502)
  })
  requireValue(response.ok, '上游服务返回 HTTP ' + response.status, 502)
  return response
}
