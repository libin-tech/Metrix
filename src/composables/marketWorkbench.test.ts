import { priceTier } from '../../shared/watchlist.ts'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

const viewPath = new URL('../views/MarketWorkbench.vue', import.meta.url)

test('行情工作台会请求并逐条展示当日异动', async () => {
  const view = await readFile(viewPath, 'utf8')

  assert.match(view, /getMarketWorkbenchAnomalies/)
  assert.match(view, /v-for="anomaly in anomalies"/)
  assert.match(view, /class="workbench-layout"/)
  assert.match(view, /class="workbench-primary"/)
  assert.match(view, /class="anomaly-column"/)
  assert.match(
    view,
    /\.workbench-layout \{ display: grid; grid-template-columns: minmax\(0, 2fr\) minmax\(300px, \.8fr\);/,
  )
  assert.match(view, /\.anomaly-list \{ max-height: none; overflow-y: visible; \}/)
  assert.match(view, /\.anomaly-item p \{ overflow: visible; text-overflow: clip; white-space: normal; \}/)
})

test('price valuation uses inclusive lower bounds and requires distinct usable cutoffs', () => {
  assert.deepEqual([9, 10, 20, 30].map(price => priceTier(price, [10, 20, 30])),
    ['undervalued', 'fair', 'optimistic', 'overvalued'])
  for (const invalid of [[], [10, null, 30], [10, 10, 20], [10, 30, 20]])
    assert.equal(priceTier(12, invalid), null)
  assert.equal(priceTier(undefined, [10, 20, 30]), null)
})
