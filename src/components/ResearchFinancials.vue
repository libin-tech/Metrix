<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!periods.length" @retry="reload">
    <div class="dashboard-heading">
      <div class="dashboard-tabs" role="group" :aria-label="t('deepResearch.dashboard')">
        <a-button :type="balance ? 'default' : 'primary'" :aria-pressed="!balance" @click="balance = false">
          {{ t('deepResearch.incomeBoard') }}
        </a-button>
        <a-button :type="balance ? 'primary' : 'default'" :aria-pressed="balance" @click="balance = true">
          {{ t('deepResearch.balanceBoard') }}
        </a-button>
      </div>
      <a-select v-model:value="period" :options="periods" :aria-label="t('deepResearch.period')" />
    </div>
    <p class="date">{{ t('deepResearch.disclosedOn', { date: current?.disclosed || '—' }) }}</p>
    <div v-if="diagram.length" class="flow-scroll" tabindex="0" role="region"
      :aria-label="t(balance ? 'deepResearch.balanceBoard' : 'deepResearch.incomeBoard')">
      <ResearchChart class="flow-chart" :options="flowOptions" :label="t(balance ? 'deepResearch.balanceBoard' : 'deepResearch.incomeBoard')" />
    </div>
    <p v-else class="date">{{ t('deepResearch.flowUnavailable') }}</p>
    <ResearchMetrics :items="highlights" />
    <ResearchMetrics :items="ratios" />

    <p class="date">{{ t('deepResearch.financialSource') }}</p>
  </ResearchFeedState>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { formatPercent, formatQuoteAmount } from '../composables/dailyCandles'
import { useResearchFinancials } from '../composables/useResearchSnapshot'
import { difference, financialFlow, financialValue, operatingFees, ratio, financialPeriodNames, type FinancialField } from '../composables/researchCharts'
import ResearchChart from './ResearchChart.vue'
import ResearchMetrics from './ResearchMetrics.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t } = useI18n()
const { result, checking, pending, failed, reload } = useResearchFinancials(toRef(props, 'code'))
const balance = ref(false)
const period = ref('')
const financials = computed(() => (result.value ?? []).toSorted((a, b) => b.periodEnd.localeCompare(a.periodEnd)))
const periods = computed(() => financials.value.map((item) => ({
  value: item.periodEnd,
  label: `${item.periodEnd.slice(0, 4)} · ${t('deepResearch.' + financialPeriodNames[item.periodEnd.slice(5)])}`,
})))
watch(periods, (items) => {
  if (!items.some((item) => item.value === period.value)) period.value = items[0]?.value ?? ''
}, { immediate: true })
const current = computed(() => financials.value.find((item) => item.periodEnd === period.value))
const diagram = computed(() => financialFlow(current.value, balance.value))
const flowOptions = computed(() => {
  const names = new Set(diagram.value.flatMap((link) => [link.source, link.target]))
  const costs = new Set<string>(['debt', 'operatingCost', ...operatingFees])
  const color = (name: string) => name.endsWith('In') || name === 'revenue' || name === 'assets' ? '#d49a44'
    : name.endsWith('Out') || costs.has(name) ? '#6b9ae0' : '#47a98e'
  return {
    animation: false,
  backgroundColor: 'transparent',
    tooltip: { trigger: 'item', valueFormatter: (value: number) => Number(value).toFixed(2) + t('deepResearch.hundredMillion') },
    series: [{
      type: 'sankey', nodeWidth: 13, nodeGap: 15, left: 10, right: 105, top: 15, bottom: 18, draggable: false,
      data: [...names].map((label) => ({ name: t('deepResearch.' + label), itemStyle: { color: color(label) } })),
      links: diagram.value.map((item) => ({ ...item, source: t('deepResearch.' + item.source), target: t('deepResearch.' + item.target) })),
      lineStyle: { color: 'target', opacity: .28 }, emphasis: { focus: 'adjacency' },
    }],
  }
})
const value = (field: FinancialField) => financialValue(current.value, field)
const highlights = computed(() => {
  const fields: FinancialField[] = balance.value
    ? ['assets', 'currentAssets', 'nonCurrentAssets', 'debt', 'equity']
    : ['revenue', 'operatingCost', 'operatingProfit', 'netProfit', 'profit']
  return fields.map((field) => ({
    label: t('deepResearch.' + field), value: formatQuoteAmount(value(field), t('deepResearch.hundredMillion')),
  }))
})
const ratios = computed(() => {
  const revenue = value('revenue')
  const metrics: Record<string, number | null> = balance.value
    ? { debtRatio: ratio(value('debt'), value('assets')) }
    : {
        grossMargin: ratio(difference(revenue, value('operatingCost')), revenue),
        netMargin: ratio(value('netProfit'), revenue),
        parentMargin: ratio(value('profit'), revenue),
        salesRate: ratio(value('salesFee'), revenue),
        manageRate: ratio(value('managementFee'), revenue),
        rdRate: ratio(value('researchFee'), revenue),
        interestRate: ratio(value('interest'), revenue),
      }
  return Object.entries(metrics).map(([key, number]) => ({ label: t('deepResearch.' + key), value: formatPercent(number) }))
})
</script>

<style scoped>
.flow-scroll { overflow-x: auto; }
.flow-chart { min-width: 650px; }
.dashboard-heading, .dashboard-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.dashboard-heading { justify-content: space-between; }
.date { color: var(--workspace-muted); font-size: .85rem; margin: 8px 0 0; }
</style>
