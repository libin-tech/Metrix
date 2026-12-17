<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!financials.length" @retry="reload">
    <div class="growth-controls">
      <div class="growth-metrics" role="group" :aria-label="t('deepResearch.growth')">
        <a-button v-for="item in trendMetrics" :key="item" :type="trendMetric === item ? 'primary' : 'default'"
          :aria-pressed="trendMetric === item" @click="trendMetric = item">
          {{ t('deepResearch.' + item) }}
        </a-button>
      </div>
      <a-select v-model:value="trendPeriod" :options="periodTypes" :aria-label="t('deepResearch.trendPeriod')" />
    </div>
    <ResearchFeedState :empty="!trend.some((point) => point.amount != null)">
      <ResearchChart :options="trendOptions" :label="t('deepResearch.growth')" />
    </ResearchFeedState>
    <p class="source">{{ t('deepResearch.financialSource') }}</p>
  </ResearchFeedState>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useResearchFinancials } from '../composables/useResearchSnapshot'
import { financialValue, financialPeriodNames, growth, type FinancialField } from '../composables/researchCharts'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t } = useI18n()
const { result, checking, pending, failed, reload } = useResearchFinancials(toRef(props, 'code'))
const trendPeriod = ref('12-31')
const trendMetric = ref<FinancialField>('revenue')
const trendMetrics = ['revenue', 'profit', 'operatingProfit', 'netProfit', 'cashFlow'] as const
const financials = computed(() => (result.value ?? []).toSorted((a, b) => a.periodEnd.localeCompare(b.periodEnd)))
const periodTypes = computed(() => {
  const available = new Set(financials.value.map((item) => item.periodEnd.slice(5)))
  return Object.entries(financialPeriodNames).filter(([value]) => available.has(value))
    .map(([value, key]) => ({ value, label: t('deepResearch.' + key) }))
})
watch(periodTypes, (items) => {
  if (!items.some((item) => item.value === trendPeriod.value)) trendPeriod.value = financials.value.at(-1)?.periodEnd.slice(5) ?? '12-31'
})
const trend = computed(() => {
  const history = financials.value.filter((item) => item.periodEnd.slice(5) === trendPeriod.value)
  const byDate = new Map(history.map((item) => [item.periodEnd, item]))
  return history.map((item) => {
    const year = Number(item.periodEnd.slice(0, 4))
    const previous = byDate.get((year - 1) + item.periodEnd.slice(4))
    const amount = financialValue(item, trendMetric.value)
    return { year, amount: amount == null ? null : amount / 1e8, yoy: growth(amount, financialValue(previous, trendMetric.value)) }
  })
})
const trendOptions = computed(() => ({
  color: ['#629ce1', '#d49a44'],
  animation: false,
  backgroundColor: 'transparent',
  legend: { top: 0 },
  grid: { left: 10, right: 10, top: 44, bottom: 16, containLabel: true },
  xAxis: { type: 'category', data: trend.value.map((point) => point.year) },
  yAxis: [
    { type: 'value', name: t('deepResearch.hundredMillion').trim() },
    { type: 'value', name: '%', splitLine: { show: false } },
  ],
  tooltip: { trigger: 'axis' },
  series: [
    { type: 'bar', name: t('deepResearch.' + trendMetric.value), data: trend.value.map(({ amount }) => amount == null ? null : Number(amount.toFixed(2))), barMaxWidth: 50 },
    { type: 'line', name: t('deepResearch.yearOnYear'), yAxisIndex: 1, data: trend.value.map(({ yoy }) => yoy == null ? null : Number(yoy.toFixed(2))) },
  ],
}))
</script>

<style scoped>
.growth-controls, .growth-metrics { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.growth-controls { justify-content: space-between; margin-bottom: 12px; }
.source { color: var(--workspace-muted); font-size: .85rem; margin: 8px 0 0; }
</style>
