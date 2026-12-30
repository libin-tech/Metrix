import { test } from 'node:test'
import assert from 'node:assert/strict'
import { splitConclusion, stockCompletion, visibleSessions } from './chatReading.ts'

test('completion replaces only the current name or ticker at the caret', () => {
  assert.deepEqual(stockCompletion('分析贵州的估值', 4), { term: '贵州', start: 2, end: 4 })
  assert.deepEqual(stockCompletion('对比贵州茅台和宁德', 9), { term: '宁德', start: 7, end: 9 })
  assert.deepEqual(stockCompletion('查询@6005', 7), { term: '6005', start: 2, end: 7 })
  assert.equal(stockCompletion('股价？', 3), undefined)
})

test('the lead is separate from analysis while tables and fenced blocks stay together', () => {
  assert.deepEqual(splitConclusion('简短结论 [1]\n\n## 风险\n数据不足'), {
    lead: '简短结论 [1]',
    body: '## 风险\n数据不足',
  })
  const table = '|a|b|\n|---|---|\n|1|2|\n\n正文'
  assert.equal(splitConclusion(table).body, table)
  const code = '```ts\nconst a=1\n\nconst b=2\n```'
  assert.equal(splitConclusion(code).body, code)
  assert.deepEqual(visibleSessions([{ sessionName: 'PE 对比' }, { sessionName: '现金流' }], ' pe '), [
    { sessionName: 'PE 对比' },
  ])
})
