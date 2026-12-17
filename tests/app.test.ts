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
import { closingSession, HomeCache } from '../server/market/home.js'
import { metrics } from '../server/market/market.js'
import { singleQuarterEarnings } from '../server/market/earnings.js'
import { logLimit, type LogEntry } from '../shared/logs.js'
import { date, remote } from '../server/core.js'
const fixture = async (t: TestContext) => {
  const root = mkdtempSync(join(tmpdir(), 'metrix-test-'))
  let context = await makeApp(root, false)
  t.after(async () => {
    await context.app.close()
    rmSync(root, { recursive: true, force: true })
  })
  const call = async (method: HTTPMethods, url: string, payload?: object) => {
    const res = await context.app.inject({ method, url: '/api/' + url, payload })
    return res.json()
  }
  const restart = async () => {
    await context.app.close()
    context = await makeApp(root, false)
    return context
  }
  return { ...context, call, root, restart }
}
test('all existing HTTP routes plus WebSocket and same-origin restriction', async (t) => {
  const { app } = await fixture(t)
  const paths = readFileSync('tests/endpoints.txt', 'utf8').trim().split('\n')
  assert.equal(new Set(paths).size, 85)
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
test('request and error logs filter inclusive times and levels without leaking payloads', async (t) => {
  const { call, app, db } = await fixture(t)
  let now = Date.now()
  t.mock.method(Date, 'now', () => now)
  app.get('/api/broken', async () => {
    throw new Error('private-exception')
  })
  await app.inject({ url: '/api/ai-model?key=private-query', headers: { authorization: 'private-header' } })
  now++
  await call('POST', 'settings/reveal', { apiKey: 'private-body' })
  await call('GET', 'analysis/9923581')
  await call('GET', 'private-url')
  now++
  await call('GET', 'broken')
  db.logs.background('rotation', new Error('private-task'))
  const page = (await call('GET', 'logs?size=2')).data
  assert.equal(page.total, 5)
  assert.equal(page.records[0].status, 500)
  assert.equal(page.records[0].level, 'error')
  assert.equal(page.records[1].path, '/api/*')
  assert.equal(page.records[1].status, 404)
  await call('GET', 'ai-model')
  const second = (await call('GET', 'logs?size=2&page=2&beforeId=' + page.beforeId)).data
  assert.equal(second.total, 5)
  assert.equal(second.records[0].path, '/api/analysis/:id')
  assert.equal(second.records[1].path, '/api/settings/reveal')
  assert.equal(second.records[1].method, 'POST')
  const errors = (await call('GET', 'logs?view=errors')).data
  assert.equal(errors.total, 5)
  assert.equal(errors.records[0].task, 'rotation')
  assert.equal(errors.records[1].path, '/api/broken')
  const warnings = (await call('GET', 'logs?view=errors&level=warn&start=' + (now - 1) + '&end=' + (now - 1)))
    .data
  assert.equal(warnings.total, 3)
  assert(warnings.records.every((row: LogEntry) => row.level === 'warn' && row.timestamp === now - 1))
  const all = (await call('GET', 'logs')).data
  assert.equal(all.total, 6)
  assert(all.records.every((row: LogEntry) => row.durationMs != null && row.durationMs >= 0))
  assert.doesNotMatch(JSON.stringify([all, errors]), /private-|9923581/)
  for (const query of ['level=debug', 'start=2&end=1', 'size=101', 'page=0', 'view=other']) {
    assert.equal((await call('GET', 'logs?' + query)).code, 400)
  }
  assert.equal((await call('GET', 'logs')).data.total, 6)
})

test('log history is bounded and survives reopening the database', async (t) => {
  const { db, root } = await fixture(t)
  db.transaction(() => {
    for (let i = 0; i <= logLimit; i++) db.logs.background('dashboard', null)
  })
  const { app } = await makeApp(root, false)
  try {
    const result = (await app.inject('/api/logs?view=errors&size=1&page=' + logLimit)).json().data
    assert.equal(result.total, logLimit)
    assert.equal(result.records[0].id, 2)
  } finally {
    await app.close()
  }
})

test('chat stream errors are logged even after the HTTP success status was sent', async (t) => {
  const { app, call, models } = await fixture(t)
  await call('POST', 'ai-model', openai)
  const sessionId = (await call('POST', 'chat/session', { sessionName: 'test' })).data.id
  t.mock.method(models, 'run', async () => {
    throw new Error('private-provider')
  })
  await app.inject({ method: 'POST', url: '/api/chat/send', payload: { sessionId, content: 'private-chat' } })
  const { data } = await call('GET', 'logs?view=errors&level=error')
  assert.equal(data.total, 1)
  assert.equal(data.records[0].status, 200)
  assert.equal(data.records[0].path, '/api/chat/send')
  assert.doesNotMatch(JSON.stringify(data), /private-/)
})
const marketSource = {
  sourceName: 'FUYAO',
  apiUrl: 'https://fuyao.aicubes.cn',
  apiKey: 'test-market-key',
  dataType: 'STOCK_QUOTE',
}
test('third-party requests use start time, exclude cache hits, and group across pages', async (t) => {
  const { app, call, db, market } = await fixture(t)
  const close = Date.parse('2026-12-16T15:00:00+08:00')
  let now = close - 10
  t.mock.method(Date, 'now', () => now)
  db.save('basics', { items: [{ tsCode: '000001.SZ' }] })
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    now += 10
    return Response.json({ code: 0, data: { item: [], timestamp: now } })
  })
  app.get('/api/probe/:id', async (req) =>
    market.fu.get('a-share/prices/snapshot?code=' + (req.params as { id: string }).id),
  )
  await call('POST', 'market-data', { ...marketSource, requestGapMs: 0 })
  await call('GET', 'probe/private-before')
  await call('GET', 'probe/private-after')
  await call('GET', 'probe/private-after')
  await call('GET', 'probe/private-other')
  assert.equal(fetch.mock.callCount(), 3)
  const query = 'logs?view=external&level=info&start=' + close + '&size=1'
  const { data } = await call('GET', query)
  assert.equal(data.total, 2)
  const path = 'fuyao.aicubes.cn/api/a-share/prices/snapshot'
  assert.deepEqual(data.endpoints, [{ method: 'GET', path, count: 2 }])
  assert.equal(data.records[0].source, '/api/probe/:id')
  assert.equal(data.records[0].timestamp, close + 10)
  assert.equal(data.records[0].status, 200)
  assert.equal(data.records[0].path, path)
  assert.equal((await call('GET', query + '&page=2')).data.records[0].timestamp, close)
  assert.equal((await call('GET', 'logs')).data.total, 5)
  assert.equal((await call('GET', 'logs?view=external')).data.total, 3)
  assert.doesNotMatch(JSON.stringify(data), /private-|test-market-key/)
})

test('third-party errors retain HTTP status or network failure without leaking secrets or mixing triggers', async (t) => {
  const { app, call, db } = await fixture(t)
  const hook = 'https://open.feishu.cn/open-apis/bot/v2/hook/private-key'
  const model = 'https://gateway.example/private-path/chat/completions'
  const quotes = 'https://qt.gtimg.cn/q=private-codes'
  const handlers: Record<string, () => Response> = {
    [hook]: () => new Response('private-body', { status: 429 }),
    [model]: () => new Response('private-body', { status: 503 }),
    [quotes]: () => {
      throw new Error('private-network')
    },
  }
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    await wait(url === hook ? 10 : 1)
    return handlers[url]()
  })
  app.get('/api/probe', () => remote(quotes))
  await call('POST', 'notification', { channelType: 'FEISHU', webhookUrl: hook })
  await Promise.all([
    call('POST', 'notification/test?title=private-title&content=private-content', {}),
    call('POST', 'ai-model/test', { ...openai, apiBaseUrl: model }),
    call('GET', 'probe'),
  ])
  const { data } = await call('GET', 'logs?view=external')
  assert.equal(data.total, 3)
  assert.deepEqual(
    data.records.map((row: LogEntry) => [row.status, row.level, row.path, row.source]).sort(),
    [
      [null, 'error', 'qt.gtimg.cn/q=:codes', '/api/probe'],
      [429, 'warn', 'open.feishu.cn/open-apis/bot/v2/hook/:token', '/api/notification/test'],
      [503, 'error', 'gateway.example/chat/completions', '/api/ai-model/test'],
    ],
  )
  assert.equal((await call('GET', 'logs?view=external&level=error')).data.total, 2)
  assert.equal((await call('GET', 'logs?view=errors')).data.total, 6)
  assert.doesNotMatch(JSON.stringify(db.sql.prepare('SELECT * FROM appLogs').all()), /private-|openai-sample/)
})

test('an upstream timeout logs the attempted request even when a background caller handles it', async (t) => {
  const { db, call } = await fixture(t)
  t.mock.method(
    globalThis,
    'fetch',
    (_url: string, options: RequestInit) =>
      new Promise((_resolve, reject) => {
        options.signal?.addEventListener('abort', () => reject(options.signal?.reason))
      }),
  )
  const timeout = db.logs.track('market-review', () =>
    remote('https://api.bochaai.com/v1/web-search', { method: 'POST' }, 0.005),
  )
  await Promise.all([assert.rejects(timeout, /超时/), wait(10)])
  const { data } = await call('GET', 'logs?view=external&level=error')
  assert.equal(data.total, 1)
  assert.equal(data.records[0].source, 'market-review')
  assert.equal(data.records[0].status, null)
  assert.match(data.records[0].message, /超时/)
})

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
  const model = t.mock.method(models, 'run', async (_messages: Parameters<typeof models.run>[0], _options?: Parameters<typeof models.run>[1]) => ({
    content: '```html\n<p onclick="bad()">指数<strong>上涨</strong> &amp; 放量</p><script>bad()</script><h2>风险</h2>\n```',
  }))
  jobs.start()
  await wait(10)
  const review = (await call('GET', 'market-review/cursor')).data.items[0]
  assert.equal(review.status, 'COMPLETED')
  assert.match(model.mock.calls[0].arguments[0][0].content, /HTML/)
  assert.equal(model.mock.calls[0].arguments[1]?.reasoningEffort, 'low')
  assert.equal(review.coreSummary, '<p>指数<strong>上涨</strong> &amp; 放量</p>')
  assert.equal(review.detail, review.coreSummary + '<h2>风险</h2>')
  assert.equal(review.summary, '指数上涨 & 放量')
  assert.deepEqual((await call('GET', 'market-review/' + review.id)).data, review)
})

test('analysis saves dated valuation, handles a missing feed and sends readable notifications', async (t) => {
  const { jobs, db, call, market, models } = await fixture(t)
  const stockCode = '600519.SH'
  const record = db.create('analysis', { stockCode, stockName: '样例', status: 'ANALYZING', pushToFeishu: true })
  const missing = db.create('analysis', { stockCode: '000002.SZ', status: 'ANALYZING' })
  t.mock.method(market, 'overview', async (code: string) => ({
    instrument: { industry: code === stockCode ? undefined : '房地产' },
    quote: { lastPrice: 123 },
    metrics: { macd: {} },
    bars: [],
    holdings: [],
    dataTime: '2026-12-16 15:00:00',
  }))
  let valuationRequests = 0
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    if (!url.includes('RPT_VALUEANALYSIS_DET') || !url.includes('600519')) return new Response('', { status: 503 })
    valuationRequests++
    const row = {
      TRADE_DATE: '2026-12-16 00:00:00', CLOSE_PRICE: 123, PE_TTM: 12.3, PE_LAR: 10,
      TOTAL_MARKET_CAP: 12345678900, BOARD_NAME: '白酒',
    }
    return Response.json({ result: { data: [row] } })
  })
  const model = t.mock.method(models, 'run', async (_messages: Parameters<typeof models.run>[0], _options?: Parameters<typeof models.run>[1]) => ({
    content: '<article><p>量能<strong>回升</strong></p><h2>趋势</h2><p>待确认</p></article>',
  }))
  const notify = t.mock.method(models, 'notify', async () => true)
  jobs.start()
  await wait(10)
  const analysis = (await call('GET', 'analysis/' + record.id + '/detail')).data
  assert.equal(analysis.status, 'COMPLETED')
  assert.match(model.mock.calls[0].arguments[0][0].content, /HTML/)
  assert.equal(model.mock.calls[0].arguments[1]?.reasoningEffort, 'low')
  assert.match(analysis.analysisResult, /<h2>趋势<\/h2>/)
  const overview = JSON.parse(analysis.analysisOverview)
  assert.equal(overview.coreInsight, '<p>量能<strong>回升</strong></p>')
  assert.deepEqual(overview.realTimeMarket, {
    currentPrice: 123, peTtm: 12.3, pe: 10, marketCap: 12345678900, industry: '白酒', valuationDate: '2026-12-16',
  })
  const valuation = (await call('GET', 'market-workbench/valuation?thscode=' + stockCode)).data
  assert.equal(valuation.pe, 10)
  assert.equal(valuationRequests, 1)
  const partial = (await call('GET', 'analysis/' + missing.id)).data
  assert.equal(partial.status, 'COMPLETED')
  assert.equal(partial.pe, null)
  assert.equal(partial.industry, '房地产')
  await call('POST', 'analysis/' + record.id + '/push-feishu')
  assert.equal(notify.mock.callCount(), 2)
  for (const sent of notify.mock.calls) assert.deepEqual(sent.arguments, ['样例', '量能回升\n趋势\n待确认'])
})

test('startup backfills dated valuations without changing historical reports or timestamps', async (t) => {
  const { jobs, db, call } = await fixture(t)
  const stockCode = '600036.SH'
  const create = (day: string, quote = {}) => {
    const row = db.create('analysis', {
      stockCode,
      status: 'COMPLETED',
      analysisResult: '**原始报告**',
      priceTimestamp: '2026-01-01 15:00:00',
      analysisOverview: JSON.stringify({ realTimeMarket: { currentPrice: 20, ...quote }, dataPivot: { ma5: 19 } }),
    })
    db.sql.prepare('UPDATE records SET createTime=?,updateTime=? WHERE id=?').run(day + ' 10:00:00', day + ' 10:01:00', row.id)
    return row.id
  }
  const sunday = create('2024-12-15')
  const monday = create('2024-12-16', { industry: '原行业', pe: 0 })
  create('2024-12-15')
  db.create('analysis', { stockCode, status: 'FAILED' })
  const filters: string[] = []
  t.mock.method(globalThis, 'fetch', async (url: string) => {
    const params = new URL(url).searchParams
    const filter = params.get('filter')!
    filters.push(filter)
    const first = filter.includes('2024-12-15')
    return Response.json({ result: { data: [{
      SECUCODE: stockCode,
      TRADE_DATE: first ? '2024-12-13 00:00:00' : '2024-12-16 00:00:00',
      PE_TTM: first ? 7.2 : 8.4,
      PE_LAR: 6.8,
      TOTAL_MARKET_CAP: 6000000000,
      BOARD_NAME: '银行',
    }] } })
  })
  jobs.start()
  await wait(10)
  const stored = db.get('analysis', sunday)
  assert.equal(stored.analysisResult, '**原始报告**')
  assert.equal(stored.createTime, '2024-12-15 10:00:00')
  assert.equal(stored.updateTime, '2024-12-15 10:01:00')
  assert.deepEqual(JSON.parse(stored.analysisOverview), {
    realTimeMarket: {
      currentPrice: 20, peTtm: 7.2, pe: 6.8, marketCap: 6000000000, valuationDate: '2024-12-13', industry: '银行',
    },
    dataPivot: { ma5: 19 },
  })
  assert.equal((await call('GET', 'analysis/' + sunday + '/detail')).data.peTtm, 7.2)
  const other = (await call('GET', 'analysis/' + monday)).data
  assert.equal(other.peTtm, 8.4)
  assert.equal(other.industry, '原行业')
  assert.equal(other.pe, 0)
  assert.deepEqual(filters.sort(), [
    `(SECURITY_CODE="600036")(TRADE_DATE<='2024-12-15')`,
    `(SECURITY_CODE="600036")(TRADE_DATE<='2024-12-16')`,
  ])
})

test('reading a report retries unavailable historical data and rejects future valuations', async (t) => {
  const { call, db } = await fixture(t)
  const row = db.create('analysis', {
    stockCode: '000063.SZ',
    status: 'COMPLETED',
    analysisOverview: JSON.stringify({ realTimeMarket: { currentPrice: 20 }, relatedSectors: ['通信'] }),
    analysisResult: '<p>原报告</p>',
    reportFormat: 'html',
  })
  db.sql.prepare('UPDATE records SET createTime=? WHERE id=?').run('2023-02-01 12:00:00', row.id)
  const days = ['2023-02-02', '2023-02-01']
  let failed = false
  const fetch = t.mock.method(globalThis, 'fetch', async () => {
    if (!failed) {
      failed = true
      return new Response('', { status: 503 })
    }
    const snapshot = { TRADE_DATE: days.shift(), PE_TTM: -3, PE_LAR: 12, TOTAL_MARKET_CAP: 1e8 }
    return Response.json({ result: { data: [snapshot] } })
  })
  const url = 'analysis/' + row.id + '/detail'
  for (let i = 0; i < 2; i++) {
    const response = (await call('GET', url)).data
    assert.equal(response.analysisResult, row.analysisResult)
    assert.equal(response.analysisOverview, row.analysisOverview)
  }
  const [a, b] = await Promise.all([call('GET', url), call('GET', url)])
  assert.deepEqual(a.data, b.data)
  assert.equal(a.data.valuationDate, '2023-02-01')
  assert.equal(a.data.industry, '通信')
  assert.equal(a.data.peTtm, -3)
  assert.equal(fetch.mock.callCount(), 3)
})

test('legacy reports are returned as HTML without rewriting historical snapshots', async (t) => {
  const { call, db } = await fixture(t)
  const content = '## 概况\n\n**成交额**回升\n\n- 风险'
  const analysisOverview = JSON.stringify({ coreInsight: '**成交额**回升', relatedSectors: ['行业'] })
  const row = db.create('analysis', { status: 'COMPLETED', analysisResult: content, analysisOverview })
  db.create('market-review', { status: 'COMPLETED', detail: content })
  const record = (await call('GET', 'analysis/cursor')).data.items[0]
  assert.match(record.analysisResult, /<h2>概况<\/h2>/)
  assert.deepEqual(JSON.parse(record.analysisOverview), {
    coreInsight: '<p><strong>成交额</strong>回升</p>', relatedSectors: ['行业'],
  })
  assert.equal(db.get('analysis', row.id).analysisResult, content)
  const review = (await call('GET', 'market-review')).data[0]
  assert.match(review.detail, /<li>风险<\/li>/)
  assert.equal(review.summary, '成交额回升')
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

test('model generation distinguishes timeouts before headers and during the response from connection errors', async (t) => {
  const { call } = await fixture(t)
  t.mock.method(AbortSignal, 'timeout', () => {
    const controller = new AbortController()
    setTimeout(() => controller.abort(new DOMException('Deadline exceeded', 'TimeoutError')), 20)
    return controller.signal
  })
  t.mock.method(globalThis, 'fetch', async (_url: string, options: RequestInit) => {
    const { model } = JSON.parse(String(options.body))
    const signal = options.signal!
    if (model === 'offline-model') throw new TypeError('connection failed')
    if (model === 'slow-headers') {
      return new Promise<Response>((_resolve, reject) => {
        signal.addEventListener('abort', () => reject(signal.reason), { once: true })
      })
    }
    return new Response(new ReadableStream({
      start(controller) {
        signal.addEventListener('abort', () => controller.error(new DOMException('Aborted', 'AbortError')), { once: true })
      },
    }))
  })
  const results = await Promise.all(['slow-headers', 'slow-body', 'offline-model'].map((modelName) =>
    call('POST', 'ai-model/test', { ...openai, modelName, timeout: 1 })))
  assert.deepEqual(results.map(({ code, message }) => [code, message]), [
    [504, '模型生成超时'],
    [504, '模型生成超时'],
    [502, '数据源连接失败或超时'],
  ])
})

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

test('home shares post-close snapshots across sockets, HTTP requests and the weekend', async (t) => {
  const { app, db, market, call } = await fixture(t)
  const day = '2026-12-18'
  let now = Date.parse(day + 'T14:59:00+08:00')
  t.mock.method(Date, 'now', () => now)
  db.save('calendar', { day, trading: [day] })
  t.mock.method(market.fu, 'configured', () => true)
  const quote = { tradeDate: day, asOf: day + ' 15:00:00' }
  t.mock.method(globalThis, 'fetch', async () => Response.json({}))
  const dashboard = t.mock.method(market, 'dashboard', async () => {
    await remote('https://fuyao.aicubes.cn/api/a-share-index/prices/snapshot?thscodes=hidden')
    return {
      marketActivity: quote,
      marketIndex: { sh000001: quote, sz399001: quote },
      marketTurnover: { history: [{ date: day }] },
    }
  })
  const insights = t.mock.method(market, 'insights', async () => ({ fundFlow: [{ code: '600000' }] }))
  const history = t.mock.method(market, 'history', async () => ({ sh000001: [{ date: day }] }))
  await app.ready()
  const connect = async () => {
    const messages: { close: { day: string; resumeAt: number } | null; cacheable: boolean }[] = []
    const ready = Promise.withResolvers<void>()
    const socket = await app.injectWS(
      '/api/ws/market-dashboard',
      {},
      {
        onInit: (ws) =>
          ws.on('message', (raw) => {
            messages.push(JSON.parse(raw.toString()))
            if (messages.length === 2) ready.resolve()
          }),
      },
    )
    await ready.promise
    socket.terminate()
    return messages
  }
  const getHistory = () => call('GET', 'market-index/history')
  assert((await connect()).every((message) => !message.close))
  const handshakes = (await call('GET', 'logs')).data.records.filter(
    (item: LogEntry) => item.path === '/api/ws/market-dashboard',
  )
  assert.equal(handshakes.length, 1)
  assert.equal(handshakes[0].status, 101)
  await getHistory()
  now += 60000
  const [messages] = await Promise.all([connect(), connect(), getHistory(), getHistory()])
  assert(messages.every((message) => message.close?.day === day && message.cacheable))
  assert.equal(messages[0].close?.resumeAt, Date.parse('2026-12-21T09:30:00+08:00'))
  now += 86400000
  assert((await connect()).every((message) => message.close?.day === day))
  await getHistory()
  for (const request of [dashboard, insights, history]) assert.equal(request.mock.callCount(), 2)
  const external = (await call('GET', 'logs?view=external&start=' + Date.parse(day + 'T15:00:00+08:00'))).data
  assert.equal(external.total, 1)
  assert.equal(external.records[0].source, 'dashboard')
  now = Date.parse('2026-12-21T09:30:00+08:00')
  db.save('calendar', { day: '2026-12-21', trading: [day, '2026-12-21'] })
  assert((await connect()).every((message) => !message.close))
  await getHistory()
  for (const request of [dashboard, insights, history]) assert.equal(request.mock.callCount(), 3)
})

test('home uses the last trading day through a weekday holiday and the next pre-open', () => {
  const day = '2026-12-18'
  const calendar = { day: '2026-12-21', trading: [day] }
  const resumeAt = Date.parse('2026-12-22T09:30:00+08:00')
  const holiday = Date.parse('2026-12-21T10:00:00+08:00')
  assert.deepEqual(closingSession(holiday, calendar), { day, resumeAt })
  assert.deepEqual(closingSession(resumeAt - 1, calendar), { day, resumeAt })
  assert.equal(closingSession(resumeAt, calendar), null)
  assert.equal(closingSession(resumeAt + 2.5 * 3600000, calendar), null)
})

test('home skips failed, empty and stale closing data and shares one in-flight fetch', async (t) => {
  const { db } = await fixture(t)
  const home = new HomeCache(db, async () => ({}))
  const day = '2026-12-18'
  const session = { day, resumeAt: Date.parse('2026-12-21T09:30:00+08:00') }
  await assert.rejects(
    home.load('insights', session, async () => {
      throw Error('offline')
    }),
  )
  const quote = { tradeDate: day, asOf: day + ' 14:59:59' }
  const stale = await home.load('overview', session, async () => ({
    marketActivity: quote,
    marketIndex: { sh000001: quote, sz399001: quote },
    marketTurnover: { history: [{ date: day }] },
  }))
  assert.equal(stale.cacheable, false)
  const fundFlow = [{ code: '600000' }]
  for (const data of [{}, { fundFlow, asOf: day + ' 14:59:59' }]) {
    const result = await home.load('insights', session, async () => data)
    assert.equal(result.cacheable, false)
  }
  const load = t.mock.fn(async () => ({ fundFlow, asOf: day + ' 15:00:00' }))
  const get = () => home.load('insights', session, load)
  await Promise.all([get(), get()])
  assert.equal((await get()).cacheable, true)
  assert.equal(load.mock.callCount(), 1)
})

test('closing quotes bypass the live Fuyao cache even within its request interval', async (t) => {
  const { db, market, call } = await fixture(t)
  db.save('basics', { items: [{ tsCode: '000001.SZ' }] })
  await call('POST', 'market-data', { ...marketSource, requestGapMs: 0 })
  let now = Date.parse('2026-12-18T14:59:59+08:00')
  t.mock.method(Date, 'now', () => now)
  const upstream = t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ code: 0, data: { item: [], timestamp: now } }),
  )
  await market.indices()
  now += 1000
  await market.indices()
  await market.indices()
  assert.equal(upstream.mock.callCount(), 2)
})

test('saving an enabled model switches only the confirmed selection and retains both records', async (t) => {
  const { call, models, db } = await fixture(t)
  const add = (modelName: string, expectedActiveId: number | null, isActive = true) =>
    call('POST', 'ai-model', { ...openai, modelName, expectedActiveId, isActive })
  const first = (await add('one', null)).data
  assert.equal((await add('unconfirmed', null)).code, 409)
  assert.equal((await add('inactive', null, false)).code, 200)
  assert.equal(models.current().modelName, 'one')
  const [selected] = (await call('GET', 'ai-model/active')).data
  const next = (await add('two', selected.id)).data
  assert.equal((await add('stale', first.id)).code, 409)
  assert.equal(models.current().modelName, 'two')
  assert.deepEqual(
    (await call('GET', 'ai-model')).data.map((row: { modelName: string; isActive: boolean }) => [
      row.modelName,
      row.isActive,
    ]),
    [
      ['two', true],
      ['inactive', false],
      ['one', false],
    ],
  )
  assert.equal(db.get('ai-model', next.id).expectedActiveId, undefined)
  assert.equal((await call('PUT', 'ai-model/' + next.id, { ...next, expectedActiveId: next.id })).code, 200)
  assert.equal((await call('PUT', 'ai-model/' + first.id, { ...first, expectedActiveId: next.id })).code, 200)
  assert.equal(models.current().modelName, 'one')
})

test('settings reveal one saved field only on a local same-origin request', async (t) => {
  const { app, call } = await fixture(t)
  const host = '127.0.0.1:8080'
  const origin = 'http://' + host
  const reveal = (
    payload: object,
    headers: Record<string, string> = { host, origin },
    remoteAddress = '127.0.0.1',
  ) => app.inject({ method: 'POST', url: '/api/settings/reveal', payload, headers, remoteAddress })
  const fixtures = [
    ['ai-model', 'aiModel', openai, 'apiKey', openai.apiKey],
    ['market-data', 'marketData', { ...marketSource, isActive: false }, 'apiKey', marketSource.apiKey],
    [
      'news-source',
      'newsSource',
      { sourceName: 'BOCHA', apiUrl: 'https://api.bochaai.com', apiKey: 'news-key' },
      'apiKey',
      'news-key',
    ],
    [
      'notification',
      'notification',
      { channelType: 'FEISHU', webhookUrl: 'hook-url', secret: 'hook-secret' },
      'webhookUrl',
      'hook-url',
    ],
  ] as const
  for (const [path, kind, body, field, value] of fixtures) {
    const { data } = await call('POST', path, body)
    const { id } = data
    assert.equal(data[field], '********')
    const response = await reveal({ kind, id, field })
    assert.equal(response.statusCode, 200)
    assert.equal(response.headers['cache-control'], 'no-store')
    assert.deepEqual(response.json().data, { value })
    assert.equal((await call('GET', path + '/' + id)).data[field], '********')
    assert.equal((await call('GET', path)).data[0][field], '********')
    assert.equal((await call('PUT', path + '/' + id, data)).data[field], '********')
  }
  const { id } = (await call('GET', 'notification')).data[0]
  const payload = { kind: 'notification', id, field: 'secret' }
  assert.deepEqual((await reveal(payload)).json().data, { value: 'hook-secret' })
  assert.equal((await reveal(payload, { host })).statusCode, 403)
  assert.equal((await reveal(payload, { host, origin: 'https://elsewhere.example' })).statusCode, 403)
  assert.equal((await reveal(payload, { host, origin }, '192.168.1.20')).statusCode, 403)
  assert.equal((await reveal(payload, { host, origin, 'x-forwarded-for': '127.0.0.1' })).statusCode, 403)
  assert.equal((await reveal({ ...payload, kind: 'holding' })).statusCode, 400)
  assert.equal((await reveal({ ...payload, field: 'id' })).statusCode, 400)
  assert.equal((await reveal({ ...payload, kind: 'aiModel' })).statusCode, 404)
  const logs = (await call('GET', 'logs?size=100')).data.records
  assert(logs.some((row: LogEntry) => row.path === '/api/settings/reveal' && row.status === 200))
  for (const secret of [openai.apiKey, marketSource.apiKey, 'news-key', 'hook-url', 'hook-secret'])
    assert(!JSON.stringify(logs).includes(secret))
})

const financialPath = 'financial-analysis'
const exampleStock = { tsCode: '600519.SH', name: '样例股份' }
const midnight = (day: string) => Date.parse(day + 'T00:00:00+08:00')
const statement = (end: string, disclosed: string) => ({
  thscode: exampleStock.tsCode,
  period_end_ms: midnight(end),
  report_date_ms: midnight(disclosed),
  currency: 'CNY',
})
type Fixture = Awaited<ReturnType<typeof fixture>>
async function financialStatus(call: Fixture['call'], key: number, status: string) {
  for (let i = 0; i < 50; i++) {
    const { data } = await call('GET', financialPath + '/' + key)
    if (data.status === status) return data
    await wait(5)
  }
  assert.fail('Expected financial record status ' + status)
}

test('financial report lookup returns only the exact selected stock', async (t) => {
  const { call, db } = await fixture(t)
  const saved = db.create(financialPath, {
    stockCode: '603986.SH', stockName: '测试科技', status: 'COMPLETED', reportFormat: 'html',
    analysisResult: '<p>Selected stock report</p>',
  })
  db.create(financialPath, {
    stockCode: '000001.SZ', stockName: '另一标的', status: 'READY',
  })

  const lookup = (code: string) => call('GET', financialPath + '/stock/' + code)
  assert.deepEqual((await lookup('603986.sh')).data, saved)
  assert.equal((await lookup('000001.SZ')).data.status, 'READY')
  assert.equal((await lookup('600519.SH')).data, null)
  assert.equal((await lookup('03986.HK')).code, 400)
  assert.equal((await call('GET', financialPath)).data.length, 2)
})

test('manual financial analysis runs through both stages and can replace a saved report', async (t) => {
  const { call, db, market, models } = await fixture(t)
  db.save('basics', { items: [exampleStock] })
  t.mock.method(Date, 'now', () => midnight('2026-12-17'))
  const upstream = t.mock.method(market.fu, 'statement', async () => ({
    item: [{ ...statement('2026-09-30', '2026-10-30'), operating_income: 1e8 }],
  }))
  let runs = 0
  const model = t.mock.method(models, 'run', async () => ({ content: `<p>手动分析 ${++runs}</p>` }))
  const lookup = () => call('GET', financialPath + '/stock/' + exampleStock.tsCode)
  const submit = (regenerate = false) =>
    call('POST', financialPath, { keyword: exampleStock.tsCode, regenerate, runAnalysis: true })

  assert.equal((await lookup()).data, null)
  assert.equal(upstream.mock.callCount(), 0)
  assert.equal(model.mock.callCount(), 0)

  const { data: started } = await submit()
  assert.equal(started.status, 'ANALYZING')
  const original = await financialStatus(call, started.id, 'COMPLETED')
  assert.match(original.analysisResult, /手动分析 1/)
  assert.match((await lookup()).data.analysisResult, /手动分析 1/)
  assert.equal(upstream.mock.callCount(), 3)
  assert.equal(model.mock.callCount(), 1)

  const next = Promise.withResolvers<{ content: string }>()
  model.mock.mockImplementationOnce(() => next.promise)
  try {
    const { data: running } = await submit(true)
    assert.equal(running.status, 'ANALYZING')
    assert.equal(running.id, started.id)
    assert.equal((await lookup()).data.analysisResult, original.analysisResult)
  } finally {
    next.resolve({ content: '<p>手动分析 2</p>' })
  }
  assert.match((await financialStatus(call, started.id, 'COMPLETED')).analysisResult, /手动分析 2/)
  assert.equal(model.mock.callCount(), 2)
  assert.equal(upstream.mock.callCount(), 3)
})

test('financials merge five years of reports by period, then analyze only after listing, cache, regenerate and delete', async (t) => {
  const { db, call, models } = await fixture(t)
  db.save('basics', { items: [exampleStock] })
  db.save('industry', { [exampleStock.tsCode]: { name: '制造业' } })
  await call('POST', 'market-data', { ...marketSource, requestGapMs: 0 })
  const now = midnight('2026-12-17')
  t.mock.method(Date, 'now', () => now)
  const periods = Array.from({ length: 20 }, (_, i) => {
    const end = new Date(Date.UTC(2022, 3 * i, 0)).toISOString().slice(0, 10)
    return statement(end, date(midnight(end) + 25 * 86400000))
  })
  periods[16].report_date_ms = midnight('2026-05-02')
  const rows = {
    'income-statements': periods.map((r, i) => ({
      ...r,
      operating_income: (i + 1) * 1e8,
      parent_holder_net_profit: i ? null : -2e8,
      basic_eps: 1.25,
    })),
    'balance-sheets': periods.toReversed().map((r, i) => ({ ...r, assets_total: i, total_debt: null })),
    'cash-flow-statements': periods.map((r) => ({ ...r, act_cash_flow_net: 0 })),
  }
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const path = new URL(url).pathname.split('/').at(-1) as keyof typeof rows
    return Response.json({ code: 0, data: { item: rows[path] } })
  })
  let runs = 0
  const model = t.mock.method(models, 'run', async (_messages: Parameters<typeof models.run>[0]) => ({
    content: `<p onclick="bad()">结论${++runs}</p><table><tr><td>指标</td></tr></table><svg onload="bad()"></svg><script>bad()</script>`,
  }))
  const submit = (keyword: string, regenerate = false) => call('POST', financialPath, { keyword, regenerate })
  assert.equal((await submit('不存在')).code, 404)
  const { data: first } = await submit(' 样例股份 ')
  const url = financialPath + '/' + first.id
  const start = () => call('POST', url + '/analyze')
  const ready = await financialStatus(call, first.id, 'READY')
  assert.equal(model.mock.callCount(), 0)
  assert.equal(ready.reports.length, 20)
  assert.deepEqual(
    ready.reports.slice(0, 4).map((r: { name: string }) => r.name),
    ['2026年第三季度报告', '2026年半年度报告', '2025年年度报告', '2026年第一季度报告'],
  )
  assert.equal(ready.reports[0].values['资产总计'], 0)
  assert.equal(ready.reports[0].values['营业收入'], 2e9)
  assert.equal(ready.reports[0].values['负债合计'], null)
  assert.equal(fetch.mock.callCount(), 3)
  for (const request of fetch.mock.calls) {
    const { searchParams, pathname } = new URL(request.arguments[0])
    assert.match(pathname, /^\/api\/a-share\/financials\//)
    assert.equal(searchParams.get('period'), 'quarterly')
    assert.equal(searchParams.get('thscode'), exampleStock.tsCode)
    assert.equal(Number(searchParams.get('start')), midnight('2021-12-18'))
    assert.equal(Number(searchParams.get('end')), now)
  }
  await Promise.all([start(), start()])
  const done = await financialStatus(call, first.id, 'COMPLETED')
  assert.equal(done.reportFormat, 'html')
  assert.match(done.analysisResult, /<p>结论1<\/p>.*<\/table>.*<figure>.*<svg.*<rect/)
  assert.match(done.analysisResult, />-2.00<\/text>/)
  assert.doesNotMatch(done.analysisResult, /bad\(|NaN|Infinity/)
  const [system, user] = model.mock.calls[0].arguments[0]
  assert.match(system.content, /事实.*计算.*推断.*待验证/)
  assert.match(user.content, /营业收入复合年增长率 103.05%/)
  assert.match(system.content, /HTML/)
  assert.match(
    user.content,
    /样例股份.*600519.SH[\s\S]*制造业[\s\S]*基本每股收益.*1.25[\s\S]*11. 数据缺口与免责声明/,
  )
  assert.deepEqual((await submit('600519')).data, done)
  assert.equal((await submit('600519.sh')).data.id, first.id)
  assert.equal(model.mock.callCount(), 1)
  assert.equal((await submit('600519', true)).data.status, 'READY')
  await start()
  const updated = await financialStatus(call, first.id, 'COMPLETED')
  assert.match(updated.analysisResult, /结论2/)
  assert.equal(fetch.mock.callCount(), 3)
  const history = (await call('GET', financialPath)).data
  assert.equal(history.length, 1)
  assert(!history[0].reports && !history[0].analysisResult)
  await call('DELETE', url)
  assert.equal((await call('GET', url)).code, 404)
  const next = (await submit('600519')).data
  assert.notEqual(next.id, first.id)
  await financialStatus(call, next.id, 'READY')
  assert.equal(fetch.mock.callCount(), 6)
})

test('financials recover from empty feeds and model failure, cancel on deletion and refresh when a new quarter appears', async (t) => {
  const { db, call, models, market } = await fixture(t)
  db.save('basics', { items: [exampleStock] })
  let now = midnight('2026-10-01')
  t.mock.method(Date, 'now', () => now)
  const items: object[] = []
  const upstream = t.mock.method(market.fu, 'statement', async () => ({ item: items }))
  const submit = async () => (await call('POST', financialPath, { keyword: exampleStock.tsCode })).data
  const { id } = await submit()
  const url = financialPath + '/' + id
  const start = () => call('POST', url + '/analyze')
  const failed = await financialStatus(call, id, 'FAILED')
  assert.match(failed.errorMessage, /暂无/)
  items.push({ ...statement('2026-06-30', '2026-08-20'), operating_income: 10 })
  await submit()
  await financialStatus(call, id, 'READY')
  await start()
  assert.match((await financialStatus(call, id, 'FAILED')).errorMessage, /启用 AI/)
  const model = t.mock.method(models, 'run', async () => ({ content: '<p>分析</p>' }))
  await submit()
  await start()
  await financialStatus(call, id, 'COMPLETED')
  assert.equal(upstream.mock.callCount(), 6)
  now += 86400000
  await submit()
  await financialStatus(call, id, 'COMPLETED')
  assert.equal(upstream.mock.callCount(), 9)
  assert.equal(model.mock.callCount(), 1)
  now += 86400000
  items.push({ ...statement('2026-09-30', '2026-10-03'), operating_income: 20 })
  await submit()
  const refreshed = await financialStatus(call, id, 'READY')
  assert.equal(refreshed.reports.length, 2)
  assert(!refreshed.analysisResult)
  const pending = Promise.withResolvers<{ content: string }>()
  model.mock.mockImplementation(async () => pending.promise)
  await start()
  await submit()
  assert.equal(model.mock.callCount(), 2)
  await call('DELETE', url)
  pending.resolve({ content: '<p>延迟结果</p>' })
  await wait(5)
  assert.deepEqual((await call('GET', financialPath)).data, [])
})

test('financial reports use original notices instead of the dates of later comparative filings', async (t) => {
  const { db, call, market } = await fixture(t)
  db.save('basics', { items: [exampleStock] })
  t.mock.method(Date, 'now', () => midnight('2026-12-17'))
  const old = statement('2024-12-31', '2026-04-17')
  const q1 = statement('2025-03-31', '2026-04-25')
  t.mock.method(market.fu, 'statement', async (path: string) => ({
    item: [
      { ...old, operating_income: 170899152276.34 },
      path === 'balance-sheets' ? statement('2025-03-31', '2025-04-30') : q1,
    ],
  }))
  const notices = t.mock.method(globalThis, 'fetch', async (url: string) => {
    const params = new URL(url).searchParams
    assert.equal(params.get('reportName'), 'RPT_LICO_FN_CPD')
    assert.equal(params.get('filter'), '(SECURITY_CODE="600519")')
    return Response.json({
      result: {
        data: [
          { SECURITY_CODE: '600519', REPORTDATE: '2024-12-31 00:00:00', NOTICE_DATE: '2025-04-03 00:00:00' },
          { SECURITY_CODE: '000001', REPORTDATE: '2024-12-31', NOTICE_DATE: '2025-04-04' },
        ],
      },
    })
  })
  const submit = async () => {
    const { data } = await call('POST', financialPath, { keyword: exampleStock.name })
    return financialStatus(call, data.id, 'READY')
  }
  const ready = await submit()
  assert.equal(ready.reports[0].disclosed, '2025-04-30')
  assert.equal(ready.reports[1].disclosed, '2025-04-03')
  assert.equal(ready.reports[1].values['营业收入'], 170899152276.34)
  await submit()
  assert.equal(notices.mock.callCount(), 1)
  await call('DELETE', financialPath + '/' + ready.id)
  notices.mock.mockImplementation(async () => Response.json({ result: null }))
  const partial = await submit()
  assert.equal(partial.reports[0].disclosed, '2025-04-30')
  assert.equal(partial.reports[1].disclosed, '')
})

test('financial task computes the comparison table, and bounds reasoning only for supported Ark requests', async (t) => {
  const { db, models, call } = await fixture(t)
  const model = {
    ...openai,
    modelName: 'doubao-seed-2-2-turbo-261215',
    apiBaseUrl: 'https://ark.cn-beijing.volces.com/api/v3',
  }
  const requests: Record<string, unknown>[] = []
  t.mock.method(globalThis, 'fetch', async (_url: string, opts: RequestInit) => {
    requests.push(JSON.parse(String(opts.body)))
    return Response.json({ choices: [{ message: { content: '<p>结论</p><h2>收入与利润分析</h2>' } }] })
  })
  await call('POST', 'ai-model', model)
  await models.run([{ role: 'user', content: 'hello' }])
  const { id } = db.create(financialPath, {
    stockCode: exampleStock.tsCode,
    stockName: exampleStock.name,
    status: 'READY',
    reports: [
      {
        periodEnd: '2025-09-30',
        name: '2025年第三季度报告',
        values: { 营业收入: 128453707655.86, 归母净利润: 64626746712.18, 基本每股收益: 0 },
      },
      {
        periodEnd: '2026-09-30',
        name: '2026年第三季度报告',
        values: { 营业收入: 130970743649.04, 归母净利润: 64467425981.95, 基本每股收益: 51.53 },
      },
    ],
  })
  await call('POST', financialPath + '/' + id + '/analyze')
  const { analysisResult } = await financialStatus(call, id, 'COMPLETED')
  assert.match(analysisResult, /<td>1309.71<\/td><td>1284.54<\/td><td>1.96%<\/td>/)
  assert.match(analysisResult, /<td>644.67<\/td><td>646.27<\/td><td>-0.25%<\/td>/)
  assert.match(analysisResult, /<td>51.53<\/td><td>0.00<\/td><td>—<\/td>/)
  await call('POST', 'ai-model', openai)
  await models.run([{ role: 'user', content: 'hello' }], { reasoningEffort: 'low' })
  assert.deepEqual(
    requests.map((r) => r.reasoning_effort),
    [undefined, 'low', undefined],
  )
})

test('deep research finds an A-share by company name and validates valuation history requests', async (t) => {
  const { call } = await fixture(t)
  const calls: URL[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input))
    calls.push(url)
    if (url.hostname === 'searchapi.eastmoney.com')
      return Response.json({ QuotationCodeTable: { Status: 0, Data: null } })
    const reportName = url.searchParams.get('reportName')
    if (reportName === 'RPT_F10_ORG_BASICINFO') {
      assert.equal(url.searchParams.get('filter'), '(ORG_NAME="测试科技股份有限公司")')
      return Response.json({ result: { data: [
        { SECUCODE: '603986.SH', SECURITY_NAME_ABBR: '测试科技' },
        { SECUCODE: '03986.HK', SECURITY_NAME_ABBR: '测试科技' },
      ] } })
    }
    assert.equal(reportName, 'RPT_VALUEANALYSIS_DET')
    assert.match(url.searchParams.get('filter') ?? '', /^\(SECUCODE="603986\.SH"\)\(TRADE_DATE>='/)
    return Response.json({ result: { data: [
      { SECUCODE: '603986.SH', TRADE_DATE: '2026-06-02 00:00:00', PE_TTM: -12, PB_MRQ: null },
      { SECUCODE: '603986.SH', TRADE_DATE: '2026-06-01 00:00:00', PE_TTM: 18, PB_MRQ: 2 },
    ] } })
  })
  const keyword = encodeURIComponent('测试科技股份有限公司')
  assert.deepEqual((await call('GET', 'deep-research/search?keyword=' + keyword)).data, [
    { stockCode: '603986.SH', stockName: '测试科技', market: 'SH' },
  ])
  const { data } = await call('GET', 'deep-research/valuation?thscode=603986.SH')
  assert.deepEqual(data.map((point: { date: string; peTtm: number }) => [point.date, point.peTtm]), [
    ['2026-06-01', 18], ['2026-06-02', -12],
  ])
  assert.equal(data[1].pb, null)
  assert.equal((await call('GET', 'deep-research/valuation?thscode=03986.HK')).code, 400)
  assert.equal(calls.length, 3)
})

test('deep research shares the top free shareholder feed and falls back to the last reported quarter', async (t) => {
  const { call } = await fixture(t)
  t.mock.method(Date, 'now', () => Date.parse('2026-10-08T09:30:00+08:00'))
  const requested: string[] = []
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input))
    assert.equal(url.pathname, '/PC_HSF10/ShareholderResearch/PageSDLTGD')
    assert.equal(url.searchParams.get('code'), 'SH603985')
    const period = url.searchParams.get('date')!
    requested.push(period)
    if (period === '2026-09-30') return Response.json({ sdltgd: [] })
    return Response.json({ sdltgd: Array.from({ length: 11 }, (_, index) => ({
      END_DATE: period + ' 00:00:00',
      HOLDER_RANK: index + 1,
      HOLDER_NAME: '示例股东 ' + (index + 1),
      HOLDER_TYPE: '个人',
      SHARES_TYPE: 'A股',
      HOLD_NUM: 12345678,
      FREE_HOLDNUM_RATIO: 4.81,
      HOLD_NUM_CHANGE: index === 1 ? '新进' : '-1690207',
      CHANGE_RATIO: index === 1 ? null : -4.85,
    })) })
  })

  const path = 'deep-research/topFreeShareholders?thscode='
  const { data } = await call('GET', path + '603985.SH')
  assert.equal(data.length, 10)
  assert.deepEqual(data[0], {
    date: '2026-06-30 00:00:00', rank: 1, holder_name: '示例股东 1', holder_type: '个人',
    share_type: 'A股', hold_num: 12345678, free_holdnum_ratio: 4.81,
    change_num: '-1690207', change_ratio: -4.85,
  })
  assert.equal(data[1].change_num, '新进')
  assert.equal(data[1].change_ratio, null)
  assert.deepEqual((await call('GET', path + '603985.sh')).data, data)
  assert.equal((await call('GET', path + '03986.HK')).code, 400)
  assert.deepEqual(requested, ['2026-09-30', '2026-06-30'])
})

test('shareholder analysis selects formal reports and caches each stock and period across a restart', async (t) => {
  const { call, restart } = await fixture(t)
  let now = midnight('2026-12-17')
  t.mock.method(Date, 'now', () => now)
  const code = '600176.SH'
  const newer = '2026-09-30'
  const older = '2026-06-30'
  const external = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input))
    const query = url.searchParams
    if (url.pathname.endsWith('/PageAjax')) return Response.json({
      sdgd_date: [
        { SECUCODE: code, END_DATE: older, IS_REPORTDATE: '1' },
        { SECUCODE: code, END_DATE: '2026-11-24', IS_REPORTDATE: '0' },
        { SECUCODE: code, END_DATE: newer, IS_REPORTDATE: '1' },
      ],
      jgcc_date: [{ SECUCODE: code, REPORT_DATE: newer }],
      jjcg_date: [{ SECUCODE: code, REPORT_DATE: older }],
    })
    if (url.pathname.endsWith('/PageSDGD')) {
      const period = query.get('date')
      assert.equal(query.get('code'), 'SH600176')
      return Response.json({ sdgd: [
        { SECUCODE: code, END_DATE: period, HOLDER_RANK: 1, HOLDER_NAME: period, HOLD_NUM: 200,
          HOLD_NUM_RATIO: 29.37, HOLD_NUM_CHANGE: '不变', SHARES_TYPE: '流通A股' },
        { SECUCODE: code, END_DATE: '2026-11-24', HOLDER_RANK: 2, HOLDER_NAME: '临时记录' },
      ] })
    }
    const name = query.get('reportName')
    if (name === 'RPT_MAIN_ORGHOLDDETAIL') {
      const page = query.get('pageNumber')
      assert.match(query.get('filter') ?? '', /REPORT_DATE='2026-06-30'.*ORG_TYPE="01"/)
      return Response.json({ result: { pages: 2, data: [
        { SECUCODE: code, REPORT_DATE: older, HOLDER_NAME: `基金 ${page}`, FUND_CODE: `00000${page}`,
          TOTAL_SHARES: 100, FREESHARES_RATIO: .25, NETVALUE_RATIO: 4.5 },
      ] } })
    }
    const reports = {
      RPT_HOLDERNUM_DET: [{ SECUCODE: code, END_DATE: newer, HOLDER_NUM: 1088 }],
      RPT_MAIN_ORGHOLD: [{ SECUCODE: code, REPORT_DATE: newer, ORG_TYPE: '01', ORG_TYPE_NAME: '基金', HOULD_NUM: 14 }],
      RPT_LIFT_STAGE: [{ SECUCODE: code, FREE_DATE: '2027-01-08', CURRENT_FREE_SHARES: 1041.1401,
        FREE_RATIO: .0026, TOTALSHARES_RATIO: .0025 }],
    }
    assert.ok(name && name in reports)
    return Response.json({ result: { pages: 1, data: reports[name as keyof typeof reports] } })
  })
  const get = (feed: string, mode: 'only' | 'load', period?: string, stock = code) => call('GET',
    `deep-research/${feed}?thscode=${stock}&cacheMode=${mode}` + (period ? '&period=' + period : ''))
  assert.equal((await get('topShareholders', 'load', '2026-11-24')).code, 400)
  assert.equal((await get('topShareholders', 'load')).code, 400)
  assert.equal((await get('topShareholders', 'only', newer)).data, null)
  const catalogue = (await get('shareholderPeriods', 'load')).data
  assert.deepEqual(catalogue.data.topShareholders, [newer, older])
  const latest = (await get('topShareholders', 'load', newer)).data
  assert.equal(latest.data[0].total_holdnum_ratio, 29.37)
  assert.equal(latest.data.length, 1)
  const historical = (await get('topShareholders', 'load', older)).data
  assert.equal(historical.data[0].holder_name, older)
  const counts = (await get('holderCounts', 'load')).data
  assert.equal(counts.data[0].count, 1088)
  const institutions = (await get('institutionHoldings', 'load', newer)).data
  assert.equal(institutions.data[0].count, 14)
  const funds = (await get('fundHoldings', 'load', older)).data
  assert.deepEqual(funds.data.map((row: { code: string }) => row.code), ['000001', '000002'])
  const unlocks = (await get('shareUnlocks', 'load')).data
  assert.equal(unlocks.data[0].shares, 10411401)
  assert.equal(unlocks.data[0].totalRatio, .25)

  const requestCount = external.mock.callCount()
  await restart()
  assert.deepEqual((await get('shareholderPeriods', 'only')).data, catalogue)
  assert.deepEqual((await get('topShareholders', 'load', newer)).data, latest)
  assert.deepEqual((await get('topShareholders', 'only', older)).data, historical)
  assert.equal((await get('topShareholders', 'only', newer, '603986.SH')).data, null)
  assert.deepEqual((await get('holderCounts', 'only')).data, counts)
  assert.deepEqual((await get('institutionHoldings', 'only', newer)).data, institutions)
  assert.deepEqual((await get('fundHoldings', 'only', older)).data, funds)
  assert.deepEqual((await get('shareUnlocks', 'only')).data, unlocks)
  assert.equal(external.mock.callCount(), requestCount)
  now += 86400000
  assert.equal((await get('topShareholders', 'only', newer)).data, null)
})

test('shareholder prices cover both count dates and their comparison dates using cached actual closes', async (t) => {
  const { call, db, restart } = await fixture(t)
  let now = midnight('2026-12-17')
  t.mock.method(Date, 'now', () => now)
  const code = '600176.SH'
  const countDays = ['2026-10-12', '2026-10-02', '2026-09-30', '2026-03-31']
  const upstream = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input))
    const query = url.searchParams
    if (query.get('reportName') === 'RPT_HOLDERNUM_DET') return Response.json({ result: {
      data: countDays.map((END_DATE, i) => ({
        SECUCODE: code, END_DATE, HOLDER_NUM: 1000 + i, HOLDER_NUM_RATIO: 5,
        PRE_END_DATE: countDays[i + 1] ?? '2025-12-31', PRE_HOLDER_NUM: 950 + i,
      })),
    } })
    assert.equal(url.hostname, 'push2his.eastmoney.com')
    assert.equal(query.get('fqt'), '0')
    assert.equal(query.get('end'), '20261012')
    return Response.json({ data: { code: '600176', klines: [
      '2026-10-12,36.4', '2026-09-30,39.41', '2026-10-09,35.72', '2026-10-13,37',
      '2025-12-31,35.2', '2026-03-31,28.3',
    ] } })
  })
  const load = (feed: string, mode: string) => call('GET', `deep-research/${feed}?thscode=${code}&cacheMode=${mode}`)
  const insert = db.sql.prepare('INSERT INTO research_cache(key, value, expires_at) VALUES (?, ?, ?)')
  insert.run('holderCounts:' + code, '[]', now + 86400000)
  insert.run('holderCountPrices:' + code + ':2', '[]', now + 86400000)
  assert.equal((await load('holderCounts', 'only')).data, null)
  const counts = (await load('holderCounts', 'load')).data
  assert.equal(counts.data.at(-1).previousDate, '2025-12-31')
  assert.equal(counts.data.at(-1).previousCount, 953)
  assert.equal((await load('holderCountPrices', 'only')).data, null)
  now += 1000
  const prices = (await load('holderCountPrices', 'load')).data
  assert.deepEqual(prices.data, [
    { date: '2025-12-31', tradingDate: '2025-12-31', close: 35.2 },
    { date: '2026-03-31', tradingDate: '2026-03-31', close: 28.3 },
    { date: '2026-09-30', tradingDate: '2026-09-30', close: 39.41 },
    { date: '2026-10-02', tradingDate: '2026-09-30', close: 39.41 },
    { date: '2026-10-12', tradingDate: '2026-10-12', close: 36.4 },
  ])
  assert.equal(prices.expiresAt, counts.expiresAt)
  await restart()
  assert.deepEqual((await load('holderCountPrices', 'only')).data, prices)
  assert.deepEqual((await load('holderCountPrices', 'load')).data, prices)
  assert.equal(upstream.mock.callCount(), 2)
})

test('deep research news uses the publication-time query and returns at most 100 newest items', async (t) => {
  const { call } = await fixture(t)
  const articles = Array.from({ length: 104 }, (_, index) => ({
    code: String(index),
    title: '资讯 ' + index,
    content: '摘要',
    date: new Date(Date.UTC(2026, 8, 1, 0, index)).toISOString().slice(0, 19).replace('T', ' '),
    mediaName: '示例来源',
  }))
  const fetch = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input))
    assert.equal(url.hostname, 'search-api-web.eastmoney.com')
    const query = JSON.parse(url.searchParams.get('param')!)
    assert.equal(query.keyword, '603984')
    assert.equal(query.param.cmsArticleWebOld.sort, 'time')
    assert.equal(query.param.cmsArticleWebOld.pageIndex, 1)
    assert.equal(query.param.cmsArticleWebOld.pageSize, 100)
    return new Response('callback(' + JSON.stringify({ result: { cmsArticleWebOld: articles } }) + ')')
  })

  const result = await call('GET', 'deep-research/news?thscode=603984.SH')
  assert.equal(result.code, 200)
  assert.deepEqual(
    result.data.map((item: { date: string }) => item.date),
    articles.slice(4).reverse().map((item) => item.date),
  )
  assert.equal(result.data[0].title, '资讯 103')
  assert.equal(fetch.mock.callCount(), 1)
})

test('deep research earnings matches adjusted profit and net margin by stock and reporting period', async (t) => {
  const { call } = await fixture(t)
  const code = '603983.SH'
  const periods = ['2026-09-30', '2026-06-30', '2026-03-31']
  t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input))
    const name = url.searchParams.get('reportName')
    if (name === 'RPT_LICO_FN_CPD') {
      return Response.json({ result: { data: periods.map((period, index) => ({
        SECUCODE: code,
        REPORTDATE: period,
        NOTICE_DATE: '2026-10-30',
        TOTAL_OPERATE_INCOME: 10e8,
        YSTZ: 15 - index,
        PARENT_NETPROFIT: 3e8,
        SJLTZ: 8 - index,
        XSMLL: 60 + index,
      })) } })
    }
    assert.equal(name, 'RPT_F10_FINANCE_MAINFINADATA')
    assert.equal(url.searchParams.get('filter'), `(SECUCODE="${code}")`)
    return Response.json({ result: { data: [
      { SECUCODE: code, REPORT_DATE: periods[1], KCFJCXSYJLR: '200000000', KCFJCXSYJLRTZ: '-4.5', XSJLL: 21.3 },
      { SECUCODE: code, REPORT_DATE: periods[0] + ' 00:00:00', KCFJCXSYJLR: 3e8, KCFJCXSYJLRTZ: 50, XSJLL: 32 },
      { SECUCODE: '600519.SH', REPORT_DATE: periods[2], KCFJCXSYJLR: 9e8, KCFJCXSYJLRTZ: 999, XSJLL: 99 },
    ] } })
  })
  const result = await call('GET', 'deep-research/earnings?thscode=' + code)
  assert.equal(result.code, 200)
  assert.deepEqual(result.data.map(({ id, results }: { id: string; results: Record<string, number | null> }) => [
    id, results.adjustedProfit, results.adjustedProfitGrowth, results.netMargin, results.grossMargin,
  ]), [
    [periods[0], 3e8, 50, 32, 60],
    [periods[1], 2e8, -4.5, 21.3, 61],
    [periods[2], null, null, null, 62],
  ])
})

test('single-quarter earnings use matching cumulative periods and compare across a year boundary', () => {
  const amounts = (revenue: number, parentProfit: number, adjustedProfit: number | null, grossMargin: number, netMargin: number) => ({
    revenue, parentProfit, adjustedProfit, grossMargin, netMargin,
  })
  const result = singleQuarterEarnings(new Map([
    ['2025-03-31', amounts(100, 10, 5, 40, 10)],
    ['2025-09-30', amounts(300, 10, 12, 40, 10)],
    ['2025-12-31', amounts(400, 0, 12, 45, 5)],
    ['2026-03-31', amounts(120, -5, 10, 30, 0)],
    ['2026-06-30', amounts(300, 15, 40, 36, 18)],
    ['2026-09-30', amounts(510, 32, null, 41, 20)],
  ]))
  const first = result.get('2026-03-31')!
  assert.equal(first.revenue, 120)
  assert.equal(first.revenueGrowth, 20)
  assert.equal(first.revenueQuarterGrowth, 20)
  assert.equal(first.profitQuarterGrowth, 50)
  assert.equal(first.adjustedProfitQuarterGrowth, null)

  const second = result.get('2026-06-30')!
  assert.equal(second.revenue, 180)
  assert.equal(second.parentProfit, 20)
  assert.equal(second.adjustedProfit, 30)
  assert.equal(second.grossMargin, 40)
  assert.equal(second.netMargin, 30)
  assert.equal(second.revenueQuarterGrowth, 50)

  const third = result.get('2026-09-30')!
  assert.equal(third.revenue, 210)
  assert.equal(third.revenueGrowth, null)
  assert.equal(third.adjustedProfit, null)
  assert.equal(result.get('2025-09-30')?.revenue, null)
})

test('research reuses SQLite financial and valuation caches for 24 hours across a restart', async (t) => {
  const { call, market, restart } = await fixture(t)
  let now = midnight('2026-12-17')
  t.mock.method(Date, 'now', () => now)
  const statements = t.mock.fn(async () => ({
    item: [{ ...statement('2026-09-30', '2026-10-30'), operating_income: 3e8 }],
  }))
  t.mock.method(market.fu, 'statement', statements)
  const external = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const query = new URL(String(input)).searchParams
    assert.equal(query.get('reportName'), 'RPT_VALUEANALYSIS_DET')
    return Response.json({ result: { data: [
      { SECUCODE: exampleStock.tsCode, TRADE_DATE: '2026-12-16', PE_TTM: 24, PE_LAR: 25 },
    ] } })
  })
  const feed = (name: string, mode?: 'only' | 'load') => call('GET',
    `deep-research/${name}?thscode=${exampleStock.tsCode}${mode ? '&cacheMode=' + mode : ''}`)
  assert.equal((await feed('financials', 'only')).data, null)
  assert.equal(statements.mock.callCount(), 0)
  const [first, joined] = await Promise.all([feed('financials'), feed('financials')])
  assert.equal(first.code, 200)
  assert.deepEqual(joined.data, first.data)
  const expected = { data: first.data, expiresAt: now + 86400000 }
  assert.deepEqual((await feed('financials', 'load')).data, expected)
  const [history, snapshot] = await Promise.all([feed('valuation'), feed('valuationSnapshot')])
  assert.deepEqual(snapshot.data, history.data.at(-1))

  now += 86400000 - 1
  const restarted = await restart()
  assert.deepEqual((await feed('financials', 'only')).data, expected)
  assert.deepEqual((await feed('valuationSnapshot')).data, history.data.at(-1))
  assert.equal(statements.mock.callCount(), 3)
  assert.equal(external.mock.callCount(), 1)

  now++
  t.mock.method(restarted.market.fu, 'statement', statements)
  assert.equal((await feed('financials', 'only')).data, null)
  assert.equal(statements.mock.callCount(), 3)
  await Promise.all([feed('financials'), feed('valuationSnapshot')])
  assert.equal(statements.mock.callCount(), 6)
  assert.equal(external.mock.callCount(), 2)
})

test('industry ranks use the selected company’s latest disclosed period and persist alongside the latest business mix', async (t) => {
  const { call, restart } = await fixture(t)
  t.mock.method(Date, 'now', () => midnight('2026-12-17'))
  const code = '600176.SH'
  const peer = '605006.SH'
  const late = '301526.SZ'
  const period = '2026-09-30'
  const financial = (stock: string, REPORT_DATE: string, NOTICE_DATE: string, revenue: number) => ({
    SECUCODE: stock, REPORT_DATE, NOTICE_DATE, CURRENCY: 'CNY', OPERATE_INCOME_PK: revenue, NETPROFIT: revenue / 5,
  })
  const data = [
    financial(peer, period, '2026-10-30', 800),
    financial(code, period, '2026-10-20', 600),
    financial(late, period, '2026-12-19', 1000),
    financial(late, '2026-06-30', '2026-08-30', 900),
  ]
  const business = (REPORT_DATE: string, MAINOP_TYPE: string, ITEM_NAME: string) => ({
    SECUCODE: code, REPORT_DATE, MAINOP_TYPE, ITEM_NAME, MAIN_BUSINESS_INCOME: 100, MBI_RATIO: 0.75,
  })
  const upstream = t.mock.method(globalThis, 'fetch', async (input: URL | Request | string) => {
    const url = new URL(String(input))
    const name = url.searchParams.get('reportName')
    if (url.pathname.endsWith('/BusinessAnalysis/PageAjax')) return Response.json({ zygcfx: [
      business(period, '2', '单季记录'), business('2026-06-30', '2', '主营产品'), business('2025-12-31', '3', '旧地区'),
    ] })
    if (url.pathname.endsWith('/clist/get')) return Response.json({ rc: 0, data: { total: 3, diff: [
      { f12: '600176', f13: 1, f14: '当前', f20: 3000 },
      { f12: '605006', f13: 1, f14: '同行', f20: 2000 },
      { f12: '301526', f13: 0, f14: '尚未披露', f20: 500 },
    ] } })
    if (name === 'RPT_F10_ORG_BASICINFO') return Response.json({ result: { data: [
      { SECUCODE: code, BOARD_CODE_BK_1LEVEL: 'BK1208', BOARD_NAME_1LEVEL: '建筑材料' },
    ] } })
    const filter = url.searchParams.get('filter')
    return Response.json({ result: { data: filter === `(SECUCODE="${code}")` ? data.filter((row) => row.SECUCODE === code) : data } })
  })
  const feed = (name: string, mode: string) => call('GET', `deep-research/${name}?thscode=${code}&cacheMode=${mode}`)
  assert.equal((await feed('industryPosition', 'only')).data, null)
  const ranks = (await feed('industryPosition', 'load')).data
  assert.equal(ranks.data.reportPeriod, period)
  assert.deepEqual(ranks.data.peers.map((row: { values: { revenue: number | null } }) => row.values.revenue), [600, 800, null])
  const mix = (await feed('businessComposition', 'load')).data
  assert.equal(mix.data.period, '2026-06-30')
  assert.equal(mix.data.dimensions.product[0].revenueShare, 75)
  assert.deepEqual(mix.data.dimensions.region, [])
  const calls = upstream.mock.callCount()
  await restart()
  assert.deepEqual((await feed('industryPosition', 'only')).data, ranks)
  assert.deepEqual((await feed('businessComposition', 'only')).data, mix)
  assert.equal(upstream.mock.callCount(), calls)
})

test('research quote keeps the verified SQLite closing snapshot across a restart until the next trading open', async (t) => {
  const { call, market, restart } = await fixture(t)
  let now = Date.parse('2026-12-18T14:58:00+08:00')
  let quoteTime = now
  t.mock.method(Date, 'now', () => now)
  const quotes = t.mock.fn(async () => ({
    item: [{ thscode: exampleStock.tsCode, last_price: 100, prev_price: 98 }],
    timestamp: quoteTime,
  }))
  const history = t.mock.fn(async () => ({
    item: [{ date_ms: midnight('2026-12-18'), close_price: 100, open_price: 98, high_price: 102, low_price: 97 }],
    timestamp: now,
  }))
  t.mock.method(market.fu, 'stocks', quotes)
  t.mock.method(market.fu, 'get', history)
  const quote = () => call('GET', 'deep-research/quote?thscode=' + exampleStock.tsCode)
  const intraday = await quote()
  assert.equal(intraday.code, 200)

  now = Date.parse('2026-12-18T15:02:00+08:00')
  const delayed = await quote()
  assert.equal(delayed.data.dataTime, '2026-12-18 14:58:00')
  now = quoteTime = Date.parse('2026-12-18T15:08:00+08:00')
  const closed = await quote()
  assert.equal(closed.data.dataTime, '2026-12-18 15:08:00')
  assert.equal(quotes.mock.callCount(), 3)
  assert.equal(history.mock.callCount(), 3)

  now = Date.parse('2026-12-21T09:29:59+08:00')
  const restarted = await restart()
  assert.deepEqual((await quote()).data, closed.data)
  assert.equal(quotes.mock.callCount(), 3)
  assert.equal(history.mock.callCount(), 3)

  now = quoteTime = Date.parse('2026-12-21T09:30:00+08:00')
  t.mock.method(restarted.market.fu, 'stocks', quotes)
  t.mock.method(restarted.market.fu, 'get', history)
  assert.equal((await quote()).data.dataTime, '2026-12-21 09:30:00')
  assert.equal(quotes.mock.callCount(), 4)
  assert.equal(history.mock.callCount(), 4)
})

test('long strength history persists only a confirmed closing series until the next trading open', async (t) => {
  const { call, restart } = await fixture(t)
  const friday = '2026-12-18'
  let now = Date.parse(friday + 'T14:55:00+08:00')
  let quotedAt = now
  let close = 98
  t.mock.method(Date, 'now', () => now)
  const provider = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const url = new URL(String(input))
    const code = exampleStock.tsCode.slice(0, 6)
    assert.equal(url.searchParams.get('secid'), '1.' + code)
    if (url.pathname.endsWith('/kline/get')) {
      assert.equal(url.searchParams.get('fqt'), '1')
      assert.equal(url.searchParams.get('beg'), '20151218')
      assert.equal(url.searchParams.get('klt'), '101')
      return Response.json({ data: { code, klines: [
        friday + ',95,100,110,90,60', '2016-09-14,50,50,51,49,100', '2026-12-21,101,101,102,100,10',
      ] } })
    }
    return Response.json({ data: { f57: code, f43: close * 100, f59: 2, f86: quotedAt / 1000 } })
  })
  const history = (mode: 'only' | 'load') => call('GET',
    'deep-research/strengthHistory?thscode=' + exampleStock.tsCode + '&cacheMode=' + mode)
  assert.equal((await history('only')).data, null)
  assert.equal(provider.mock.callCount(), 0)
  const live = (await history('load')).data
  assert.equal(live.data.dataTime, '')
  assert.equal(live.data.bars.length, 2)
  assert.equal(live.data.bars[0].date, '2016-09-14')

  now = Date.parse(friday + 'T15:02:00+08:00')
  await history('load')
  assert.equal((await history('only')).data, null)

  now = quotedAt = Date.parse(friday + 'T15:05:00+08:00')
  await history('load')
  assert.equal((await history('only')).data, null)
  close = 100
  const firstOpen = Date.parse('2026-12-21T09:30:00+08:00')
  const stored = (await history('load')).data
  assert.equal(stored.data.dataTime, friday + ' 15:05:00')
  assert.equal(stored.expiresAt, firstOpen)
  assert.equal(provider.mock.callCount(), 7)

  now = firstOpen - 1
  await restart()
  assert.deepEqual((await history('only')).data, stored)
  assert.deepEqual((await history('load')).data, stored)
  assert.equal(provider.mock.callCount(), 7)

  now = firstOpen
  assert.equal((await history('only')).data, null)
  assert.equal(provider.mock.callCount(), 7)
})

test('dividend ability and the events timeline reuse the full SQLite dividend history', async (t) => {
  const { call, restart } = await fixture(t)
  const now = midnight('2026-12-17')
  t.mock.method(Date, 'now', () => now)
  const fetches = t.mock.method(globalThis, 'fetch', async (input: string | URL | Request) => {
    const query = new URL(String(input)).searchParams
    const first = query.get('pageNumber') === '1'
    assert.equal(query.get('reportName'), 'RPT_SHAREBONUS_DET')
    assert.equal(query.get('filter'), '(SECUCODE="600519.SH")')
    return Response.json({ result: { pages: 2, data: [{
      SECUCODE: exampleStock.tsCode, REPORT_DATE: first ? '2025-12-31' : '2024-12-31',
      NOTICE_DATE: first ? '2026-06-01' : '2025-06-01', EX_DIVIDEND_DATE: first ? '2026-06-26' : '2025-06-26',
      PRETAX_BONUS_RMB: first ? 7.5 : 5, TOTAL_SHARES: 1e8, BASIC_EPS: 2.48,
      ASSIGN_PROGRESS: first ? '实施分配' : '预披露',
    }] } })
  })
  const feed = (name: string, mode = '') => call('GET', `deep-research/${name}?thscode=${exampleStock.tsCode}${mode ? '&cacheMode=' + mode : ''}`)
  const events = await feed('dividends')
  assert.equal(events.code, 200)
  const history = (await feed('dividendHistory', 'only')).data
  assert.deepEqual(history.data, events.data)
  assert.equal(history.expiresAt, now + 86400000)
  assert.equal(history.data[0].cashPerShare, .75)
  assert.equal(history.data[0].estimatedCashTotal, 75_000_000)
  assert.equal(history.data[0].exDividendDate, '2026-06-26')
  assert.equal(history.data[1].exDividendDate, '')
  await restart()
  assert.deepEqual((await feed('dividendHistory', 'only')).data, history)
  assert.equal(fetches.mock.callCount(), 2)
})
