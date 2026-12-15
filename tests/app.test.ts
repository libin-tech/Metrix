import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { setTimeout as wait } from 'node:timers/promises'
import type { HTTPMethods } from 'fastify'
import { makeApp } from '../server/app.js'
import { resolvePlan } from '../server/portfolio.js'
import { aggregate, indexReturn } from '../server/market/rotation.js'
import { metrics } from '../server/market/market.js'
import { date } from '../server/core.js'
const fixture = async (t: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-test-'))
  const context = await makeApp(root, false)
  t.after(async () => {
    await context.app.close()
    rmSync(root, { recursive: true, force: true })
  })
  const call = async (method: HTTPMethods, url: string, payload?: object) => {
    const res = await context.app.inject({ method, url: '/api/' + url, payload })
    return res.json()
  }
  return { ...context, call, root }
}
test('all existing HTTP routes plus WebSocket and same-origin restriction', async (t) => {
  const { app } = await fixture(t)
  const paths = readFileSync('tests/endpoints.txt', 'utf8').trim().split('\n')
  assert.equal(new Set(paths).size, 75)
  for (const entry of paths) {
    const [method, url] = entry.split(' ')
    assert(app.hasRoute({ method: method as HTTPMethods, url }), entry)
  }
  assert(app.hasRoute({ method: 'GET', url: '/api/ws/market-dashboard' }))
  assert.equal(
    (await app.inject({ url: '/api/analysis', headers: { origin: 'https://example.org' } })).statusCode,
    403,
  )
  assert.equal((await app.inject('/ready')).statusCode, 200)
})
const marketSource = {
  sourceName: 'FUYAO',
  apiUrl: 'https://fuyao.aicubes.cn',
  apiKey: 'test-market-key',
  dataType: 'STOCK_QUOTE',
}
test('only an enabled saved Fuyao source allows requests, and credentials stay private', async (t) => {
  const { app, call, db, market } = await fixture(t)
  const ready = async () => (await app.inject('/ready')).json().marketConfigured
  const upstream = t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    assert.equal(new Headers(opts.headers).get('X-api-key'), marketSource.apiKey)
    assert.equal(url, marketSource.apiUrl + '/api/test')
    return Response.json({ code: 0, data: { item: [], timestamp: 1 } })
  })
  assert.equal(await ready(), false)
  assert.equal((await call('POST', 'stock-basic/sync')).data.configurationRequired, true)
  const { data } = await call('POST', 'market-data', { ...marketSource, isActive: false })
  assert.equal(data.requestGapMs, 1100)
  assert.equal(data.requestInterval, 30)
  assert.equal(data.apiKey, '********')
  assert(!JSON.stringify(db.list('market-data')).includes(marketSource.apiKey))
  assert.equal(await ready(), false)
  await assert.rejects(market.fu.get('test'), /Fuyao/)
  assert.equal(upstream.mock.callCount(), 0)
  db.save('basics', { items: [{ tsCode: '000001.SZ' }] })
  const path = 'market-data/' + data.id
  const enabled = { ...data, isActive: true, requestGapMs: 20, requestInterval: 5 }
  assert.equal((await call('PUT', path, enabled)).code, 200)
  assert.equal(await ready(), true)
  assert.equal((await call('GET', 'market-data/active')).data[0].requestGapMs, 20)
  await market.fu.get('test')
  await market.fu.get('test')
  assert.equal(upstream.mock.callCount(), 1)
  await call('PUT', path, data)
  assert.equal(await ready(), false)
  await assert.rejects(market.fu.get('test'), /Fuyao/)
  await call('PUT', path, enabled)
  await call('DELETE', path)
  assert.equal(await ready(), false)
  assert.equal(upstream.mock.callCount(), 1)
})
test('Fuyao enforces the saved request gap independently of its response cache', async (t) => {
  const { call, db, market } = await fixture(t)
  for (const requestGapMs of [-1, 1.5, 3600001]) {
    assert.equal((await call('POST', 'market-data', { ...marketSource, requestGapMs })).code, 400)
  }
  assert.equal((await call('POST', 'market-data', { ...marketSource, apiKey: ' ' })).code, 400)
  db.save('basics', { items: [{ tsCode: '000001.SZ' }] })
  const times: number[] = []
  t.mock.method(globalThis, 'fetch', async () => {
    times.push(Date.now())
    return Response.json({ code: 0, data: { item: [], timestamp: 1 } })
  })
  const { data } = await call('POST', 'market-data', { ...marketSource, requestGapMs: 40 })
  await Promise.all(['a', 'b', 'b', 'c'].map((path) => market.fu.get(path)))
  assert.equal(times.length, 3)
  assert(times[2] - times[0] >= 70)
  assert.equal((await call('PUT', 'market-data/' + data.id, { ...data, requestGapMs: 0 })).code, 200)
  await market.fu.get('a')
  assert.equal(times.length, 4)
})
test('model credentials are encrypted, redacted and pinned to their original endpoint', async (t) => {
  const { call, db } = await fixture(t)
  const config = {
    modelType: 'OPENAI',
    modelName: 'demo',
    apiKey: 'secret-sample',
    apiBaseUrl: 'https://example.org/v1',
  }
  const { data } = await call('POST', 'ai-model', config)
  assert.equal(data.apiKey, '********')
  assert(!JSON.stringify(db.list('ai-model')).includes(config.apiKey))
  assert.equal((await call('PUT', 'ai-model/' + data.id, data)).code, 200)
  assert.equal(
    (await call('PUT', 'ai-model/' + data.id, { ...data, apiBaseUrl: 'https://other.example' })).code,
    400,
  )
})
test('atomic holding batch, totals, plan validation and persistence', async (t) => {
  const { call, db, root, app } = await fixture(t)
  const account = (await call('POST', 'portfolio/accounts', { brokerName: 'A', realizedProfitLoss: 10 })).data
  const item = { stockName: 'Test', stockCode: '000001.SZ', cost: 8.123, quantity: 100 }
  const batch = 'portfolio/holdings/batch?accountId=' + account.id
  assert.equal((await call('POST', batch, [item, item])).code, 400)
  assert.equal(db.list('holding').length, 0)
  assert.equal((await call('POST', batch, [item])).code, 200)
  const key = db.list('holding')[0].id
  db.update('holding', key, { cachedPrice: 9.124 })
  assert.equal((await call('GET', 'portfolio/holdings')).data.accountSummary.cumulativeProfitLoss, 110.1)
  assert.equal(
    (
      await call('PUT', 'portfolio/holdings/' + key + '/take-profit-plan', {
        enabled: true,
        firstTargetPrice: 12,
        secondTargetPrice: 10,
      })
    ).code,
    400,
  )
  assert.equal((await call('POST', 'portfolio/holdings/take-profit-plans/default')).data, 1)
  assert.equal((await call('POST', 'portfolio/holdings/take-profit-plans/default')).data, 0)
  await app.close()
  const second = await makeApp(root, false)
  try {
    assert.equal(second.db.list('holding').length, 1)
    await second.app.inject({ method: 'DELETE', url: '/api/portfolio/accounts/' + account.id })
    assert.equal(second.db.list('holding').length, 0)
  } finally {
    await second.app.close()
  }
})
test('trailing alert remains set after a rebound', () => {
  const plan = resolvePlan({ enabled: true, secondTargetPrice: 20, trailingDrawdownPercent: 8 }, 25)
  assert.equal(plan.status, 'TRACKING')
  const hit = resolvePlan(plan, 23)
  assert.equal(hit.status, 'TRAILING_STOP_TRIGGERED')
  assert.equal(resolvePlan(hit, 26).status, hit.status)
})
test('industry net in 100m CNY, leader tie-break, prior five sessions, rejection on missing data', () => {
  const days = [8, 9, 10, 11, 14].map((d) => ({ date_ms: Date.UTC(2026, 11, d), close_price: d }))
  const members = [
    { thscode: '000001.SZ', name: 'One' },
    { thscode: '000002.SZ', name: 'Two' },
  ]
  const quotes = members.map((r) => ({ ...r, volume: 100, last_price: 25, price_change_ratio_pct: 1 }))
  const flows = members.map((r) => ({
    symbol: 'sz' + r.thscode.slice(0, 6),
    r0_in: 100,
    r0_out: 10,
    r0_net: 90,
  }))
  const code = '881101.TI',
    q = { thscode: code, last_price: 16, prev_price: 14, price_change_ratio_pct: 2 }
  const run = () =>
    aggregate(
      [{ thscode: code, name: 'A' }],
      new Map([[code, members]]),
      [q],
      [{ thscode: code, item: days }],
      quotes,
      flows,
      '2026-12-15',
    )
  const sector = run().sectors[0]
  assert.equal(sector.five, 100)
  assert.equal(sector.leader, 'One')
  assert.equal(sector.net, 180 / 1e8)
  assert.throws(() => indexReturn(q, days.slice(1), '2026-12-15'))
  flows.pop()
  assert.throws(run)
})
test('metrics use full windows and track peak to trough', () => {
  const m = metrics(Array.from({ length: 21 }, (_, i) => ({ close: i === 20 ? 75 : 100, amount: 50 })))
  assert.equal(m.maxDrawdown1M, -25)
  assert.equal(m.ma30, null)
  assert.equal(m.ma5, 95)
})
test('SSE generation, regeneration and persisted messages using a local mock', async (t) => {
  const { call, app } = await fixture(t)
  await call('POST', 'ai-model', {
    modelType: 'OPENAI',
    modelName: 'mock',
    apiBaseUrl: 'http://localhost/v1',
  })
  t.mock.method(
    globalThis,
    'fetch',
    async () => new Response('data: {"choices":[{"delta":{"content":"测试"}}]}\n\ndata: [DONE]\n\n'),
  )
  const { data } = await call('POST', 'chat/session', { sessionName: 'test' })
  const sessionId = data.id
  for (const [url, payload] of [
    ['/api/chat/send', { sessionId, content: '你好' }],
    ['/api/chat/session/' + sessionId + '/regenerate', undefined],
  ] as const) {
    const result = await app.inject({ method: 'POST', url, payload })
    assert.match(result.body, /event: thinking[\s\S]+event: final[\s\S]+测试[\s\S]+event: done/)
  }
  const rows = (await call('GET', 'chat/session/' + sessionId + '/messages')).data
  assert.deepEqual(
    rows.map((r: { content: string }) => r.content),
    ['你好', '测试'],
  )
})
test('queued review resumes on startup and is accessible by cursor', async (t) => {
  const { jobs, db, call, market, models } = await fixture(t)
  const day = date(Date.now() - 86400000)
  db.create('market-review', { status: 'REVIEWING', reviewDate: day })
  t.mock.method(market, 'history', async () => ({ sh000001: [{ date: day }] }))
  t.mock.method(market, 'insights', async () => ({ dragonTiger: [], limitPools: {} }))
  t.mock.method(models, 'run', async () => ({ content: 'review' }))
  jobs.start()
  await wait(10)
  assert.equal((await call('GET', 'market-review/cursor')).data.items[0].status, 'COMPLETED')
})

test('the provider rejects duplicate pages and does not overwrite the instrument cache', async (t) => {
  const { market, db } = await fixture(t)
  db.save('basics', { items: [{ tsCode: '000001.SZ', symbol: '000001', name: 'Old' }] })
  const row = { asset_type: 'a-share', thscode: '000001.SZ', ticker: '000001', name: 'New' }
  t.mock.method(market.fu, 'configured', () => true)
  t.mock.method(market.fu, 'get', async () => ({ item: [row], total: 2 }))
  await assert.rejects(market.fu.sync())
  assert.equal(market.fu.basics()[0].name, 'Old')
})
test('empty portfolios skip the upstream anomaly request', async (t) => {
  const { call, market } = await fixture(t)
  t.mock.method(market.fu, 'configured', () => true)
  const upstream = t.mock.method(market.fu, 'get', async () => ({ item: [], timestamp: Date.now() }))
  assert.deepEqual((await call('GET', 'market-workbench/anomalies')).data.items, [])
  assert.equal(upstream.mock.callCount(), 0)
})
test('anomalies include only held tickers across all accounts, including beyond the workbench preview', async (t) => {
  const { call, market } = await fixture(t)
  const first = (await call('POST', 'portfolio/accounts', { brokerName: 'A' })).data
  const second = (await call('POST', 'portfolio/accounts', { brokerName: 'B' })).data
  const item = { stockName: 'Test', stockCode: '000001.SZ', cost: 8, quantity: 100 }
  await call('POST', 'portfolio/holdings', { ...item, accountId: first.id })
  const others = Array.from({ length: 8 }, (_, i) => ({ ...item, stockCode: `${600000 + i}.SH` }))
  await call('POST', 'portfolio/holdings/batch?accountId=' + second.id, others)
  t.mock.method(market.fu, 'configured', () => true)
  t.mock.method(market.fu, 'get', async () => ({
    timestamp: Date.now(),
    item: [
      { thscode: ' 000001.sz ', tag_name: 'A' },
      { thscode: '000001.SH' },
      { stock_name: 'Test' },
      { thscode: '600007.SH' },
      { thscode: '000001.SZ', tag_name: 'B' },
    ],
  }))
  const anomalies = async () => (await call('GET', 'market-workbench/anomalies')).data.items
  assert.deepEqual(await anomalies(), [
    { thscode: '000001.SZ', tag_name: 'A' },
    { thscode: '600007.SH' },
    { thscode: '000001.SZ', tag_name: 'B' },
  ])
  await call('DELETE', 'portfolio/accounts/' + first.id)
  assert.deepEqual(await anomalies(), [{ thscode: '600007.SH' }])
})
test('repeated price requests share a result and polling returns persisted valuations', async (t) => {
  const { call, market } = await fixture(t)
  const { data } = await call('POST', 'portfolio/accounts', { brokerName: 'A' })
  await call('POST', 'portfolio/holdings', {
    accountId: data.id,
    stockCode: '000001.SZ',
    stockName: 'One',
    quantity: 10,
    cost: 3.12,
  })
  t.mock.method(market.fu, 'configured', () => true)
  const stock = t.mock.method(market.fu, 'stocks', async () => {
    await wait(50)
    return { timestamp: Date.now(), item: [{ thscode: '000001.SZ', last_price: 3.42 }] }
  })
  const first = await call('POST', 'portfolio/holdings/refresh-prices', {})
  await call('POST', 'portfolio/holdings/refresh-prices', {})
  assert.equal(stock.mock.callCount(), 1)
  await wait(70)
  const key = first.data[0].id
  const result = await call('POST', 'portfolio/holdings/poll-refreshed', [key])
  assert.equal(result.data[key].profitLossAmount, 3)
  assert.equal((await call('GET', 'portfolio/holdings')).data.summary.totalMarketValue, 34.2)
})
test('stop request aborts the model call and persists the interrupted status', async (t) => {
  const { call, app, models } = await fixture(t)
  await call('POST', 'ai-model', {
    modelType: 'OPENAI',
    modelName: 'mock',
    apiBaseUrl: 'http://localhost/v1',
  })
  const sessionId = (await call('POST', 'chat/session', { sessionName: 'stop' })).data.id
  const started = Promise.withResolvers<void>()
  t.mock.method(models, 'run', (_: unknown, options: { signal: AbortSignal }) => {
    started.resolve()
    return new Promise((_, reject) =>
      options.signal.addEventListener('abort', () => reject(Error('stopped'))),
    )
  })
  const result = app
    .inject({ url: '/api/chat/send', method: 'POST', payload: { sessionId, content: 'hello' } })
    .then((r) => r.body)
  await started.promise
  await call('POST', 'chat/session/' + sessionId + '/stop', {})
  assert.match(await result, /"status":"stopped"/)
  const messages = (await call('GET', 'chat/session/' + sessionId + '/messages')).data
  assert.equal(messages.at(-1).steps.at(-1).state, 'stopped')
})

const anthropic = {
  modelName: 'claude-test',
  modelType: 'ANTHROPIC',
  apiBaseUrl: 'https://gateway.example/proxy/v1',
  apiKey: 'sample-only',
  maxTokens: 8192,
}
const openai = {
  modelName: 'openai-test',
  modelType: 'OPENAI',
  apiKey: 'openai-sample',
  apiBaseUrl: 'https://gateway.example/v1/chat/completions/',
}

test('model selection accepts only supported protocols and switches the active model atomically', async (t) => {
  const { call, models, db } = await fixture(t)
  db.create('ai-model', { modelType: 'UNSUPPORTED', isActive: true })
  assert.throws(() => models.current())
  assert.equal((await call('GET', 'ai-model')).data.length, 0)
  const first = (await call('POST', 'ai-model', openai)).data
  for (const patch of [
    { modelType: 'UNKNOWN' },
    { apiKey: '' },
    { apiBaseUrl: openai.apiBaseUrl },
    { maxTokens: 0 },
  ]) {
    const res = await call('POST', 'ai-model', { ...anthropic, ...patch })
    assert.equal(res.code, 400)
  }
  assert.equal(models.current().modelType, 'OPENAI')
  const second = (await call('POST', 'ai-model', anthropic)).data
  assert.equal(second.apiKey, '********')
  assert.deepEqual((await call('GET', 'ai-model/active')).data, [second])
  assert.equal(models.current().modelType, 'ANTHROPIC')
  assert.equal((await call('PUT', 'ai-model/' + second.id, { ...first, id: second.id })).code, 400)
  assert.equal((await call('PUT', 'ai-model/' + first.id, first)).code, 200)
  assert.equal(models.current().modelName, openai.modelName)
})

test('OpenAI uses Chat Completions with Bearer auth, system role and usage', async (t) => {
  const { call, models } = await fixture(t)
  await call('POST', 'ai-model', openai)
  t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    assert.equal(url, 'https://gateway.example/v1/chat/completions')
    const headers = new Headers(opts.headers)
    assert.equal(headers.get('authorization'), 'Bearer ' + openai.apiKey)
    assert.equal(headers.has('x-api-key'), false)
    const body = JSON.parse(String(opts.body))
    assert.equal(body.messages[0].role, 'system')
    assert.equal(body.stream, false)
    assert.equal(body.temperature, 0.7)
    assert(!('max_tokens' in body))
    return Response.json({ choices: [{ message: { content: 'OK' } }], usage: { total_tokens: 13 } })
  })
  const answer = await models.run([
    { role: 'system', content: 'instructions' },
    { role: 'user', content: 'hello' },
  ])
  assert.deepEqual(answer, { content: 'OK', tokens: 13 })
})

test('Anthropic connection test and analysis use native Messages and encrypted credentials', async (t) => {
  const { call, models } = await fixture(t)
  const saved = (await call('POST', 'ai-model', anthropic)).data
  const requests: Record<string, unknown>[] = []
  t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    assert.equal(url, anthropic.apiBaseUrl + '/messages')
    const headers = new Headers(opts.headers)
    assert.equal(headers.get('x-api-key'), anthropic.apiKey)
    assert.equal(headers.get('anthropic-version'), '2023-06-01')
    assert.equal(headers.has('authorization'), false)
    const body = JSON.parse(String(opts.body))
    assert.equal(body.max_tokens, 8192)
    assert.equal(body.stream, false)
    assert(!('temperature' in body))
    requests.push(body)
    return Response.json({
      content: [
        { type: 'thinking', thinking: 'internal' },
        { type: 'text', text: 'Hi' },
        { type: 'text', text: '!' },
      ],
      usage: { input_tokens: 4, output_tokens: 2 },
    })
  })
  assert.equal((await call('POST', 'ai-model/test', saved)).code, 200)
  assert.equal(
    (await call('POST', 'ai-model/test', { ...saved, apiBaseUrl: 'https://other.example' })).code,
    400,
  )
  const answer = await models.run([
    { role: 'system', content: 'first' },
    { role: 'system', content: 'second' },
    { role: 'user', content: 'question' },
  ])
  assert.deepEqual(answer, { content: 'Hi!', tokens: 6 })
  assert.equal(requests.length, 2)
  assert.equal(requests[1].system, 'first\n\nsecond')
  assert.deepEqual(requests[1].messages, [{ role: 'user', content: 'question' }])
})

test('Anthropic streaming handles split UTF-8, ignores non-text blocks, and counts cumulative usage once', async (t) => {
  const { call, app } = await fixture(t)
  await call('POST', 'ai-model', { ...anthropic, apiBaseUrl: 'https://api.anthropic.com' })
  const { data } = await call('POST', 'chat/session', { sessionName: 'Demo' })
  t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    assert.equal(url, 'https://api.anthropic.com/v1/messages')
    const body = JSON.parse(String(opts.body))
    assert.equal(body.stream, true)
    assert(body.system)
    assert.equal(body.messages[0].role, 'user')
    const frames = [
      { type: 'message_start', message: { usage: { input_tokens: 10, output_tokens: 1 } } },
      { type: 'content_block_delta', delta: { type: 'thinking_delta', thinking: 'private' } },
      { type: 'ping' },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: '行' } },
      { type: 'content_block_delta', delta: { type: 'text_delta', text: '情' } },
      { type: 'message_delta', usage: { output_tokens: 5 } },
      { type: 'message_stop' },
    ]
    const bytes = new TextEncoder().encode(
      frames
        .map((frame) => 'event: ' + frame.type + '\r\ndata: ' + JSON.stringify(frame) + '\r\n\r\n')
        .join(''),
    )
    return new Response(
      new ReadableStream({
        start(controller) {
          for (const b of bytes) controller.enqueue(Uint8Array.of(b))
          controller.close()
        },
      }),
    )
  })
  const response = await app.inject({
    method: 'POST',
    url: '/api/chat/send',
    payload: { sessionId: data.id, content: 'hello' },
  })
  assert.match(response.body, /event: final[\s\S]*行情[\s\S]*event: done/)
  assert(!response.body.includes('private'))
  const messages = (await call('GET', 'chat/session/' + data.id + '/messages')).data
  assert.equal(messages.at(-1).tokens, 15)
  assert.equal(messages.at(-1).content, '行情')
})

test('Anthropic interrupted and error streams cannot be mistaken for success', async (t) => {
  const { models, call } = await fixture(t)
  await call('POST', 'ai-model', { ...anthropic, apiBaseUrl: 'https://gateway.example/v1/messages' })
  const run = () => models.run([{ role: 'user', content: 'test' }], { delta: () => {} })
  const chunk = 'data: {"type":"content_block_delta","delta":{"type":"text_delta","text":"partial"}}\n\n'
  let input = chunk
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://gateway.example/v1/messages')
    return new Response(input)
  })
  await assert.rejects(run(), /中断/)
  input = chunk + 'event: error\ndata: {"type":"error","error":{"type":"overloaded_error"}}\n\n'
  await assert.rejects(run(), /模型服务返回错误/)
})
