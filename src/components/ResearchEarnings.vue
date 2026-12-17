<template>
  <div class="earnings-scroll" role="region" tabindex="0" :aria-label="t('deepResearch.earnings')">
    <table>
      <thead>
        <tr>
          <th scope="col">{{ t('deepResearch.earningsBasis') }}</th>
          <th v-for="metric in metrics" :key="metric.label" scope="col">{{ t('deepResearch.' + metric.label) }}</th>
          <th scope="col">{{ t('deepResearch.grossMargin') }}</th>
          <th scope="col">{{ t('deepResearch.netMargin') }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.basis">
          <th scope="row">{{ t('deepResearch.' + row.basis) }}</th>
          <td v-for="metric in metrics" :key="metric.label">
            <strong>{{ formatQuoteAmount(row.results?.[metric.amount], t('deepResearch.hundredMillion')) }}</strong>
            <div class="changes">
              <span v-for="change in changes(row, metric)" :key="change.label" :class="changeClass(change.value ?? 0)">
                {{ t('deepResearch.' + change.label) }} {{ change.value === 0 ? formatPercent(0) : signedPercent(change.value) }}
              </span>
            </div>
          </td>
          <td>{{ formatPercent(row.results?.grossMargin) }}</td>
          <td>{{ formatPercent(row.results?.netMargin) }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EarningsResults, QuarterlyEarnings } from '../../shared/research'
import { changeClass, formatPercent, formatQuoteAmount, signedPercent } from '../composables/dailyCandles'

const props = withDefaults(defineProps<{ cumulative: EarningsResults; quarter?: QuarterlyEarnings }>(), { quarter: undefined })
const { t } = useI18n()
const metrics = [
  { label: 'revenue', amount: 'revenue', yoy: 'revenueGrowth', qoq: 'revenueQuarterGrowth' },
  { label: 'profit', amount: 'parentProfit', yoy: 'profitGrowth', qoq: 'profitQuarterGrowth' },
  { label: 'adjustedProfit', amount: 'adjustedProfit', yoy: 'adjustedProfitGrowth', qoq: 'adjustedProfitQuarterGrowth' },
] as const
type Row = { basis: 'cumulativeEarnings'; results?: EarningsResults } | { basis: 'singleQuarterEarnings'; results?: QuarterlyEarnings }
const rows = computed<Row[]>(() => [
  { basis: 'cumulativeEarnings', results: props.cumulative },
  { basis: 'singleQuarterEarnings', results: props.quarter },
])
function changes(row: Row, metric: (typeof metrics)[number]) {
  const values = [{ label: 'yearOnYear', value: row.results?.[metric.yoy] }]
  if (row.basis === 'singleQuarterEarnings') values.push({ label: 'quarterOnQuarter', value: row.results?.[metric.qoq] })
  return values
}
</script>

<style scoped>
.earnings-scroll { overflow-x: auto; margin-top: 10px; scrollbar-width: thin; }
.earnings-scroll:focus-visible { outline-offset: -2px; }
table { width: 100%; min-width: 680px; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 8px 10px; border: 1px solid var(--workspace-line); text-align: end; vertical-align: top; }
thead th, th[scope='row'] { background: var(--workspace-raised); }
th:first-child { text-align: start; }
.changes { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 3px 10px; margin-top: 3px; color: var(--workspace-muted); font-size: .85em; }
.changes span { white-space: nowrap; }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }
</style>
