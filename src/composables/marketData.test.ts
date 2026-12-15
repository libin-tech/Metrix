import assert from 'node:assert/strict'
import test from 'node:test'
import {
  calculateMarketTurnoverAverage,
  getLatestTurnoverItem,
  getUpdatedMarketTurnover,
  groupLimitUpStreaks,
  hasMarketInsightsData,
  MARKET_TURNOVER_THRESHOLD,
  normalizeAStockCode,
  unwrapMarketTurnover,
} from './marketData.ts'

test('连板天梯按连板数而非文本排序，并过滤缺失或重复记录', () => {
  const first = { code: '000001', detail: '1' }
  const second = { code: '600001', detail: '2' }
  const highest = { code: '600002', detail: '10' }
  const rows = [first, second, highest, second, { code: '600003', detail: '' }]

  assert.deepEqual(groupLimitUpStreaks(rows), [
    [10, [highest]],
    [2, [second]],
    [1, [first]],
  ])
})

test('榜单代码按交易所转换为行情工作台可读的完整代码', () => {
  assert.equal(normalizeAStockCode('600280'), '600280.SH')
  assert.equal(normalizeAStockCode('002055'), '002055.SZ')
  assert.equal(normalizeAStockCode('920001'), '920001.BJ')
  assert.equal(normalizeAStockCode('SH601579'), '601579.SH')
  assert.equal(normalizeAStockCode('300686.sz'), '300686.SZ')
  assert.equal(normalizeAStockCode(''), null)
})

test('部分市场洞察数据也应视为可展示', () => {
  const insights = {
    dragonTiger: [{ code: '000001' }],
    fundFlow: [],
    popularityRank: [],
    industrySectors: [],
    limitPools: { limitUp: [], limitDown: [], strong: [], broken: [] },
  }

  assert.equal(hasMarketInsightsData(insights), true)
})

test('所有市场洞察区块为空时不可展示', () => {
  assert.equal(hasMarketInsightsData({ limitPools: {} }), false)
})

test('成交额只要存在有效历史点就应展示最新数据', () => {
  const turnover = { history: [{ date: '2026-08-28', amount: 123456789 }] }

  assert.deepEqual(getLatestTurnoverItem(turnover), turnover.history[0])
})

test('成交额接口的脚本响应包装层应被正确解包', () => {
  const turnover = { status: 'success', data: { history: [{ date: '2026-08-28', amount: 123456789 }] } }

  assert.deepEqual(unwrapMarketTurnover(turnover), turnover.data)
  assert.deepEqual(getLatestTurnoverItem(turnover), turnover.data.history[0])
})

test('最新成交额相同时也应用完整历史，补上中间缺失的交易日', () => {
  const friday = { date: '2026-08-28', amount: 100 }
  const monday = { date: '2026-08-31', amount: 150 }
  const tuesday = { date: '2026-09-01', amount: 200 }
  const current = { amount: 200, history: [friday, tuesday] }
  const refreshed = { amount: 200, history: [friday, monday, tuesday] }

  assert.equal(getUpdatedMarketTurnover(current, { data: refreshed }), refreshed)
  assert.equal(getUpdatedMarketTurnover(refreshed, { history: [friday, monday] }), refreshed)
})

test('成交额均线使用最近 60 个有效交易日计算', () => {
  const history: { amount: number | null }[] = Array.from({ length: 62 }, (_, index) => ({
    amount: (index + 1) * 100,
  }))
  history[61] = { amount: null }

  assert.equal(calculateMarketTurnoverAverage(history), 3200)
  assert.equal(MARKET_TURNOVER_THRESHOLD, 2_000_000_000_000)
})
