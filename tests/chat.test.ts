import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { condition, defaultStrategy, type StrategyDefinition } from '../shared/quant.js'
import { makeApp } from '../server/app.js'
import { scopedSources } from '../shared/chat.js'
import { chatPrompts, comparisonOrder, trimComparison } from '../server/ai/chatAnswer.js'
import { checkChatCitations } from '../server/ai/chatCitations.js'
import { planChat } from '../server/ai/chatPlan.js'
import type { Message } from '../server/ai/model.js'
import type { ChatAttachment, ChatSelection, ChatScope, ChatSource } from '../shared/chat.js'

const items = [
  { tsCode: '600519.SH', name: '贵州茅台' },
  { tsCode: '000858.SZ', name: '五粮液' },
  { tsCode: '002594.SZ', name: '比亚迪' },
  { tsCode: '300750.SZ', name: '宁德时代' },
  { tsCode: '000001.SZ', name: '平安银行' },
  { tsCode: '920001.BJ', name: '北交示例' },
]
async function fixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'metrix-chat-'))
  const { app, db, models, market, portfolio, quant, chat } = await makeApp(dir, false)
  t.after(async () => {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  db.save('basics', { items })
  t.mock.method(models, 'current', () => ({}))
  const id = db.create('session', { sessionName: 'test' }).id
  const ask = async (
    content?: string,
    locale = 'zh-CN',
    attachment?: ChatAttachment,
    selection?: ChatSelection,
  ) => {
    const response = await app.inject({
      method: 'POST',
      url: content ? '/api/chat/send' : '/api/chat/session/' + id + '/regenerate',
      payload: content ? { sessionId: id, content, locale, attachment, selection } : undefined,
    })
    assert.match(response.body, /event: done/)
    const row = db.messages(id).at(-1)!
    return { wire: response.body, row, scope: row.scope as ChatScope, sources: row.sources as ChatSource[] }
  }
  const cache = (key: string, value: unknown) =>
    db.sql
      .prepare('INSERT OR REPLACE INTO research_cache VALUES (?,?,?)')
      .run(key, JSON.stringify(value), Date.now() + 60000)
  return { id, ask, app, models, db, market, portfolio, cache, quant, chat }
}

test('chat resolves ordered stocks, inherits tools and range, supports clarification and resets on a new target', async (t) => {
  const { models } = await fixture(t)
  t.mock.method(models, 'run', () => {
    throw Error('offline')
  })
  const resolve = (text: string, scope?: ChatScope) =>
    planChat(text, items, scope, models, new AbortController().signal, false)
  const first = await resolve('分析贵州茅台 600519 近三年估值')
  assert.deepEqual(first.scope.tools, ['valuation'])
  const both = await resolve('和五粮液对比一下', first.scope)
  assert.deepEqual(
    both.scope.stocks.map((s) => s.name),
    ['贵州茅台', '五粮液'],
  )
  assert.deepEqual(both.scope.range, { unit: 'years', count: 3 })
  assert.deepEqual(both.scope.tools, ['valuation'])
  const finance = await resolve('再看看两家的现金流', both.scope)
  assert.deepEqual(finance.scope.tools, ['financial'])
  assert.equal(finance.scope.metric, 'cashFlow')
  assert.deepEqual((await resolve('看两家的 K 线', finance.scope)).scope.tools, ['quote'])
  const mixed = await resolve('再比较两家近三年现金流和估值', both.scope)
  assert.deepEqual(mixed.scope.tools, ['financial', 'valuation'])
  assert.equal(mixed.scope.metric, 'cashFlow')
  const longer = await resolve('把时间范围改成五年', finance.scope)
  assert.equal(longer.scope.range?.count, 5)
  assert.equal(longer.scope.metric, 'cashFlow')
  assert.deepEqual(longer.scope.tools, ['financial'])
  const ambiguous = await resolve('那它的走势呢', longer.scope)
  assert.match(ambiguous.clarification!, /哪一只/)
  const chosen = await resolve('后者', ambiguous.scope)
  assert.deepEqual(
    chosen.scope.stocks.map((s) => s.name),
    ['五粮液'],
  )
  assert.deepEqual(chosen.scope.tools, ['quote'])
  const next = await resolve('比亚迪近20个交易日的走势和主力资金流', chosen.scope)
  assert.deepEqual(next.scope.tools, ['quote', 'capital'])
  assert.deepEqual(next.scope.range, { unit: 'days', count: 20 })
  assert.equal(next.scope.stocks.length, 1)
  assert.deepEqual((await resolve('看看上证指数最近的走势', next.scope)).scope.tools, ['market'])
  assert.deepEqual((await resolve('看看行业轮动')).scope.tools, ['rotation'])
  assert.ok((await resolve('对比600519和920001')).clarification)
  assert.ok((await resolve('300750 999999')).clarification)
  assert.ok((await resolve('对比600519 000858 300750 002594 000001')).clarification)
  assert.ok(!(await resolve('机构持仓情况')).scope.tools.includes('portfolio'))
})

test('model-assisted routing resolves literal short names only and cannot request portfolio data', async (t) => {
  const { models } = await fixture(t)
  const resolve = () =>
    planChat('看看茅台怎么样', items, undefined, models, new AbortController().signal, false)
  const call = t.mock.method(models, 'run', async () => ({
    content: '{"mentions":["茅台","五粮液"],"tools":["valuation"]}',
    tokens: 5,
  }))
  const result = await resolve()
  assert.deepEqual(result.scope.stocks, [{ name: '贵州茅台', code: '600519.SH' }])
  assert.deepEqual(result.scope.tools, ['valuation'])
  assert.equal(result.tokens, 5)
  const mixed = await planChat(
    '茅台和五粮液的估值',
    items,
    undefined,
    models,
    new AbortController().signal,
    false,
  )
  assert.deepEqual(
    mixed.scope.stocks.map((s) => s.name),
    ['贵州茅台', '五粮液'],
  )
  call.mock.mockImplementation(async () => ({
    content: '{"mentions":["茅台"],"tools":["portfolio"]}',
    tokens: 5,
  }))
  assert.ok((await resolve()).clarification)
})

test('streamed sources use actual quote computations, tolerate missing data and reject unbacked citations', async (t) => {
  const { ask, db, id, models, market } = await fixture(t)
  const calls: string[] = []
  t.mock.method(market, 'stockOverview', async (code: string) => {
    calls.push(code)
    if (code === '002594.SZ') throw Error('unavailable')
    return {
      dataTime: '2025-02-03 15:00:00',
      quote: { lastPrice: 120, changePct: 1 },
      bars: Array.from({ length: 21 }, (_, i) => ({
        date: '2025-01-' + String(i + 1).padStart(2, '0'),
        open: 99 + i,
        high: 101 + i,
        low: 98 + i,
        close: 100 + i,
        volume: 100,
      })),
    }
  })
  const run = t.mock.method(models, 'run', async (prompts: Message[]) => {
    assert.match(prompts[0].content, /涨跌幅 20%/)
    assert.match(prompts[0].content, /未取得可用数据/)
    assert.doesNotMatch(prompts[0].content, /"datasets"|"dates"|"series"/)
    return { content: '涨幅 20% [1] [2] [99]', tokens: 5 }
  })
  const first = await ask('对比宁德时代和比亚迪的技术面')
  assert.deepEqual(calls, ['300750.SZ', '002594.SZ'])
  assert.match(first.wire, /event: sources/)
  assert.deepEqual(
    first.sources.map((s) => s.stock?.name),
    ['宁德时代', '比亚迪'],
  )
  assert.equal(first.sources[1].facts.length, 0)
  assert.equal(first.sources[1].datasets, undefined)
  const chart = first.sources[0].datasets![0]
  assert.equal(chart.metrics.latest, 120)
  assert.equal(chart.from, '2025-01-01')
  assert.equal(chart.series.open[0], 99)
  assert.equal(chart.series.close.at(-1), 120)
  assert.equal(chart.metrics.priceReturn?.toFixed(2), '20.00')
  assert.match(first.wire, /"status":"running"/)
  const events = first.row.steps.map((step: { status: string }) => step.status)
  assert.deepEqual(events.slice(0, -1), ['completed', 'completed', 'failed', 'completed'])
  assert.match(first.wire, /"datasets":/)
  assert.equal(first.row.citationWarning, true)
  assert.equal(first.row.content.trim(), '涨幅 20% [1]')
  const again = await ask()
  assert.equal(again.row.id, first.row.id)
  assert.equal(db.messages(id).length, 2)
  const missing = await ask('比亚迪技术面')
  assert.match(missing.row.content, /未取得可用数据/)
  assert.equal(run.mock.callCount(), 2)
})

test('holding outlook uses adjusted history for each requested horizon and retains available fundamentals', async (t) => {
  const { ask, cache, db, models, quant } = await fixture(t)
  const code = '600176.SH'
  db.save('basics', { items: [{ tsCode: code, name: '中国巨石' }] })
  t.mock.method(globalThis, 'fetch', async () => { throw Error('offline') })
  cache('valuation:' + code, [{ date: '2024-12-31', peTtm: 12 }])
  cache('financials:' + code, [
    { periodEnd: '2024-12-31', disclosed: '2025-03-01', values: { 经营现金流净额: 120000000 } },
  ])
  const points = [10, 15, 20, 30].map((close, i) => ({
    date: ['2020-06-30', '2022-06-30', '2024-06-30', '2025-06-30'][i], close, volume: 100,
  }))
  let bars = points
  const fallback = t.mock.method(quant.priceSpread, 'adjustedHistory', async () => ({
    points: bars, coverage: { source: 'warehouse', providers: ['Fuyao'] },
  }))
  t.mock.method(models, 'run', async () => ({ content: '历史表现见 [1]。', tokens: 1 }))

  const first = await ask('中国巨石我现在亏损了，有必要长期持有吗？分析一下持有1年，3年，5年的收益')
  assert.deepEqual(first.scope.tools, ['quote', 'valuation', 'financial'])
  assert.deepEqual(first.scope.range, { count: 5, unit: 'years' })
  assert.deepEqual(first.scope.returnYears, [1, 3, 5])
  const [quote, valuation, financial] = first.sources
  for (const [year, change] of [[1, 50], [3, 100], [5, 200]])
    assert.ok(quote.facts.some(f => f.includes('近 ' + year + ' 年') && f.includes('涨跌幅 ' + change + '%')))
  assert.match(quote.facts.join(), /Fuyao/)
  assert.ok(valuation.facts.length && financial.facts.length)

  const different = await ask('比较中国巨石持有3、5年的收益')
  assert.deepEqual(different.scope.returnYears, [3, 5])
  assert.doesNotMatch(different.sources[0].facts.join(), /近 1 年/)
  bars = points.slice(1)
  const partial = (await ask()).sources[0]
  assert.match(partial.warning!, /5 年/)
  assert.match(partial.facts.join(), /近 3 年.*涨跌幅 100%/)
  assert.doesNotMatch(partial.facts.join(), /近 5 年/)
  assert.equal(fallback.mock.callCount(), 3)

  bars = []
  const unavailable = await ask('刷新中国巨石长期持有1、3、5年的收益')
  assert.equal(unavailable.sources[0].facts.length, 0)
  assert.match(unavailable.sources[0].warning!, /缺少可用的复权日线/)
  assert.ok(unavailable.sources[1].facts.length)
  assert.doesNotMatch(unavailable.row.content, /本次未取得可用数据/)
})

test('persisted comparison scope drives valuation and statement feeds, then resolves a singular follow-up', async (t) => {
  const { ask, models, cache } = await fixture(t)
  for (const code of ['600519.SH', '000858.SZ']) {
    cache('valuation:' + code, [
      { date: '2024-01-01', peTtm: 20 },
      { date: '2024-12-31', peTtm: 10 },
    ])
    cache('financials:' + code, [
      { periodEnd: '2024-12-31', disclosed: '2025-03-01', values: { 经营现金流净额: 123000000 } },
    ])
    for (const key of [
      'cashFlows:' + code + ':2',
      'assetStructure:' + code + ':3',
      'profitabilityHistory:' + code + ':4',
    ])
      cache(key, [])
  }
  t.mock.method(models, 'run', async () => ({ content: '参考 [1]', tokens: 1 }))
  const both = await ask('对比五粮液和贵州茅台近五年的估值')
  assert.equal(both.sources.length, 2)
  assert.deepEqual(both.sources[0].datasets![0].series.peTtm, [20, 10])
  assert.equal(both.sources[0].datasets![0].metrics.peTtmPercentile, 50)
  assert.match(both.sources[0].facts.join(), /历史分位 50.00%/)
  assert.match(both.sources[0].warning!, /未覆盖/)
  const singular = await ask('它的现金流怎么样')
  assert.equal(singular.row.steps.at(-1).state, 'clarification')
  const chosen = await ask('前者')
  assert.equal(chosen.sources.length, 1)
  assert.equal(chosen.sources[0].stock?.name, '五粮液')
  assert.match(chosen.sources[0].facts.join(), /经营现金流净额 1.23 亿元/)
  assert.equal(chosen.scope.range?.count, 5)
  assert.equal(chosen.sources[0].datasets![0].preferredMetric, 'cashFlow')
  assert.deepEqual(chosen.sources[0].datasets![0].series.cashFlow, [123000000])
})

test('portfolio data is scoped to explicit requests and does not follow into public prompts', async (t) => {
  const { ask, models, portfolio } = await fixture(t)
  const list = t.mock.method(portfolio, 'list', () => ({
    summary: { totalMarketValue: 500 },
    holdings: [
      {
        stockName: '贵州茅台',
        stockCode: '600519.SH',
        brokerName: 'private-broker',
        currentPrice: 100,
        profitLossPercent: 1,
      },
      { stockName: 'other-position', stockCode: '000858.SZ' },
    ],
  }))
  const prompts: Message[][] = []
  t.mock.method(models, 'run', async (messages: Message[]) => {
    prompts.push(messages)
    return { content: 'sensitive-answer [1]', tokens: 1 }
  })
  await ask('我的贵州茅台持仓盈亏')
  assert.match(JSON.stringify(prompts[0]), /100 CNY/)
  assert.doesNotMatch(JSON.stringify(prompts[0]), /private-broker|other-position/)
  await ask('什么是市盈率')
  assert.equal(list.mock.callCount(), 1)
  assert.doesNotMatch(JSON.stringify(prompts[1]), /sensitive-answer|100 CNY/)
})

test('stop while a shared feed is pending does not wait for the feed or start generation', async (t) => {
  const { ask, models, market, app, id } = await fixture(t)
  const ready = Promise.withResolvers<void>()
  t.mock.method(market, 'stockOverview', () => {
    ready.resolve()
    return new Promise(() => {})
  })
  const run = t.mock.method(models, 'run')
  const request = ask('贵州茅台技术面')
  await ready.promise
  await app.inject({ method: 'POST', url: '/api/chat/session/' + id + '/stop', payload: {} })
  assert.equal((await request).row.steps.at(-1).state, 'stopped')
  assert.equal(run.mock.callCount(), 0)
})

test('numeric checks match units, signs and referenced rows independently', () => {
  const sources: ChatSource[] = [
    { id: 1, tool: 'quote', asOf: '2025-01-01', facts: ['现价 10 CNY · 涨跌幅 -2%'] },
    { id: 2, tool: 'financial', asOf: '2024-12-31', facts: ['营收 1.25 亿元'] },
  ]
  const check = (text: string) => checkChatCitations(text, sources).citationWarning
  assert.equal(check('现价 10 元，跌幅 -2.00% [1]\n营收 12,500 万元 [2]'), false)
  assert.equal(check('现价 10 元 [2]'), true)
  assert.equal(check('涨幅 2% [1]'), true)
  assert.equal(check('涨跌幅 2% [1]'), true)
  assert.equal(check('累计下跌 2%，跌幅 2.00% [1]'), false)
  assert.equal(check('Fell by 2% [1]'), false)
  assert.equal(check('跌 2% [2]'), true)
  assert.equal(check('下跌 2.01% [1]'), true)
  assert.equal(check('没有对应来源'), true)
})

test('screen and backtest snapshots supply bounded, cited evidence and survive regeneration', async (t) => {
  const { ask, models, market, app, id } = await fixture(t)
  const prompts: Message[][] = []
  t.mock.method(models, 'run', async (messages: Message[]) => {
    prompts.push(messages)
    return { content: '核对 [1]', tokens: 1 }
  })
  const overview = t.mock.method(market, 'stockOverview', async () => {
    throw Error('offline')
  })
  const screen: ChatAttachment = {
    tool: 'screen',
    asOf: '2025-01-01',
    stock: { name: '五粮液', code: '000858.SZ' },
    strategy: 'preset:breakout',
    facts: ['量比 1.7 ≥ 1.5'],
  }
  const first = await ask('为什么入选？', 'zh-CN', screen)
  assert.deepEqual(first.sources[0].facts, screen.facts)
  assert.match(prompts[0][0].content, /量比 1.7/)
  assert.doesNotMatch(prompts[0][0].content, /preset:breakout/)
  assert.deepEqual((await ask()).sources, first.sources)
  assert.equal(overview.mock.callCount(), 0)
  const next = await ask('那它的技术面呢？')
  assert.equal(next.sources[0].stock?.code, '000858.SZ')
  assert.equal(overview.mock.callCount(), 1)
  const backtest = await ask('失效区间？', 'zh-CN', {
    tool: 'backtest',
    taskId: 22,
    facts: ['最大回撤 18%'],
    asOf: '2025-06-30',
  })
  assert.equal(backtest.sources[0].tool, 'backtest')
  assert.match(prompts.at(-1)![0].content, /最大回撤 18%/)
  assert.deepEqual(prompts.at(-1)!.slice(1), [{ role: 'user', content: '失效区间？' }])
  const invalid = await app.inject({
    method: 'POST',
    url: '/api/chat/send',
    payload: { sessionId: id, content: 'x', attachment: { ...screen, facts: [] } },
  })
  assert.equal(invalid.json().code, 400)
})

test('a filtered portfolio request never expands to other accounts, totals or model-visible IDs', async (t) => {
  const { ask, models, db } = await fixture(t)
  const accountId = db.create('account', { brokerName: 'private broker', accountNumber: 'private number' }).id
  const row = { stockName: '宁德时代', stockCode: '300750.SZ', quantity: 10, cachedPrice: 100, cost: 80 }
  const holding = db.create('holding', { ...row, accountId })
  db.create('holding', { ...row, accountId: db.create('account', { brokerName: 'other' }).id, quantity: 333 })
  const prompts: Message[][] = []
  t.mock.method(models, 'run', async (messages: Message[]) => {
    prompts.push(messages)
    return { content: '持仓 [1]', tokens: 1 }
  })
  const request = await ask('分析我的持仓', 'zh-CN', { tool: 'portfolio', holdingIds: [holding.id] })
  assert.equal(request.sources[0].facts.length, 1)
  assert.match(request.sources[0].facts[0], /市值 1000 CNY/)
  assert.doesNotMatch(JSON.stringify(prompts), /private|33300|34300|holdingIds/)
  db.remove('holding', holding.id)
  assert.equal((await ask()).sources[0].facts.length, 0)
  assert.equal(prompts.length, 1)
})

test('saved research is idempotent, versioned and independent of session deletion', async (t) => {
  const { ask, db, models, app, id } = await fixture(t)
  let version = 0
  t.mock.method(models, 'run', async () => ({ content: 'answer ' + ++version + ' [1]', tokens: 1 }))
  const first = await ask('分析策略', 'zh-CN', { tool: 'backtest', asOf: '2025-01-01', facts: ['回撤 4%'] })
  const root = '/api/chat/research'
  const save = async (messageId: number, revision: string) =>
    (await app.inject({ method: 'POST', url: root, payload: { messageId, revision } })).json()
  const { revision, id: messageId } = first.row
  assert.match(first.wire, new RegExp(revision))
  assert.equal((await save(db.messages(id)[0].id, revision)).code, 400)
  const saved = (await save(messageId, revision)).data
  assert.equal((await save(messageId, revision)).data.id, saved.id)
  const next = await ask()
  assert.equal((await save(messageId, revision)).code, 409)
  assert.notEqual((await save(messageId, next.row.revision)).data.id, saved.id)
  await app.inject({ method: 'DELETE', url: '/api/chat/session/' + id })
  const summaries = (await app.inject({ url: root })).json().data
  assert.equal(summaries.length, 2)
  assert.equal(summaries[0].messages, undefined)
  const detail = root + '/' + saved.id
  const messages = (await app.inject({ url: detail })).json().data
  assert.equal(messages[0].content, '分析策略')
  assert.equal(messages[1].content, 'answer 1 [1]')
  assert.deepEqual(messages[1].sources, first.sources)
  await app.inject({ method: 'DELETE', url: detail })
  assert.equal((await app.inject({ url: root })).json().data.length, 1)
})

const screening: StrategyDefinition = {
  ...defaultStrategy(),
  name: '低估值',
  description: 'PE between 0 and 20',
  conditions: { logic: 'and', conditions: [condition('pe', 'between', 0, 20)] },
  sort: { factor: 'pe', direction: 'asc' },
}
test('chat runs the real daily selector, keeps its draft for changes, and never starts a backtest or saves implicitly', async (t) => {
  const { ask, models, quant, app } = await fixture(t)
  const inputs: Message[][] = []
  t.mock.method(models, 'run', async (messages: Message[]) => {
    inputs.push(messages)
    return { content: JSON.stringify({ ...screening, limit: inputs.length === 1 ? 10 : 1 }), tokens: 21 }
  })
  const date = '2025-03-10'
  const pool = [items[0], items[1], items[2], items[5]]
  await quant.repository.saveMeta(
    pool.map(({ tsCode, name }) => ({ code: tsCode, name, market: tsCode.slice(-2) })),
    date,
  )
  for (const [index, item] of pool.entries()) {
    await quant.repository.saveDaily([
      {
        code: item.tsCode,
        date,
        open: 12,
        close: 12,
        high: 13,
        low: 11,
        adjusted: 12,
        prevClose: 12,
        amount: 12000,
        volume: 1000,
        turnoverRate: 2,
        pe: [15, 9, 21, 8][index],
        pb: 1,
        ps: 1,
        pcf: 2,
        floatCap: 60,
        marketCap: 90,
        isSt: false,
        tradable: true,
        source: 'fixture',
      },
    ])
  }
  const first = await ask('筛选市盈率在0到20倍的股票，按市盈率升序，回测近三年')
  assert.equal(first.row.tokens, 21)
  assert.deepEqual(
    first.row.screen.rows.map((r: { code: string }) => r.code),
    ['000858.SZ', '600519.SH'],
  )
  assert.equal(first.row.screen.universe, 3)
  assert.equal(first.row.screen.backtestYears, 3)
  assert.match(first.wire, /"screen":\{"strategy"/)
  const next = await ask('改成只取前1只')
  assert.equal(next.row.screen.rows.length, 1)
  assert.equal(next.row.screen.backtestYears, 3)
  assert.match(inputs[1].at(-1)!.content, /previousStrategy/)
  assert.equal((await ask('用这个策略回测近五年')).row.screen.backtestYears, 5)
  assert.equal(inputs.length, 2)
  assert.equal((await app.inject('/api/quant/backtest')).json().data.length, 0)
  assert.equal((await app.inject('/api/quant/strategies')).json().data.saved.length, 0)
  const changed = await ask('重新筛选', 'zh-CN', undefined, { ...screening, limit: 2, backtestYears: 2 })
  assert.equal(changed.row.screen.backtestYears, 2)
  assert.ok(!('backtestYears' in changed.row.screen.strategy))
  assert.equal(changed.row.screen.rows.length, 2)
  assert.deepEqual((await ask()).row.screen, changed.row.screen)
  assert.equal(inputs.length, 2)
})

test('ranked follow-ups resolve the displayed order without rewriting the strategy or silently truncating', async (t) => {
  const { ask, quant, models, cache } = await fixture(t)
  const date = '2025-03-10'
  const rows = items
    .slice(0, 5)
    .reverse()
    .map(({ tsCode, name }) => ({
      name,
      code: tsCode,
      date,
      values: { pe: 10 },
      score: null,
    }))
  for (const row of rows) cache('valuation:' + row.code, [{ date, peTtm: 10, pb: 2, pcf: 3 }])
  const screen = t.mock.method(quant, 'screen', async () => ({
    date,
    total: 5,
    evaluated: 5,
    universe: 5,
    rows,
  }))
  const model = t.mock.method(models, 'run', async () => ({ content: '估值 [1]', tokens: 2 }))
  const run = () => ask('执行筛选', 'zh-CN', undefined, screening)
  await run()
  for (const question of ['对比前五只的估值', '分析第六只的估值']) {
    const { row } = await ask(question)
    assert.equal(row.steps.at(-1).state, 'clarification')
  }
  for (const question of ['对比前两只的估值', '对比前 2 只的估值']) {
    const result = await ask(question)
    assert.deepEqual(
      result.sources.map((item) => item.stock?.code),
      rows.slice(0, 2).map((item) => item.code),
    )
    assert.equal(result.sources[0].tool, 'valuation')
    await run()
  }
  assert.equal((await ask('看看第五只的估值')).scope.stocks[0].code, rows[4].code)
  assert.equal(screen.mock.callCount(), 3)
  assert.equal(model.mock.callCount(), 3)
  const returned = await ask('对比上次选股前两只的估值')
  assert.deepEqual(
    returned.scope.stocks.map((s) => s.code),
    rows.slice(0, 2).map((row) => row.code),
  )
  assert.equal(screen.mock.callCount(), 3)
})

test('unsupported and incomplete rules produce clarification, without falling into stock or portfolio analysis', async (t) => {
  const { ask, models, portfolio, quant } = await fixture(t)
  const holdings = t.mock.method(portfolio, 'list')
  const calls = t.mock.method(quant, 'screen')
  t.mock.method(models, 'run', async () => ({ content: '{"error":"请明确估值指标"}', tokens: 4 }))
  const response = await ask('帮我找低估值股票')
  assert.equal(response.row.content, '请明确估值指标')
  assert.equal(response.row.steps.at(-1).state, 'clarification')
  const invalid = await ask('筛选股票', 'zh-CN', undefined, { ...screening, markets: ['BJ'] })
  assert.equal(invalid.row.steps.at(-1).state, 'clarification')
  assert.equal(calls.mock.callCount(), 0)
  assert.equal(holdings.mock.callCount(), 0)
})

test('scheduled checks use saved rules after chat deletion, respect trading hours, keep the original list and pause', async (t) => {
  const { app, ask, models, quant, chat, id } = await fixture(t)
  const run = t.mock.method(models, 'run')
  const calendar = t.mock.method(quant, 'isTradingDay', async () => true)
  let code = '000858.SZ'
  const screen = t.mock.method(quant, 'screen', async () => ({
    date: '2025-01-06',
    total: 1,
    evaluated: 2,
    universe: 2,
    rows: [{ name: code, code, date: '2025-01-06', values: { pe: 10 }, score: null }],
  }))
  const { row } = await ask('执行筛选', 'zh-CN', undefined, screening)
  const saved = (
    await app.inject({
      method: 'POST',
      url: '/api/chat/research',
      payload: { messageId: row.id, revision: row.revision },
    })
  ).json().data
  await app.inject({ method: 'DELETE', url: '/api/chat/session/' + id })
  const url = '/api/chat/research/' + saved.id
  const action = (action: string) =>
    app.inject({ method: 'PUT', url: url + '/tracking', payload: { action } })
  assert.equal((await action('start')).statusCode, 200)
  code = '600519.SH'
  await chat.tracking.tick('2025-01-05 17:00:00')
  await chat.tracking.tick('2025-01-06 15:59:59')
  assert.equal(calendar.mock.callCount(), 0)
  await chat.tracking.tick('2025-01-06 16:01:00')
  await chat.tracking.tick('2025-01-06 18:01:00')
  const snapshot = (await app.inject(url)).json().data[1]
  assert.equal(snapshot.screen.rows[0].code, '000858.SZ')
  assert.equal(snapshot.tracking.history[0].candidates[0].code, code)
  assert.equal(screen.mock.callCount(), 2)
  screen.mock.mockImplementation(async () => {
    throw Error('offline')
  })
  const updated = (await action('refresh')).json().data
  assert.equal(updated.history[0].failed, true)
  assert.equal(updated.history[1].candidates[0].code, code)
  await action('stop')
  assert.equal((await action('refresh')).statusCode, 400)
  assert.equal(run.mock.callCount(), 0)
})

test('stock checks compare the same metric without the model and reject private research', async (t) => {
  const { db, chat, models, market, portfolio, app } = await fixture(t)
  const run = t.mock.method(models, 'run')
  const list = t.mock.method(portfolio, 'list')
  const stock = { name: '五粮液', code: '000858.SZ' }
  t.mock.method(market, 'stockOverview', async () => ({
    dataTime: '2025-01-15',
    quote: { lastPrice: 115, changePct: 2 },
    bars: [{ date: '2025-01-15', close: 115, volume: 90 }],
  }))
  const answer = {
    scope: { stocks: [stock], tools: ['quote'], mode: 'cumulative' },
    sources: [{ tool: 'quote', datasets: [{ ...stock, asOf: '2025-01-10', metrics: { latest: 100 } }] }],
  }
  const record = db.create('chat-research', {
    messages: [{}, answer],
    tracking: { enabled: true, history: [] },
  })
  const check = await chat.tracking.refresh(record.id)
  assert.equal(check.history[0].metrics?.[0].value, 115)
  const privateRecord = db.create('chat-research', {
    messages: [{}, { ...answer, scope: { ...answer.scope, tools: ['portfolio', 'quote'] } }],
  })
  const result = await app.inject({
    method: 'PUT',
    url: '/api/chat/research/' + privateRecord.id + '/tracking',
    payload: { action: 'start' },
  })
  assert.equal(result.statusCode, 400)
  assert.equal(run.mock.callCount(), 0)
  assert.equal(list.mock.callCount(), 0)
})

test('literal stock lookups bypass the model, use bounded public snapshots and refresh on regeneration', async (t) => {
  const { ask, models, market, cache } = await fixture(t)
  const model = t.mock.method(models, 'run')
  const quotes = t.mock.method(market, 'stockOverview', async () => ({
    dataTime: '2025-03-10 13:00:00',
    quote: { lastPrice: 120, changePct: -2 },
    bars: Array.from({ length: 22 }, (_, i) => ({
      date: '2025-02-' + String(i + 1).padStart(2, '0'),
      open: 100,
      close: 99 + i,
      high: 125,
      low: 96,
      volume: 100,
    })),
  }))
  const first = await ask('贵州茅台 (600519.SH) 现价多少？')
  assert.match(first.row.content, /120 CNY.*-2%.*\[1\]/)
  assert.equal(first.row.tokens, 0)
  assert.match(first.wire, /"partial":true/)
  await ask('贵州茅台多少钱？')
  assert.equal(quotes.mock.callCount(), 1)
  await ask()
  assert.equal(quotes.mock.callCount(), 2)
  cache('valuation:600519.SH', [{ date: '2025-03-10', peTtm: 16, pb: 3, pcf: 9 }])
  const valuation = await ask('市净率呢？')
  assert.match(valuation.row.content, /市净率 3×/)
  assert.doesNotMatch(valuation.row.content, /市盈率/)
  assert.equal(model.mock.callCount(), 0)
})

test('comparison edits preserve order, period and tool; ties and incompatible dates never remove stocks', async (t) => {
  const { ask, models, cache } = await fixture(t)
  t.mock.method(models, 'run', async () => ({ content: '依据 [1]', tokens: 1 }))
  const codes = ['300750.SZ', '002594.SZ', '600519.SH']
  for (const [i, code] of codes.entries()) {
    cache('valuation:' + code, [{ date: '2025-01-02', peTtm: [10, 20, 15][i], pb: 3 }])
    cache('financials:' + code, [
      { periodEnd: '2024-09-30', disclosed: '2024-10-20', values: { 经营现金流净额: 1e7 } },
    ])
    for (const key of [
      'cashFlows:' + code + ':2',
      'assetStructure:' + code + ':3',
      'profitabilityHistory:' + code + ':4',
    ])
      cache(key, [])
  }
  await ask('对比宁德时代和比亚迪的估值')
  const added = await ask('再加上贵州茅台')
  assert.deepEqual(
    added.scope.stocks.map((s) => s.code),
    codes,
  )
  const lookup = await ask('宁德时代、比亚迪、贵州茅台市盈率是多少？')
  assert.equal(lookup.row.tokens, 0)
  assert.doesNotMatch(lookup.row.content, /\n\s*\n/)
  const stocks = lookup.scope.stocks
  assert.deepEqual(comparisonOrder(lookup.sources, stocks).peTtm, ['比亚迪', '贵州茅台', '宁德时代'])
  assert.equal(comparisonOrder(lookup.sources.slice(1), stocks).peTtm, undefined)
  lookup.sources[0].datasets![0].asOf = '2024-12-31'
  assert.equal(comparisonOrder(lookup.sources, stocks).peTtm, undefined)
  assert.ok(
    trimComparison(lookup.scope, lookup.sources, { key: 'peTtm', highest: true }, false).clarification,
  )
  const financial = await ask('只看近三年的盈利能力')
  assert.deepEqual(financial.scope.tools, ['financial'])
  assert.equal((await ask('剔除市净率最高的')).row.steps.at(-1).state, 'clarification')
  const removed = await ask('剔除其中估值最高的')
  assert.match(removed.row.content, /PE \(TTM\).*比亚迪/)
  assert.equal(removed.sources.length, 3)
  assert.deepEqual(
    scopedSources(removed).map((source) => source.stock?.code),
    [codes[0], codes[2]],
  )
  const rest = await ask('剩下两家的现金流怎么样？')
  assert.deepEqual(
    rest.scope.stocks.map((s) => s.code),
    [codes[0], codes[2]],
  )
  assert.equal(rest.scope.range?.count, 3)
  assert.equal(rest.scope.metric, 'cashFlow')
  assert.deepEqual(
    (await ask('移除贵州茅台')).scope.stocks.map((s) => s.code),
    [codes[0]],
  )
})

test('follow-ups include at most three related conclusions without old citations or private turns', () => {
  const scope: ChatScope = {
    stocks: [{ code: '600519.SH', name: '贵州茅台' }],
    tools: ['quote'],
    mode: 'cumulative',
  }
  const turn = (n: number, context = scope) => [
    { role: 'user', content: 'Q' + n },
    {
      role: 'assistant',
      content: 'A' + n + '[1]\n\nDetails',
      scope: context,
      steps: [{ state: 'completed' }],
    },
  ]
  const history = [1, 2, 3, 4].flatMap((n) => turn(n))
  const question = { role: 'user', content: 'Continue' }
  assert.deepEqual(
    chatPrompts([...history, question], scope, false).map((m) => m.content),
    ['Q2', 'A2', 'Q3', 'A3', 'Q4', 'A4', question.content],
  )
  const unrelated = turn(5, { ...scope, stocks: [{ code: '000858.SZ', name: '五粮液' }] })
  const personal = turn(5, { ...scope, tools: ['portfolio'] })
  for (const stop of [unrelated, personal])
    assert.deepEqual(chatPrompts([...history, ...stop, question], scope, false), [question])
})

test('session names and pins persist and an edited question uses its earlier context without deleting later turns', async (t) => {
  const { app, id, db, ask, cache, models } = await fixture(t)
  const other = db.create('session', { sessionName: 'other' })
  const update = (payload: object) => app.inject({ method: 'PUT', url: '/api/chat/session/' + id, payload })
  assert.equal((await update({ sessionName: '  My research  ', pinned: true })).statusCode, 200)
  assert.equal((await update({ sessionName: '  ' })).statusCode, 400)
  assert.equal((await update({ messageCount: 99 })).statusCode, 400)
  t.mock.method(models, 'run', async () => ({ content: '[1]', tokens: 1 }))
  for (const code of ['600519.SH', '000858.SZ'])
    cache('valuation:' + code, [{ date: '2025-03-10', peTtm: 10, pb: 2 }])
  await ask('贵州茅台的市盈率')
  await ask()
  await ask('市净率呢')
  const original = db.messages(id)[2].id
  await ask('五粮液的市盈率')
  const edit = (sessionId: number) =>
    app.inject({
      method: 'POST',
      url: '/api/chat/send',
      payload: { sessionId, content: '市盈率呢', editOf: original },
    })
  assert.equal((await edit(other.id)).statusCode, 404)
  assert.equal((await edit(id)).statusCode, 200)
  assert.equal(db.messages(id).at(-1)?.scope.stocks[0].code, '600519.SH')
  assert.equal((await ask()).scope.stocks[0].code, '600519.SH')
  assert.equal(db.messages(id).length, 8)
  const list = (await app.inject('/api/chat/sessions')).json().data
  assert.equal(list[0].id, id)
  assert.equal(list[0].sessionName, 'My research')
  assert.equal((await update({ pinned: false })).json().data.pinned, false)
})

test('citation checks surface unsupported amounts and invalid ids without accepting the wrong direction', () => {
  const sources: ChatSource[] = [
    { id: 1, tool: 'capital', asOf: '2025-01-01', facts: ['主力净流入 -100000000 CNY'] },
  ]
  assert.equal(checkChatCitations('净流出 **1 亿元** [1]', sources).citationWarning, false)
  assert.deepEqual(checkChatCitations('净流入 1 亿元 [1] [9]', sources).citationIssues, ['[9]', '1 亿元'])
})

test('research tools resolve industry follow-ups and pairwise comparisons without requesting holdings', async (t) => {
  const { models } = await fixture(t)
  t.mock.method(models, 'run', async () => ({ content: '{}', tokens: 1 }))
  const resolve = (text: string, scope?: ChatScope) =>
    planChat(text, items, scope, models, new AbortController().signal, false)
  const single = await resolve('宁德时代近一年的威科夫量价结构和主力筹码')
  assert.deepEqual(single.scope.tools, ['wyckoff', 'chips'])
  const pair = await resolve('和比亚迪的收益率相关性呢？', single.scope)
  assert.deepEqual(pair.scope.tools, ['spread'])
  assert.equal(pair.scope.range?.count, 1)
  assert.equal(pair.scope.stocks.length, 2)
  assert.deepEqual((await resolve('两家所属行业景气度呢？', pair.scope)).scope.stocks, pair.scope.stocks)
  assert.equal((await resolve('宁德时代的价差')).scope.pending, 'compare')
  assert.equal((await resolve('近十年的价差', pair.scope)).clarification?.includes('5 年'), true)
  assert.equal((await resolve('只看盈利质量', pair.scope)).scope.metric, 'cashRatio')
  assert.equal((await resolve('财务健康度呢', pair.scope)).scope.metric, 'debtRatio')
})

test('pair statistics use only common returns and reject constant or undersized samples', async () => {
  const { spreadCorrelation } = await import('../server/quant/priceSpread.js')
  const data = [1, 3, 2, 5, 4].map((n, i) => ({
    date: String(i),
    priceA: n,
    priceB: n * 2,
    spread: -n,
    ratio: 0.5,
  }))
  assert.ok(Math.abs(spreadCorrelation(data)! - 1) < 1e-10)
  assert.equal(spreadCorrelation(data.slice(0, 3)), null)
  assert.equal(spreadCorrelation(data.map((p) => ({ ...p, priceA: 1 }))), null)
})

test('scope editor queries persist through regeneration and forbid private tools, unsupported codes and repeated stocks', async (t) => {
  const { app, id, models, ask, db, quant } = await fixture(t)
  t.mock.method(models, 'run', async () => ({ content: '模型解读 [1]', tokens: 3 }))
  const compare = t.mock.method(quant.priceSpread, 'compare', async () => ({
    history: [{ source: 'warehouse' }, { source: 'warehouse' }],
    adjustmentBasis: 'provider',
    points: [10, 2, 4, 3, 6].map((n, i) => ({
      date: '2025-01-0' + (i + 1),
      priceA: n,
      priceB: n * 2,
      spread: -n,
      ratio: 0.5,
    })),
  }))
  const query = {
    codes: ['300750.SZ', '002594.SZ'],
    tools: ['spread'],
    mode: 'quarter',
    annual: false,
    range: { unit: 'days', count: 4 },
  }
  const apply = (changes: object = {}) =>
    app.inject({
      method: 'POST',
      url: '/api/chat/send',
      payload: { sessionId: id, content: '调整范围', query: { ...query, ...changes } },
    })
  for (const change of [
    { tools: ['portfolio'] },
    { codes: ['600519.SH', '600519.SH'] },
    { codes: ['920001.BJ'] },
    { range: { unit: 'years', count: 50 } },
    { codes: ['600519.SH'] },
  ])
    assert.equal((await apply(change)).json().code, 400)
  assert.equal(db.messages(id).length, 0)
  assert.match((await apply()).body, /event: done/)
  const first = db.messages(id).at(-1)!
  assert.equal(first.sources[0].datasets[0].dates.length, 4)
  assert.match(first.sources[0].facts.join(), /均值 -3.75 CNY/)
  assert.equal(first.sources[0].members[0].name, '宁德时代')
  assert.ok(first.sources[0].collectedAt)
  const again = await ask()
  assert.deepEqual(again.scope, first.scope)
  assert.equal(compare.mock.callCount(), 2)
  assert.equal((await ask('再加上贵州茅台')).sources.length, 3)
})

test('a short Wyckoff window cannot borrow observations and ownership data keeps separate reporting dates', async (t) => {
  const { ask, models, cache, quant } = await fixture(t)
  t.mock.method(models, 'run', async () => ({ content: '分析 [1][2]', tokens: 1 }))
  const points = Array.from({ length: 110 }, (_, i) => ({
    date: new Date(Date.UTC(2025, 0, i + 1)).toISOString().slice(0, 10),
    open: 10,
    close: 10,
    high: 12,
    low: 8,
    volume: 900,
  }))
  t.mock.method(quant.priceSpread, 'wyckoff', async () => ({
    points,
    stage: 'accumulation',
    coverage: { source: 'warehouse' },
    adjustmentBasis: 'provider',
    signals: [],
  }))
  cache('mainControl:300750.SZ', [
    { date: '2025-04-14', values: { mainCost: 22, institutionParticipation: 32 } },
    { date: '2025-04-15', values: { mainCost: 23, institutionParticipation: 33 } },
  ])
  cache('holderCounts:300750.SZ:2', [{ date: '2025-03-31', count: 12345, changePct: -3 }])
  const result = await ask('宁德时代近20个交易日的威科夫量价结构和股东户数')
  const [structure, ownership] = result.sources
  assert.equal(structure.datasets?.[0].dates.length, 20)
  assert.match(structure.warning!, /101/)
  assert.doesNotMatch(structure.facts.join(), /吸筹特征/)
  assert.match(ownership.facts.join(), /32%.*33%.*2025-03-31.*12345/)
  assert.match(ownership.warning!, /未覆盖/)
})

test('financial health and quality reuse filing values, disclose differences and flag incompatible bases', async (t) => {
  const { ask, models, cache, db } = await fixture(t)
  t.mock.method(models, 'run', async () => ({ content: '单季度净现比 0.5× [1]', tokens: 2 }))
  db.save('industry', { '300750.SZ': { name: '电池', code: 'industry' } })
  cache('financials:300750.SZ', [
    {
      periodEnd: '2024-12-31',
      disclosed: '2025-03-12',
      values: { 净利润: 2e8, 经营现金流净额: 1e8, 资产总计: 8e8, 负债合计: 2e8 },
    },
  ])
  cache('cashFlows:300750.SZ:2', [{ date: '2024-12-31', values: { operatingCashNet: 3e8 } }])
  cache('assetStructure:300750.SZ:3', [])
  cache('profitabilityHistory:300750.SZ:4', [])
  const result = await ask('宁德时代财务健康和盈利质量')
  const source = result.sources[0]
  assert.equal(source.datasets![0].metrics.cashRatio, 0.5)
  assert.equal(source.datasets![0].metrics.debtRatio, 25)
  assert.match(source.warning!, /100000000 CNY.*300000000 CNY/)
  assert.match(source.facts.join(), /净现比.*0.5×/)
  assert.ok(result.row.citationWarning)
  assert.ok(result.row.citationIssues.includes('单季度'))
})

test('numeric evidence rejects contradictory direction and incorrect correlation or spread Z', () => {
  const stock = { name: 'pair', code: 'pair' }
  const source: ChatSource = {
    tool: 'spread',
    id: 1,
    asOf: '2025-01-01',
    facts: ['涨跌幅 -2%'],
    datasets: [
      {
        ...stock,
        dates: [],
        series: {},
        asOf: '2025-01-01',
        metrics: { correlation: 0.584, spreadZ: -0.893 },
      },
    ],
  }
  const warning = (line: string) => checkChatCitations(line + ' [1]', [source]).citationWarning
  assert.equal(warning('上涨 -2%'), true)
  assert.equal(warning('相关系数为 0.58，Z 值 -0.89'), false)
  assert.equal(warning('相关性为 -0.58'), true)
  assert.equal(warning('Z 分数 0.89'), true)
})

test('single-stock sector momentum uses the matched sector and identifies a missing mapping', async (t) => {
  const { ask, db, models, market } = await fixture(t)
  db.save('industry', { '300750.SZ': { code: 'B', name: '电池' } })
  t.mock.method(market.rotation, 'snapshot', () => ({
    asOf: '2025-01-01',
    sectors: [
      { code: 'B', name: '电池', change: -2, five: 1, net: 3 },
      { code: 'A', name: '银行', net: 123, change: 0, five: 2 },
    ],
  }))
  t.mock.method(models, 'run', async () => ({ content: '行业 [1]', tokens: 1 }))
  const { sources } = await ask('宁德时代的行业景气度')
  assert.match(sources[0].facts.join(), /电池.*-2%.*1%.*300000000 CNY/)
  assert.doesNotMatch(sources[0].facts.join(), /银行/)
  const missing = await ask('比亚迪的行业景气度')
  assert.match(missing.sources[0].warning!, /比亚迪/)
  assert.equal(missing.sources[0].facts.length, 0)
})

test('concentration aggregates the same stock across selected accounts without exposing excluded holdings', async (t) => {
  const { ask, portfolio, models } = await fixture(t)
  const holdings = [
    ['A', 100],
    ['A', 200],
    ['B', 100],
    ['excluded', 500],
  ].map(([stockCode, marketValue], id) => ({ stockCode, marketValue, id: id + 1, currentPrice: 10 }))
  t.mock.method(portfolio, 'list', () => ({ summary: {}, holdings }))
  t.mock.method(models, 'run', async () => ({ content: '持仓 [1]', tokens: 1 }))
  const { sources } = await ask('我的组合风险', 'zh-CN', { tool: 'portfolio', holdingIds: [1, 2, 3] })
  assert.match(sources[0].facts.join(), /第一大持仓 A 75%/)
  assert.doesNotMatch(sources[0].facts.join(), /excluded/)
})

test('strategy diagnosis follows the screen and only proposes a holding grid until explicit confirmation', async (t) => {
  const { ask, quant, models } = await fixture(t)
  t.mock.method(quant, 'screen', async () => ({
    date: '2025-01-01',
    total: 0,
    evaluated: 1,
    universe: 1,
    rows: [],
  }))
  const model = t.mock.method(models, 'run')
  await ask('执行筛选', 'zh-CN', undefined, screening)
  const request = await ask(
    '为什么这个策略近三年跑输沪深300？分别调整持有期为5天、10天、20天，比较回测结果。',
  )
  assert.deepEqual(request.row.study.values, [5, 10, 20])
  assert.equal(request.row.study.years, 3)
  assert.equal(request.row.study.benchmark, '000300.SH')
  assert.equal(request.row.study.strategy.name, screening.name)
  assert.equal(request.row.study.kind, 'holdingDays')
  assert.match(request.wire, /"study":/)
  assert.deepEqual((await ask()).row.study, request.row.study)
  assert.equal((await ask('调整调仓周期为 1、3、5 天')).row.study.kind, 'rebalanceDays')
  assert.equal((await ask('验证 ROE 阈值 5%、10%、15%')).row.study.factor, 'roe')
  assert.equal((await ask('样本外验证')).row.study.kind, 'split')
  assert.equal(quant.tasks.list('backtest').length, 0)
  assert.equal(model.mock.callCount(), 0)
})
