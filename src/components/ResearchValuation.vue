<template>
  <div>
    <div class="controls">
      <div class="metrics-tabs" role="group" :aria-label="t('deepResearch.valuation')">
        <a-button v-for="item in valuationMetrics" :key="item" :type="metric === item ? 'primary' : 'default'"
          :aria-pressed="metric === item" @click="metric = item">{{ t('deepResearch.' + item) }}</a-button>
      </div>
      <a-select v-model:value="years" :options="windows" :aria-label="t('marketWorkbench.range')" />
    </div>
    <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!values.length" @retry="reload">
      <ResearchMetrics :items="displayMetrics" />
      <ResearchChart :options="options" :label="t('deepResearch.' + metric)" />
      <p class="notes">{{ t('deepResearch.valuationMethod') }} · {{ t('deepResearch.eastmoney') }}</p>
    </ResearchFeedState>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { valuationMetrics, type ValuationMetric } from '../../shared/research'
import { useResearchValuation } from '../composables/useResearchSnapshot'
import { percentiles } from '../composables/researchCharts'
import ResearchMetrics from './ResearchMetrics.vue'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const { result, checking, pending, failed, reload } = useResearchValuation(toRef(props, 'code'))
const metric = ref<ValuationMetric>('peTtm')
const years = ref(3)
const windows = computed(() => [1, 2, 3].map((value) => ({ value, label: t('deepResearch.years' + value) })))
const points = computed(() => {
  const rows = result.value ?? []
  const cutoff = new Date(rows.at(-1)?.date ?? Date.now())
  cutoff.setUTCFullYear(cutoff.getUTCFullYear() - years.value)
  const firstDay = cutoff.toISOString().slice(0, 10)
  return rows.filter((row) => row.date >= firstDay).map((row) => ({
    date: row.date,
    value: metric.value === 'marketCap' && row.marketCap != null ? row.marketCap / 1e8 : row[metric.value],
  }))
})
const values = computed(() => points.value.flatMap(({ value }) => value == null ? [] : [value]))
const levels = computed(() => percentiles(values.value))
const format = (value: number | null) => value == null ? '—' : new Intl.NumberFormat(locale.value, {
  maximumFractionDigits: 2, minimumFractionDigits: 2,
}).format(value) + (metric.value === 'marketCap' ? t('deepResearch.hundredMillion') : '')
const displayMetrics = computed(() => [
  { label: t('deepResearch.latest'), value: format(points.value.at(-1)?.value ?? null), note: points.value.at(-1)?.date },
  ...levels.value.toReversed().map((level) => ({ label: t('deepResearch.' + level.name), value: format(level.value), color: level.color })),
])
const options = computed(() => ({
  color: ['#4f91e1'],
  backgroundColor: 'transparent',
  grid: { top: 12, bottom: 48, left: 12, right: 22, containLabel: true },
  xAxis: { type: 'category', data: points.value.map((point) => point.date), boundaryGap: false },
  yAxis: { type: 'value', scale: true, axisLabel: { formatter: format } },
  tooltip: { trigger: 'axis', valueFormatter: format },
  dataZoom: [{ type: 'inside', filterMode: 'none' }, { type: 'slider', bottom: 5, height: 23, filterMode: 'none' }],
  series: [{
    name: t('deepResearch.' + metric.value), type: 'line', showSymbol: values.value.length < 2,
    data: points.value.map((point) => point.value),
    markLine: {
      silent: true, symbol: 'none', label: { show: false },
      data: levels.value.map((level) => ({
        name: t('deepResearch.' + level.name), yAxis: level.value, lineStyle: { color: level.color },
      })),
    },
  }],
}))
</script>

<style scoped>
.controls, .metrics-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.controls { justify-content: space-between; margin-bottom: 12px; }
.notes { color: var(--workspace-muted); font-size: .85rem; margin: 8px 0 0; }
</style>
