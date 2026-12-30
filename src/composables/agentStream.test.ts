import test from 'node:test'
import assert from 'node:assert/strict'
import { readAgentStream, restoreAgentMessage, updateStep, type Step } from './agentStream.ts'

function streamFromBytes(bytes: Uint8Array, size: number) {
  return new ReadableStream({
    start(controller) {
      for (let i = 0; i < bytes.length; i += size) controller.enqueue(bytes.slice(i, i + size))
      controller.close()
    },
  })
}

test('preserves UTF-8 JSON, CRLF and multi-line SSE across arbitrary chunks', async () => {
  const wire =
    ': ping\r\n\r\nevent: thinking\r\ndata: {"stage":"scope",\r\ndata: "content":"沪深A股"}\r\n\r\nevent: final\r\ndata: {"content":"茅台分析","delta":true}\r\n\r\nevent: done\r\ndata: {"status":"completed"}\r\n\r\n'
  const bytes = new TextEncoder().encode(wire)
  for (const size of [1, 2, 7, 23, bytes.length]) {
    const events: (string | undefined)[] = []
    const result = await readAgentStream(streamFromBytes(bytes, size), {
      onThinking: (data) => events.push(data.content),
      onFinal: (data) => events.push(data.content),
      onDone: (data) => events.push(data.status),
    })
    assert.deepEqual(events, ['沪深A股', '茅台分析', 'completed'])
    assert.equal(result.completed, true)
  }
})

test('reports an interrupted stream without done', async () => {
  await assert.rejects(
    readAgentStream(
      streamFromBytes(new TextEncoder().encode('event: thinking\ndata: {"content":"分析"}\n\n'), 1),
    ),
    /streamInterrupted/,
  )
})

test('abort cancels a stalled reader without a completion error', async () => {
  const controller = new AbortController()
  let cancelled = false
  const stream = new ReadableStream({
    cancel() {
      cancelled = true
    },
  })
  const promise = readAgentStream(stream, {}, controller.signal)
  controller.abort()
  assert.equal((await promise).aborted, true)
  assert.equal(cancelled, true)
})

test('does not expose legacy model reasoning when restoring history', () => {
  const restored = restoreAgentMessage({
    role: 'assistant',
    content: '【思考过程】私密推理【综合分析报告】公开回复',
    steps: '[{"title":"行情获取","elapsed":100}]',
  })
  assert.ok('status' in restored)
  assert.equal(restored.content, '公开回复')
  assert.equal(restored.steps[0].title, '行情获取')
  assert.equal(
    restoreAgentMessage({ role: 'assistant', content: '<think>私密推理</think>报告', steps: 'invalid' })
      .content,
    '报告',
  )
})

test('restores persisted terminal status separately from public steps', () => {
  const restored = restoreAgentMessage({
    role: 'assistant',
    content: '拒答',
    steps: JSON.stringify([
      { stage: 'intent', content: '识别中' },
      { stage: 'complete', state: 'refused' },
    ]),
  })
  assert.ok('status' in restored)
  assert.equal(restored.status, 'refused')
  assert.equal(restored.steps.length, 1)
})

test('source snapshots and citation status survive split SSE frames and history restore', async () => {
  const sources = [{id: 1, tool: 'quote' as const, asOf: '2025-01-02', facts: ['现价 20 CNY']}]
  const wire = 'event: sources\ndata: '+JSON.stringify({sources})+'\n\nevent: done\ndata: {"citationWarning":true}\n\n'
  const events: unknown[] = []
  await readAgentStream(streamFromBytes(new TextEncoder().encode(wire), 1), {
    onSources: data => events.push(data.sources),
    onDone: data => events.push(data.citationWarning),
  })
  assert.deepEqual(events, [sources, true])
  const restored = restoreAgentMessage({role:'assistant', sources, citationWarning:true})
  assert.deepEqual(restored.sources, sources)
  assert.equal(restored.citationWarning, true)
})


test('running tool events update their original step even when requests finish out of order', () => {
  const steps: Step[]=[]
  for (const id of [1,2]) updateStep(steps,{stage:'tool', id, status:'running'})
  updateStep(steps,{stage:'tool',id:2,status:'failed',elapsed:15})
  updateStep(steps,{stage:'tool',id:1,status:'completed',elapsed:25})
  assert.deepEqual(steps.map(step=>[step.id,step.status,step.elapsed]), [[1,'completed',25],[2,'failed',15]])
})

test('progressively received evidence keeps stable citation ids and accepts a full replacement', async () => {
  const frame = (id: number, partial = true) =>
    'event: sources\ndata: ' + JSON.stringify({ partial, sources: [{id}] }) + '\n\n'
  const bytes = new TextEncoder().encode(frame(2) + frame(1) + frame(2) + frame(3,false) + 'event: done\ndata: {}\n\n')
  const ids: number[][] = []
  await readAgentStream(streamFromBytes(bytes,2),{onSources: ({sources}) => ids.push(sources.map(s=>s.id))})
  assert.deepEqual(ids,[[2],[1,2],[1,2],[3]])
})
