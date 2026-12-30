<template>
  <div class="dataset">
    <div v-if="prices" class="prices">
      <ResearchQuoteHeading v-for="item in charts" :key="item.code" :title="item.name"
        :as-of="item.code + ' · ' + item.asOf" :price="item.metrics.latest" :change="item.metrics.changePct" />
    </div>
    <div v-else class="identity">
      <span v-for="item in charts" :key="item.code">{{ item.name }} · {{ item.code }}</span>
      <small v-if="first.mode">{{ label(first.mode) }}</small>
    </div>
    <ResearchMetrics v-if="!multiple" class="indicators" :items="cards" />
    <div v-if="options.length" class="chart-controls">
      <span>{{ subtitle }}</span>
      <a-select v-if="options.length > 1" v-model:value="view" :aria-label="t('chat.chartMetric')"
        :options="options" size="small" :popup-match-select-width="false" />
      <strong v-else>{{ options[0].label }}</strong>
    </div>
    <ChatCandles v-if="candle" :chart="candle" />
    <div v-else-if="options.length" ref="plot" class="plot">
      <ResearchChart v-if="visible && points.dates.length" :options="config" :label="metricName(view)" />
      <p v-else-if="!points.dates.length">{{ t('chat.noCommonDate') }}</p>
    </div>
    <small v-if="view === 'priceReturn' && points.dates.length">{{ t('chat.normalized', { date: points.dates[0] }) }}</small>
    <details v-if="multiple" class="comparison" open>
      <summary>{{ t('chat.comparison') }}</summary>
      <p v-if="differentDates" class="warning">{{ t('chat.differentDates') }}</p>
      <ResearchComparisonTable :headers="[label('metric'), ...charts.map(item => item.name)]" :label="t('chat.comparison')">
        <tr>
          <th scope="row">{{ t('marketWorkbench.date') }}</th>
          <td v-for="item in charts" :key="item.code">{{ item.asOf.slice(0, 10) }}</td>
        </tr>
        <tr v-if="differentDates">
          <th scope="row">{{ t('marketWorkbench.range') }}</th>
          <td v-for="item in charts" :key="item.code">
            <template v-if="item.dates.length">{{ item.from ?? item.dates[0] }}<br />{{ item.dates.at(-1) }}</template>
            <template v-else>—</template>
          </td>
        </tr>
        <tr v-for="key in keys" :key="key" :class="{ active: view === key }">
          <th scope="row">
            <button v-if="trends.includes(key)" type="button" :aria-pressed="view === key" @click="view = key">
              {{ metricName(key) }} <LineChartOutlined aria-hidden="true" />
            </button>
            <template v-else>{{ metricName(key) }}</template>
          </th>
          <td v-for="item in charts" :key="item.code" :class="signed.has(key) && changeClass(item.metrics[key] ?? 0)">
            {{ valueOf(key, item.metrics[key]) }}
          </td>
        </tr>
      </ResearchComparisonTable>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, onBeforeUnmount, ref, watch } from 'vue'
import { LineChartOutlined } from '@ant-design/icons-vue'
import type { ChatDataset, ChatTool } from '../../shared/chat'
import { alignCharts, candleBars, chartKeys } from '../composables/chatCharts'
import { changeClass } from '../composables/dailyCandles'
import { useChatMetrics } from '../composables/useChatMetrics'
import ResearchQuoteHeading from './ResearchQuoteHeading.vue'
import ResearchComparisonTable from './ResearchComparisonTable.vue'
import ResearchMetrics from './ResearchMetrics.vue'
import ChatCandles from './ChatCandles.vue'

const ResearchChart = defineAsyncComponent(() => import('./ResearchChart.vue'))
const props = withDefaults(defineProps<{ charts: ChatDataset[]; tool: ChatTool }>(), {})
const { t, label, signed, metricName: nameOf, metricValue } = useChatMetrics()
const first = computed(() => props.charts[0])
const multiple = computed(() => props.charts.length > 1)
const prices = computed(() => props.tool === 'quote' || props.tool === 'market')
const metricName = (key: string) => key === 'latest' && props.tool === 'quote' && !first.value.series.open
  ? t('marketWorkbench.close') : nameOf(key)
const valueOf = (key: string, value?: number | null) => metricValue(props.tool, key, value)
const keys = computed(() => [...new Set(props.charts.flatMap(item => Object.keys(item.metrics)))]
  .filter(key => props.charts.some(item => item.metrics[key] != null)))
const cards = computed(() => keys.value.filter(key => !['latest', 'changePct'].includes(key))
  .toSorted((a,b) => Number(b === view.value) - Number(a === view.value)).slice(0, 3).map(key => ({
  label: metricName(key), value: valueOf(key, first.value.metrics[key]),
})))
const candles = computed(() => props.charts.filter(item => candleBars(item).length))
const trends = computed(() => {
  const fields = chartKeys(props.charts)
  return fields.includes('close') && props.charts.every(item => item.dates.length > 1)
    ? ['priceReturn', ...fields] : fields
})
const options = computed(() => {
  const plots = trends.value.map(value => ({ label: metricName(value), value }))
  const daily = candles.value.map(item => ({
    value: item.code, label: (multiple.value ? item.name + ' · ' : '') + t('marketWorkbench.priceTrend'),
  }))
  return multiple.value ? [...plots, ...daily] : [...daily, ...plots]
})
const view = ref(options.value.find(item => item.value === first.value.preferredMetric)?.value ?? options.value[0]?.value ?? '')
watch(multiple, (changed) => {
  if (changed && prices.value && view.value === first.value.code && trends.value.includes('priceReturn'))
    view.value = 'priceReturn'
})
const candle = computed(() => candles.value.find(item => item.code === view.value))
const subtitle = computed(() => {
  if (props.tool === 'quote' || props.tool === 'wyckoff' || props.tool === 'spread') return t('deepResearch.forwardAdjusted')
  if (!multiple.value) return [first.value.dates[0], first.value.dates.at(-1)].filter((day,i,list) => list.indexOf(day) === i).join(' – ')
  return t('chat.trend')
})
const differentDates = computed(() => new Set(props.charts.map(item => [
  item.asOf.slice(0,10), item.from ?? item.dates[0], item.dates.at(-1),
].join('/'))).size > 1)
const points = computed(() => alignCharts(props.charts, view.value))
const config = computed(() => {
  const { dates, series } = points.value
  const bars = props.tool === 'financial' || props.tool === 'capital' || dates.length === 1
  const zoom = dates.length > 10
  const key = view.value
  const display = (value: number) => valueOf(key, value)
  return {
    backgroundColor: 'transparent',
    color: ['#4285d5','#db8631','#32a185','#9b79d6','#d26487'],
    legend: { show: multiple.value, type: 'scroll', top: 0, left: 0, right: 0, icon: 'circle', itemWidth: 8, itemHeight: 8 },
    grid: { top: multiple.value ? 42 : 12, bottom: zoom ? 42 : 8, left: 4, right: 13, containLabel: true },
    tooltip: { trigger: 'axis', confine: true, valueFormatter: display },
    xAxis: { type: 'category', data: dates, boundaryGap: bars, axisLabel: { hideOverlap: true } },
    yAxis: { type: 'value', scale: !bars, splitNumber: 4, axisLabel: { formatter: display } },
    dataZoom: zoom ? [{ type: 'slider', height: 18, bottom: 4, filterMode: 'none' }] : [],
    series: series.map(row => ({ ...row, type: bars ? 'bar' : 'line', barMaxWidth: 36, showSymbol: dates.length <= 10, connectNulls: false })),
  }
})

const plot = ref<HTMLElement>()
const visible = ref(false)
let observer: IntersectionObserver | undefined
watch(plot, element => {
  observer?.disconnect()
  if (!element) return
  observer = new IntersectionObserver(([entry]) => { visible.value = entry.isIntersecting }, { rootMargin: '300px' })
  observer.observe(element)
}, { flush: 'post' })
onBeforeUnmount(() => observer?.disconnect())
</script>

<style scoped>
.dataset { min-width: 0; }
.prices { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 185px), 1fr)); gap: 8px; margin: 8px 0 12px; }
.prices > div { background: var(--workspace-raised); border-radius: var(--workspace-control-radius); padding: 10px 12px; }
.prices :deep(small) { font-size: .76rem; }
.prices :deep(.last-price strong) { font-size: 1.3rem; }
.indicators { margin-block: 8px 12px; }
.indicators :deep(dd) { font-size: 1rem; overflow-wrap: anywhere; }
.identity, .chart-controls { display: flex; flex-wrap: wrap; gap: 6px 12px; align-items: center; margin: 9px 0; }
.identity { font-weight: 600; }
.chart-controls { justify-content: space-between; }
.chart-controls :deep(.ant-select) { width: min(100%, 13rem); }
.chart-controls > span, small { font-size: .8rem; color: var(--workspace-muted); font-weight: 400; }
.plot, .plot :deep(.research-chart) { height: 240px; }
.comparison { margin-top: 10px; }
.comparison summary { cursor: pointer; font-weight: 600; padding: 6px 0; }
.comparison :deep(.scroll) { margin: 0; }
.comparison :deep(th:first-child) { position: sticky; left: 0; background: var(--workspace-surface); }
.comparison :deep(.active), .comparison :deep(.active th) { background: var(--workspace-soft-accent); }
.comparison :deep(th), .comparison :deep(td) { padding-inline: 9px; }
.comparison button { border: 0; color: var(--workspace-accent); background: transparent; cursor: pointer; padding: 0; font: inherit; text-align: start; }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }
.warning { font-size: .8rem; color: var(--theme-amber); margin: 2px 0 6px; }
@media (max-width: 44rem) {
  .indicators { grid-template-columns: repeat(auto-fit, minmax(min(29%, 92px), 1fr)); gap: 4px; }
  .indicators :deep(div) { padding: 7px 6px; }
  .indicators :deep(dt) { font-size: .74rem; overflow-wrap: anywhere; }
  .indicators :deep(dd) { font-size: .86rem; }
  .prices > div { padding: 7px 9px; gap: 3px; }
  .prices :deep(small) { font-size: .7rem; }
  .comparison :deep(th:first-child) { white-space: normal; min-width: 7rem; max-width: 8.5rem; overflow-wrap: anywhere; }
}
</style>
