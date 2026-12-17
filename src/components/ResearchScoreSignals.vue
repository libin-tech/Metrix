<template>
  <ResearchFeedState v-if="!snapshot.checking.value" :pending="snapshot.pending.value" :failed="snapshot.failed.value"
    :empty="!panels.some((panel) => panel.data.length)" @retry="snapshot.reload">
    <div class="signal-panels">
      <section v-for="panel in panels.filter((item) => item.data.length)" :key="panel.key">
        <h3>{{ label(panel.key) }} <small>{{ [panel.data.at(-1)?.caption, panel.data.at(-1)?.date].filter(Boolean).join(' · ') }}</small></h3>
        <ResearchMetrics :items="metrics(panel)" />
        <ResearchChart :options="chart(panel)" :label="label(panel.key)" />
      </section>
    </div>
    <p class="source">{{ label('commentSource') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ResearchSeriesPoint } from '../../shared/research'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchMetrics from './ResearchMetrics.vue'

const useControl = researchSnapshot('mainControl')
const useHeat = researchSnapshot('marketHeat')
const useCapital = researchSnapshot('capitalTrends')

interface SignalPanel {
  key: string
  data: ResearchSeriesPoint[]
  series: string[]
  metrics?: string[]
  unit?: 'money' | '%'
}
</script>

<script setup lang="ts">
const props = defineProps<{ code: string; type: 'mainControl' | 'marketHeat' | 'capitalTrends' }>()
const code = toRef(props, 'code')
const { t, locale } = useI18n()
const label = (key: string) => t('deepResearch.' + key)
const type = props.type
const control = type === 'mainControl' ? useControl(code) : undefined
const heat = type === 'marketHeat' ? useHeat(code) : undefined
const capital = type === 'capitalTrends' ? useCapital(code) : undefined
const snapshot = (control ?? heat ?? capital)!
const panels = computed<SignalPanel[]>(() => {
  if (control) return [
    { key: 'institutionParticipation', data: control.result.value ?? [], series: ['institutionParticipation'], unit: '%' },
    { key: 'mainCosts', data: control.result.value ?? [], series: ['mainCost', 'mainCost20', 'mainCost60'] },
  ]
  if (heat) return [
    { key: 'attention', data: heat.result.value?.attention ?? [], series: ['attention'], metrics: ['attentionRank'] },
    { key: 'participation', data: heat.result.value?.desire ?? [], series: ['participation', 'participation5'] },
  ]
  const data = capital?.result.value ?? []
  return [
    { key: 'stockCapital', data, series: ['mainCapital', 'mainCapital5'], metrics: ['mainCapitalRatio', 'mainCapitalRatio5'], unit: 'money' },
    { key: 'industryCapitalChart', data, series: ['industryCapital', 'industryCapital5'], unit: 'money' },
  ]
})
const amount = (value: number | null, money: boolean) => value == null ? null : Number((money ? value / 1e8 : value).toFixed(2))
function metrics(panel: SignalPanel) {
  const latest = panel.data.at(-1)?.values ?? {}
  return [...panel.series, ...(panel.metrics ?? [])].map((key) => {
    const value = latest[key] ?? null
    const isRatio = key.endsWith('Ratio') || key.endsWith('Ratio5') || panel.unit === '%'
    const isMoney = panel.unit === 'money' && !isRatio
    const formatted = value != null ? new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(amount(value, isMoney)!) : '—'
    const unit = isMoney ? ' ' + label('hundredMillion').trim() : isRatio ? '%' : ''
    return { label: label(key), value: formatted + (value != null ? unit : ''), note: key === 'attentionRank' && latest.attentionUniverse
      ? t('deepResearch.attentionRankScope', { count: latest.attentionUniverse }) : undefined,
    }
  })
}
function chart(panel: SignalPanel) {
  const cash = panel.unit === 'money'
  return {
    animation: false, backgroundColor: 'transparent',
    legend: { type: 'scroll', top: 0 },
    tooltip: { trigger: 'axis' },
    grid: { left: 10, right: 15, top: 46, bottom: 12, containLabel: true },
    xAxis: { type: 'category', data: panel.data.map(({ date }) => date) },
    yAxis: { type: 'value', name: cash ? label('hundredMillion').trim() : panel.unit, scale: !cash },
    color: ['#5595cc', '#db9456', '#62a37d'],
    series: panel.series.map((key, index) => ({
      type: cash && index === 0 ? 'bar' : 'line',
      name: label(key),
      barMaxWidth: 32,
      showSymbol: false,
      data: panel.data.map(({ values }) => {
        const value = amount(values[key] ?? null, cash)
        if (!cash || index !== 0 || value == null) return value
        return { value, itemStyle: { color: value >= 0 ? '#cd594d' : '#4a9c76' } }
      }),
    })),
  }
}
</script>

<style scoped>
.signal-panels { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(24rem, 100%), 1fr)); gap: 10px; }
.signal-panels section { min-width: 0; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); padding: 10px; }
.signal-panels h3 { font-size: .92rem; margin: 0; }
.signal-panels small, .source { color: var(--workspace-muted); font-size: .83rem; }
.signal-panels small { margin-inline-start: 8px; }
.signal-panels :deep(.research-chart) { height: 245px; }
.source { margin: 10px 0 0; }
</style>
