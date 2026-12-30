import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { ChatSource } from '../../shared/chat.ts'
import { condition, defaultStrategy, type BacktestParams, type BacktestResult } from '../../shared/quant.ts'
import { backtestSnapshot, screenSnapshot } from './chatQuant.ts'
import { followUps, researchStocks, setChatDraft, takeChatDraft } from './chatResearch.ts'

const t = (key: string) => key
const stock = { code: '000858.SZ', name: '五粮液' }
const asOf = '2025-01-01'

test('drafts are consumed once and follow-ups preserve only relevant attachments', () => {
  const attachment = { tool: 'portfolio' as const, holdingIds: [5] }
  const draft = { question: '分析我的持仓', attachment }
  setChatDraft(draft)
  assert.deepEqual(takeChatDraft(), draft)
  assert.equal(takeChatDraft(), undefined)
  const sources: ChatSource[] = [
    { id: 1, tool: 'portfolio', asOf, facts: ['holding'] },
    { id: 2, tool: 'quote', stock, asOf, facts: ['ok'] },
    { id: 3, tool: 'financial', stock, asOf, facts: [] },
  ]
  assert.deepEqual(researchStocks(sources), [stock])
  const options = followUps(sources, attachment)
  assert.deepEqual(options[0].attachment, attachment)
  assert.ok(options.some((o) => o.key === 'financial' && !o.attachment))
  assert.equal(
    options.some((o) => o.key === 'quote'),
    false,
  )
})

test('suggestions prioritize price declines and high valuation percentiles from the current answer', () => {
  const chart = { ...stock, asOf, dates: [], series: {}, metrics: { priceReturn: -1, peTtmPercentile: 93 } }
  const items = followUps([{ id: 1, tool: 'quote', stock, asOf, facts: ['ok'], datasets: [chart] }])
  assert.deepEqual(
    items.slice(0, 2).map((o) => o.key),
    ['premium', 'weakness'],
  )
})

test('screen snapshot preserves nested logic, factor values and score details, excluding unrelated holdings', () => {
  const strategy = defaultStrategy()
  strategy.codes = ['600519.SH']
  strategy.conditions.conditions = [
    condition('volumeRatio', 'gte', 1.5),
    {
      logic: 'or',
      conditions: [condition('pe', 'between', 10, 20), condition('pb', 'lt', 2)],
    },
  ]
  const attachment = screenSnapshot(
    {
      ...stock,
      date: asOf,
      values: { pe: 15, pb: 2.5, volumeRatio: 1.9 },
      score: 88,
      scoreDetails: [
        { factor: 'pe', value: 15, score: 40, contribution: 17, direction: 'asc', weightPercent: 42.5 },
      ],
    },
    strategy,
    t,
  )
  assert.equal(attachment.tool, 'screen')
  const text = attachment.facts.join(' ')
  assert.match(text, /1.9.*1.5.*quant.and.*15.*10.*20.*quant.or/)
  assert.match(text, /scoreContribution 17/)
  assert.doesNotMatch(text, /600519/)
})

test('backtest snapshot uses the first deepest drawdown and its recovery, and avoids sending trades', () => {
  const params: BacktestParams = {
    strategy: defaultStrategy(),
    start: asOf,
    end: '2025-01-06',
    benchmark: '000300.SH',
    initialCash: 100,
    maxPositions: 5,
    holdingDays: 5,
    rebalanceDays: 1,
    allocation: 'equal',
    commission: 0.03,
    stampDuty: 0.05,
    slippage: 0.1,
    stopLoss: 0,
    takeProfit: 0,
    maxWeight: 20,
  }
  const result: BacktestResult = {
    coverage: { start: params.start, end: params.end, days: 6, stocks: 10 },
    metrics: {
      sharpe: null,
      annualReturn: 1,
      totalReturn: 1,
      excessReturn: null,
      maxDrawdown: 15,
      winRate: null,
      profitRatio: null,
    },
    equity: [0, 0, 9, 15, 3, 0].map((drawdown, i) => ({
      date: '2025-01-0' + (i + 1),
      value: 100 - drawdown,
      drawdown,
      benchmark: null,
      invested: 0,
    })),
    trades: [],
    holdings: [],
    rebalances: [],
    missingDates: [],
  }
  params.strategy.conditions.conditions = [condition('roe', 'gt', 15)]
  const labels: Record<string, string> = {
    'quant.commission': '佣金（%）',
    'quant.slippage': 'Slippage (%)',
    'quant.factors.roe': 'ROE（%）',
  }
  const snapshot = backtestSnapshot({ id: 4, params, result }, (key) => labels[key] ?? t(key))
  assert.equal(snapshot.tool, 'backtest')
  assert.match(snapshot.facts.join(), /佣金 0.03%.*Slippage 0.1%/)
  assert.match(snapshot.facts.join(), /ROE quant.op.gt 15%/)
  assert.match(snapshot.facts.join(), /2025-01-02 · 2025-01-04 · 2025-01-06/)
  assert.match(snapshot.facts.join(), /maxDrawdown 15%/)
  assert.equal('trades' in snapshot, false)
})
