import type { ChatStudy, ChatSource, ChatStock, ChatScreen, ChatScope } from '../../shared/chat.ts'
export type Step = {id?: number, title?: string, stage: string, state?: string, content?: string, tool?: ChatSource['tool'], stock?: ChatStock, elapsed?: number, status?: string}
export function updateStep(steps: Step[], step: Step) {
  const index = steps.findIndex(item => item.status === 'running' && item.stage === step.stage && item.id === step.id)
  if (index === -1) steps.push(step)
  else steps[index] = step
}

export interface StreamCallbacks {
  onThinking?: (step: Step) => void
  onSources?: (data: {sources: ChatSource[]}) => void
  onFinal?: (data: {content: string, delta?: boolean, status?: string}) => void
  onDone?: (data: {status?: string, steps?: Step[], citationWarning?: boolean, citationIssues?: string[], questionId?: number, scope?: ChatScope, study?: ChatStudy, messageId?: number, revision?: string, screen?: ChatScreen}) => void
  onError?: (e: unknown) => void
}
/** Decode SSE frames across arbitrary network chunks, including CRLF and UTF-8 boundaries. */
export async function readAgentStream(stream: ReadableStream<Uint8Array>, callbacks: StreamCallbacks = {}, signal?: AbortSignal) {
  const reader = stream.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let completed = false
  const evidence = new Map<number, ChatSource>()
  function dispatch(frame: string) {
    const lines = frame.split(/\r?\n/)
    const event = lines.find(line => line.startsWith('event:'))?.slice(6).trim() || 'message'
    const data = lines.filter(line => line.startsWith('data:')).map(line => line.slice(5).replace(/^ /, '')).join('\n')
    if (!data && event !== 'done') return
    const handlers: Record<string, () => void> = {
      thinking: () => callbacks.onThinking?.(JSON.parse(data)),
      sources: () => {
        const frame: { partial?: boolean; sources: ChatSource[] } = JSON.parse(data)
        if (!frame.partial) evidence.clear()
        for (const source of frame.sources) evidence.set(source.id, source)
        callbacks.onSources?.({ sources: [...evidence.values()].sort((a,b) => a.id - b.id) })
      },
      final: () => callbacks.onFinal?.(JSON.parse(data)),
      done: () => { completed = true; callbacks.onDone?.(data ? JSON.parse(data) : {}) },
      error: () => { throw new Error(data.startsWith('"') ? JSON.parse(data) : data || 'streamError') }
    }
    handlers[event]?.()
  }
  function drain() {
    let separator
    while ((separator = /\r?\n\r?\n/.exec(buffer))) {
      const frame = buffer.slice(0, separator.index)
      buffer = buffer.slice(separator.index + separator[0].length)
      dispatch(frame)
    }
  }
  const cancelReader = () => { reader.cancel().catch(() => {}) }
  signal?.addEventListener('abort', cancelReader, { once: true })
  try {
    while (!completed && !signal?.aborted) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      drain()
    }
    buffer += decoder.decode()
    drain()
    if (!completed && !signal?.aborted) throw new Error('streamInterrupted')
    return { completed, aborted: !!signal?.aborted }
  } finally {
    signal?.removeEventListener('abort', cancelReader)
    await reader.cancel().catch(() => {})
    reader.releaseLock()
  }
}

export function restoreAgentMessage(msg: {role: string, steps?: Step[] | string, content?: string, sources?: ChatSource[], citationWarning?: boolean}) {
  if (msg.role === 'user') return {...msg}
  let steps: Step[] = []
  try {
    const parsed = typeof msg.steps === 'string' ? JSON.parse(msg.steps) : msg.steps
    if (Array.isArray(parsed)) steps = parsed
  } catch { steps = [] }
  // Legacy model reasoning is never displayed; only the old report and public tool steps survive.
  const marker = '【综合分析报告】'
  let content = msg.content || ''
  const reportIndex = content.indexOf(marker)
  if (reportIndex >= 0) content = content.slice(reportIndex + marker.length).trim()
  if (content.includes('【思考过程】')) content = ''
  content = content.replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, '')
  const status = steps.findLast(step => step.stage === 'complete')?.state || 'completed'
  return { ...msg, content, status, steps: steps.filter(step => step.stage !== 'complete'), streaming: false }
}
