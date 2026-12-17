<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!result" @retry="reload">
    <div class="industry-meta">
      <div>
        <span>{{ label('industryClassification') }}</span>
        <strong>{{ result?.classification.join(' / ') }}</strong>
      </div>
      <div>
        <span>{{ label('industryFinancialPeriod') }}</span>
        <time :datetime="result?.reportPeriod ?? undefined">{{ result?.reportPeriod ?? '—' }}</time>
      </div>
      <div>
        <span>{{ label('industryMarketDate') }}</span>
        <time :datetime="result?.quoteDate ?? undefined">{{ result?.quoteDate ?? '—' }}</time>
      </div>
    </div>
    <p class="industry-note">{{ label('industryRankingBasis') }}</p>
    <div class="metric-grid" role="group" :aria-label="label('industryPosition')">
      <button v-for="card in cards" :key="card.metric" type="button"
        :aria-pressed="metric === card.metric" @click="metric = card.metric">
        <span>{{ metricName(card.metric) }}</span>
        <strong>{{ format(card.metric, card.current?.value) }}</strong>
        <small>{{ card.current ? rankText(card.current.rank, card.count) : label('industryUnranked') }}</small>
      </button>
    </div>
    <div v-if="ranked.length" class="comparison">
      <div class="comparison-heading">
        <h3>{{ label('industryChart', { metric: metricName(metric) }) }}</h3>
        <span>{{ label('industryPeerCount', { count: result?.peers.length ?? 0 }) }}</span>
      </div>
      <ResearchChart :options="options" :label="label('industryChart', { metric: metricName(metric) })" />
    </div>
    <ResearchFeedState v-else empty />
    <p class="industry-note">{{ label('eastmoney') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { industryMetrics, type IndustryMetric } from '../../shared/research'
import { calculationTooltipContent, hoveredChartPoint, type ResearchTooltipFormatter } from '../composables/researchCharts'
import { rankIndustryPeers } from '../composables/researchIndustry'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const useIndustry = researchSnapshot('industryPosition')
const metrics = {
  marketCap: 'marketCap', assets: 'industryAssets', revenue: 'revenue', netProfit: 'industryNetProfit',
  grossMargin: 'grossMargin', netMargin: 'industryNetMargin', roe: 'industryRoe',
}
const amounts = new Set<IndustryMetric>(['marketCap', 'assets', 'revenue', 'netProfit'])
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const label = (key: string, details: Record<string, string | number> = {}) => t('deepResearch.' + key, details)
const metricName = (metric: IndustryMetric) => label(metrics[metric])
const { result, checking, pending, failed, reload } = useIndustry(toRef(props, 'code'))
const metric = ref<IndustryMetric>('marketCap')
const byMetric = computed(() => new Map(industryMetrics.map((key) => [key, rankIndustryPeers(result.value?.peers ?? [], key)])))
const ranked = computed(() => byMetric.value.get(metric.value) ?? [])
const cards = computed(() => industryMetrics.map((key) => {
  const rows = byMetric.value.get(key) ?? []
  return { metric: key, count: rows.length, current: rows.find((row) => row.code === props.code) }
}))
const number = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2, minimumFractionDigits: 2 }))
const scaled = (key: IndustryMetric, value: number) => amounts.has(key) ? value / 1e8 : value
const unit = (key: IndustryMetric) => amounts.has(key) ? label('hundredMillion') : '%'
const format = (key: IndustryMetric, value: number | undefined) => value == null ? '—' : number.value.format(scaled(key, value)) + unit(key)
const rankText = (rank: number, count: number) => label('industryRank', { rank, count })
const tooltip: ResearchTooltipFormatter = (params) => {
  const row = hoveredChartPoint(ranked.value, params)
  if (!row) return ''
  const period = metric.value === 'marketCap' ? result.value?.quoteDate : result.value?.reportPeriod
  return calculationTooltipContent(row.name + ' · ' + row.code + (period ? ' · ' + period : ''), [
    [metricName(metric.value), format(metric.value, row.value)],
    [label('industryPosition'), rankText(row.rank, ranked.value.length)],
  ])
}
const options = computed(() => {
  const rows = ranked.value
  const zoom = rows.length > 12
  const selected = rows.findIndex((row) => row.code === props.code)
  const start = Math.max(0, Math.min(selected - 10, rows.length - 12))
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { left: 12, right: 16, top: 14, bottom: zoom ? 50 : 8, containLabel: true },
    tooltip: { trigger: 'item', renderMode: 'html', confine: true, className: 'industry-position-tooltip', formatter: tooltip },
    xAxis: { type: 'category', data: rows.map((row) => row.name), axisTick: { show: false }, axisLabel: { width: 76, overflow: 'truncate' } },
    yAxis: { type: 'value', axisLabel: { formatter: '{value}' + unit(metric.value) } },
    dataZoom: zoom ? [{ type: 'slider', startValue: start, endValue: start + 11, bottom: 5, height: 16, showDetail: false, zoomLock: true }] : [],
    series: [{
      type: 'bar', barMaxWidth: 34,
      data: rows.map((row) => ({
        value: scaled(metric.value, row.value),
        itemStyle: { color: row.code === props.code ? '#e26656' : '#5998ce' },
      })),
    }],
  }
})
</script>

<style scoped>
.industry-meta { display: flex; flex-wrap: wrap; gap: 8px 28px; margin-bottom: 8px; }
.industry-meta > div { display: grid; gap: 2px; }
.industry-meta span, .industry-note, .comparison-heading span { color: var(--workspace-muted); font-size: .84rem; }
.industry-meta time, .industry-meta strong { font-size: .92rem; font-weight: 650; }
.industry-note { margin: 8px 0; }
.metric-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(125px, 100%), 1fr)); gap: 8px; margin: 12px 0; }
.metric-grid button {
  text-align: left; display: grid; gap: 4px; padding: 9px 10px; min-width: 0; background: var(--workspace-raised);
  color: var(--workspace-ink); border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius);
  cursor: pointer; font: inherit; font-size: .85rem; font-variant-numeric: tabular-nums;
}
.metric-grid button:hover, .metric-grid button[aria-pressed='true'] { border-color: #5998ce; }
.metric-grid button[aria-pressed='true'] { box-shadow: inset 0 0 0 1px #5998ce; }
.metric-grid strong { font-size: 1.06rem; }
.metric-grid small { color: var(--workspace-muted); font-size: .78rem; }
.comparison { min-width: 0; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
.comparison-heading { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 5px 12px; padding: 10px 12px 0; }
.comparison-heading h3 { margin: 0; font-size: .93rem; }
.comparison :deep(.research-chart) { height: clamp(240px, 32vw, 365px); }
</style>
