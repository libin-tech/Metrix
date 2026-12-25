import { modelEndpoint, type ModelProtocol } from '../../shared/models.js'
import { Problem, remote, requireValue, type Row } from '../core.js'
import type { ModelConfig } from '../config.js'

export type Message = { role: 'user' | 'assistant' | 'system'; content: string }
export type Generation = {
  reasoningEffort?: 'low'
  research?: boolean
  model?: ModelConfig
  signal?: AbortSignal
  delta?: (text: string) => void
}
interface Result {
  content: string
  tokens: number
}
interface Progress {
  complete: boolean
  input: number
  output: number
}
interface Adapter {
  headers: (config: ModelConfig) => Record<string, string>
  body: (config: ModelConfig, messages: Message[]) => Row
  result: (data: Row) => Result
  consume: (frame: Row, progress: Progress) => string | undefined
}

const openAI: Adapter = {
  headers: ({ apiKey }): Record<string, string> => (apiKey ? { Authorization: 'Bearer ' + apiKey } : {}),
  body: ({ temperature }, messages) => ({ messages, temperature }),
  result: (data) => ({ content: data.choices?.[0]?.message?.content, tokens: data.usage?.total_tokens ?? 0 }),
  consume(frame, progress) {
    const choice = frame.choices?.[0]
    if (choice?.finish_reason) progress.complete = true
    progress.output = frame.usage?.total_tokens ?? progress.output
    return choice?.delta?.content
  },
}

const anthropic: Adapter = {
  headers: ({ apiKey }) => ({ 'x-api-key': apiKey!, 'anthropic-version': '2023-06-01' }),
  body({ maxTokens }, history) {
    const system = history
      .filter((m) => m.role === 'system')
      .map((m) => m.content)
      .join('\n\n')
    const messages = history.filter((m) => m.role !== 'system' && m.content.trim())
    return { messages, system: system || undefined, max_tokens: maxTokens }
  },
  result(data) {
    const content = data.content
      ?.filter((block: Row) => block.type === 'text')
      .map((block: Row) => block.text)
      .join('')
    return { content, tokens: (data.usage?.input_tokens ?? 0) + (data.usage?.output_tokens ?? 0) }
  },
  consume(frame, progress) {
    const usage = frame.message?.usage ?? frame.usage
    // message_delta reports cumulative usage, including prior deltas.
    progress.input = usage?.input_tokens ?? progress.input
    progress.output = usage?.output_tokens ?? progress.output
    if (frame.type === 'message_stop') progress.complete = true
    if (frame.type === 'content_block_start' && frame.content_block?.type === 'text')
      return frame.content_block.text
    if (frame.type === 'content_block_delta' && frame.delta?.type === 'text_delta') return frame.delta.text
  },
}
const adapters: Record<ModelProtocol, Adapter> = { OPENAI: openAI, ANTHROPIC: anthropic }

// Keep UTF-8 decoder state across arbitrary transport chunks.
async function* eventData(body: ReadableStream<Uint8Array>) {
  let pending = ''
  const decoder = new TextDecoder()
  for await (const bytes of body) {
    pending += decoder.decode(bytes, { stream: true })
    const frames = pending.split(/\r?\n\r?\n/)
    pending = frames.pop()!
    for (const frame of frames) yield payload(frame)
  }
  yield payload(pending + decoder.decode())
}
function payload(frame: string) {
  return frame
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trimStart())
    .join('\n')
    .trim()
}

async function readStream(
  body: ReadableStream<Uint8Array>,
  protocol: ModelProtocol,
  delta: (text: string) => void,
): Promise<Result> {
  const progress = { complete: false, input: 0, output: 0 }
  const adapter = adapters[protocol]
  let content = ''
  for await (const data of eventData(body)) {
    if (!data) continue
    if (protocol === 'OPENAI' && data === '[DONE]') {
      progress.complete = true
      break
    }
    let frame: Row
    try {
      frame = JSON.parse(data)
    } catch {
      throw new Problem('模型返回了无效的流式数据', 502)
    }
    requireValue(!frame.error && frame.type !== 'error', '模型服务返回错误', 502)
    const chunk = adapter.consume(frame, progress)
    if (typeof chunk === 'string' && chunk) {
      content += chunk
      if (!/<think/i.test(content)) delta(chunk)
    }
    if (protocol === 'ANTHROPIC' && progress.complete) break
  }
  requireValue(progress.complete, '模型输出中断', 502)
  return { content, tokens: progress.input + progress.output }
}

export async function generate(model: ModelConfig, messages: Message[], options: Generation) {
  const adapter = adapters[model.modelType]
  const endpoint = modelEndpoint(model.modelType, model.apiBaseUrl)
  requireValue(endpoint, '模型地址无效')
  const body = JSON.stringify({
    model: model.modelName,
    reasoning_effort:
      model.modelType === 'OPENAI' &&
      (/^doubao-seed-2-2-turbo-/.test(model.modelName) ||
        (options.research &&
          ['deepseek-v4-flash-ga-260731', 'deepseek-v4-1-flash-economy-261214'].includes(model.modelName))) &&
      new URL(endpoint).hostname === 'ark.cn-beijing.volces.com'
        ? options.reasoningEffort
        : undefined,
    stream: !!options.delta,
    ...adapter.body(model, messages),
  })
  const timeout = AbortSignal.timeout(model.timeout * 1000)
  const signal = options.signal ? AbortSignal.any([options.signal, timeout]) : timeout
  let result: Result
  try {
    const response = await remote(
      endpoint,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...adapter.headers(model) },
        body,
      },
      signal,
    )
    requireValue(response.body, '模型响应为空', 502)
    result = options.delta
      ? await readStream(response.body, model.modelType, options.delta)
      : adapter.result((await response.json()) as Row)
  } catch (error) {
    if (timeout.aborted && signal.reason === timeout.reason) throw new Problem('模型生成超时', 504)
    throw error
  }
  const content =
    typeof result.content === 'string'
      ? result.content.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '').trim()
      : ''
  requireValue(content, '模型未返回正文', 502)
  return { ...result, content }
}
