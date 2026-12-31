import assert from 'node:assert/strict'
import { test } from 'node:test'
import { completeCalendar } from '../server/market/calendar.js'
import { selectedQuotes } from '../server/market/quotes.js'
import { intraday, valuation } from '../server/market/sources.js'

const clock = Date.parse('2025-08-01T10:30:00+08:00')
function quoteLine(code: string, price: number, time = '20250801103000') {
  const fields = Array<string>(38).fill('')
  Object.assign(fields, { 2: code.slice(2), 3: price, 4: 8, 5: 9, 30: time, 31: 2, 32: 25, 33: 11, 34: 7,
    35: '10/3/3000', 36: 3 })
  return 'v_' + code + '="' + fields.join('~') + '";'
}

test('quotes request only absent or incomplete symbols and keep primary prices and timestamps', async t => {
  t.mock.method(Date, 'now', () => clock)
  const fetch = t.mock.method(globalThis, 'fetch', async (url: string) => {
    assert.equal(url, 'https://qt.gtimg.cn/q=sh600002,sh600003,sh600004')
    return new Response([quoteLine('sh600002', 10), quoteLine('sh600003', 11), quoteLine('sh600004', 9, '20250730150000')].join('\n'))
  })
  const primary = () => Promise.resolve({ timestamp: clock, item: [
    { thscode: '600001.SH', last_price: 20, open_price: 18 },
    { thscode: '600002.SH', last_price: 19, open_price: null },
  ] })
  const quotes = await selectedQuotes(['600001.SH', '600002.SH', '600003.SH', '600004.SH'], primary, ['last_price', 'open_price'])
  assert.equal(quotes.get('600001.SH')?.source, '同花顺 Fuyao')
  assert.equal(quotes.get('600002.SH')?.row.last_price, 19)
  assert.equal(quotes.get('600002.SH')?.row.open_price, 9)
  assert.equal(quotes.get('600003.SH')?.row.volume, 300)
  assert.equal(quotes.get('600003.SH')?.row.turnover, 3000)
  assert.equal(quotes.get('600003.SH')?.timestamp, clock)
  assert(!quotes.has('600004.SH'))
  await selectedQuotes(['600001.SH'], primary, ['last_price'])
  assert.equal(fetch.mock.callCount(), 1)
})

test('quotes recover from a failed primary using the timestamp on the backup row', async t => {
  t.mock.method(Date, 'now', () => clock)
  t.mock.method(globalThis, 'fetch', async () => new Response(quoteLine('sh688981', 10, '20250801102958')))
  const quotes = await selectedQuotes(['688981.SH'], async () => { throw Error('timeout') }, ['last_price'])
  assert.equal(quotes.get('688981.SH')?.source, 'Tencent')
  assert.equal(quotes.get('688981.SH')?.row.volume, 3)
  assert.equal(quotes.get('688981.SH')?.timestamp, clock - 2000)
})

test('valuation fills the matching date and preserves negative PE and missing market cap', async () => {
  const day = '2025-07-31'
  const backup = async () => [{ TRADE_DATE: day, CLOSE_PRICE: 12, PE_TTM: 18, PB_MRQ: 1.2 }]
  const mixed = await valuation('600000.SH', async () => [{ TRADE_DATE: day, CLOSE_PRICE: 10, PE_TTM: -3 }], backup)
  assert.deepEqual([mixed.peTtm, mixed.pb, mixed.marketCap, mixed.source], [-3, 1.2, null, 'Eastmoney / BaoStock'])
  const solo = await valuation('600000.SH', async () => { throw Error('timeout') }, backup)
  assert.deepEqual([solo.date, solo.peTtm, solo.source], [day, 18, 'BaoStock'])
  const sparse = await valuation('600000.SH', async () => [{ TRADE_DATE: day, CLOSE_PRICE: 10, PB_MRQ: 2 }], async () => { throw Error('timeout') })
  assert.deepEqual([sparse.pb, sparse.peTtm, sparse.source], [2, null, 'Eastmoney'])
})

test('calendar fills missing dates by month, preserves confirmed closures and stops at unknown future dates', async () => {
  const primary = [['2025-07-31','0'], ['2025-08-02','0']]
  const month = async () => [['2025-08-01','1'], ['2025-08-02','1'], ['2025-08-04','1']]
  const result = await completeCalendar('2025-07-31','2025-08-01','2025-08-04',primary,month)
  assert.deepEqual(result, {day:'2025-08-01', trading:['2025-08-01'], futureTrading:[], through:'2025-08-02'})
  await assert.rejects(completeCalendar('2025-07-31','2025-08-03','2025-08-04',primary,month), /不完整/)
  assert.deepEqual((await completeCalendar('2025-08-01','2025-08-01','2025-08-02',[],month)).trading, ['2025-08-01'])
})

test('a partial Tencent minute series recovers the missing minute with correctly scaled Eastmoney volumes', async t => {
  t.mock.method(Date, 'now', () => clock)
  t.mock.method(globalThis, 'fetch', async (input: string) => {
    if (input.includes('gtimg.cn')) return Response.json({ data: { sh600000: { data: { date:'20250801', data:['0931 10 4 4000', '0933 12 9 10000'] } } } })
    assert(input.includes('trends2/get?'))
    return Response.json({ data: { code:'600000', preClose:9, trends:[
      '2025-07-31 15:00,10,10,10,10,1,1000,10',
      '2025-08-01 09:31,10,10,10,10,4,4000,10',
      '2025-08-01 09:32,11,11,11,11,2,2200,10.33',
      '2025-08-01 09:33,12,12,12,12,3,3600,10.89',
    ] } })
  })
  const result = await intraday('600000.SH')
  assert.equal(result.source, 'Eastmoney')
  assert.equal(result.previousClose, 9)
  assert.deepEqual(result.points.map(row => row.volume), [400, 200, 300])
})
