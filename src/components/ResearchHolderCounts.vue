<template>
  <section>
    <h3 v-if="!expandHistory">{{ t('deepResearch.holderCount') }}</h3>
    <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed"
      :empty="!latest" @retry="reload">
      <ResearchMetrics :items="summary" />
      <figure v-if="expandHistory && trend.length" class="holder-trend">
        <figcaption>{{ t('deepResearch.holderCountTrend') }}</figcaption>
        <ResearchChart :options="trendOptions" :label="t('deepResearch.holderCountTrend')" />
        <p class="trend-note">{{ t('deepResearch.holderPriceMethod') }}</p>
      </figure>
      <p v-if="prices.pending.value" class="trend-note" role="status">{{ t('deepResearch.holderPricesLoading') }}</p>
      <div v-if="prices.failed.value" class="trend-note trend-retry" role="status">
        <span>{{ t('deepResearch.holderPricesUnavailable') }}</span>
        <a-button size="small" @click="prices.reload">{{ t('deepResearch.retry') }}</a-button>
      </div>
      <component :is="expandHistory ? 'div' : 'details'" v-if="result?.length" @toggle="toggleHistory">
        <summary v-if="!expandHistory">{{ t('deepResearch.countHistory') }}</summary>
        <a-table :data-source="countHistory" :columns="countColumns" row-key="date"
          size="small" :pagination="{ pageSize: 6, showSizeChanger: false }" :scroll="{ x: 980 }">
          <template #bodyCell="{ column, record, text }">
            <span v-if="column.key === 'changePct'" class="change-direction" :class="record.kind">
              <component v-if="record.kind" :is="directionIcons[record.kind]" aria-hidden="true" />
              {{ formatChange(record.changePct) }}
            </span>
            <span v-else-if="column.key === 'countDifference'" class="change-direction" :class="record.differenceKind">
              <component v-if="record.differenceKind" :is="directionIcons[record.differenceKind]" aria-hidden="true" />
              {{ formatCountDifference(record.countDifference) }}
            </span>
            <template v-else-if="column.key === 'price'">
              <span class="price-value">{{ formatClose(record.price) }}</span>
              <small v-if="record.price && record.price.tradingDate !== record.date" class="price-date">
                {{ t('deepResearch.holderCloseDate') }} {{ record.price.tradingDate }}
              </small>
            </template>
            <span v-else-if="column.key === 'priceChange'" class="price-change" :class="record.priceChangeKind">
              {{ formatChange(record.priceChange) }}
            </span>
            <template v-else-if="column.key === 'count' || column.key === 'previousCount'">{{ integer(text) }}</template>
            <template v-else>{{ text || '—' }}</template>
          </template>
        </a-table>
      </component>
    </ResearchFeedState>
  </section>
</template>

<script lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons-vue'
import type { HolderCountClose } from '../../shared/research'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import { signedPercent, formatPercent } from '../composables/dailyCandles'
import { calculationTooltipContent, difference, growth, hoveredChartPoint, type ResearchTooltipFormatter } from '../composables/researchCharts'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchMetrics from './ResearchMetrics.vue'

const useHolderCounts = researchSnapshot('holderCounts')
const useHolderPrices = researchSnapshot('holderCountPrices')
const trendColors = { count: '#408ab8', close: '#bc7a36' }
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string; expandHistory?: boolean }>(), { code: '', expandHistory: false })
const { t, locale } = useI18n()
const { result, checking, pending, failed, reload } = useHolderCounts(toRef(props, 'code'))
const historyOpen = ref(false)
function toggleHistory(event: Event) {
  if (event.target instanceof HTMLDetailsElement) historyOpen.value = event.target.open
}
const prices = useHolderPrices(computed(() => (props.expandHistory || historyOpen.value) && result.value?.length ? props.code : ''))
const latest = computed(() => result.value?.[0])
const number = computed(() => new Intl.NumberFormat(locale.value))
const integer = (value: number | null) => value == null ? '—' : number.value.format(value)
const signedNumber = computed(() => new Intl.NumberFormat(locale.value, { signDisplay: 'exceptZero' }))
const directionIcons = { increase: ArrowUpOutlined, decrease: ArrowDownOutlined }
function countChangeKind(value: number | null) {
  if (value == null || value === 0) return undefined
  return value > 0 ? 'increase' : 'decrease'
}
const formatChange = (value: number | null) => value === 0 ? formatPercent(value) : signedPercent(value)
const formatCountDifference = (value: number | null) => value == null ? '—' : signedNumber.value.format(value)
const pricesByDate = computed(() => new Map(prices.result.value?.map((row) => [row.date, row])))
const countsByDate = computed(() => new Map(result.value?.map((row) => [row.date, row.count])))
const countHistory = computed(() => (result.value ?? []).map((row) => {
  const previousCount = row.previousCount ?? countsByDate.value.get(row.previousDate) ?? null
  const countDifference = difference(row.count, previousCount)
  const price = pricesByDate.value.get(row.date)
  const previousPrice = pricesByDate.value.get(row.previousDate)
  const priceChange = growth(price?.close ?? null, previousPrice?.close ?? null)
  return {
    ...row, previousCount, countDifference, price, previousPrice, priceChange,
    kind: countChangeKind(row.changePct),
    differenceKind: countChangeKind(countDifference),
    priceChangeKind: countChangeKind(priceChange),
  }
}))
const trend = computed(() => props.expandHistory ? countHistory.value
  .map((row) => ({ ...row, time: Date.parse(row.date) }))
  .filter((row) => Number.isFinite(row.time))
  .sort((a, b) => a.time - b.time) : [])
const shortCount = computed(() => new Intl.NumberFormat(locale.value, { notation: 'compact', maximumFractionDigits: 1 }))
const closePrice = computed(() => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 4 }))
const formatClose = (price: HolderCountClose | undefined) =>
  price ? closePrice.value.format(price.close) + ' ' + t('deepResearch.holderPriceUnit') : '—'
const countLabel = computed(() => t('deepResearch.holderCount'))
const priceLabel = computed(() => t('deepResearch.holderClosePrice'))
const tooltip: ResearchTooltipFormatter = (params) => {
  const row = hoveredChartPoint(trend.value, params)
  if (!row) return ''
  return calculationTooltipContent(t('deepResearch.holderStatisticsDate') + ' · ' + row.date, [
    [countLabel.value, integer(row.count)],
    [t('deepResearch.holderPreviousStatisticsDate'), row.previousDate || '—'],
    [t('deepResearch.holderPreviousCount'), integer(row.previousCount)],
    [t('deepResearch.holderCountDifference'), formatCountDifference(row.countDifference)],
    [t('deepResearch.holderCountPreviousChange'), formatChange(row.changePct)],
    [priceLabel.value, formatClose(row.price)],
    [t('deepResearch.holderCloseDate'), row.price?.tradingDate ?? '—'],
    [t('deepResearch.holderPreviousClosePrice'), formatClose(row.previousPrice)],
    [t('deepResearch.holderPriceChange'), formatChange(row.priceChange), row.priceChangeKind && 'price-change ' + row.priceChangeKind],
  ])
}
const trendOptions = computed(() => ({
  animation: false,
  useUTC: true,
  backgroundColor: 'transparent',
  legend: { type: 'scroll', top: 0 },
  grid: { left: 10, right: 10, top: 50, bottom: 12, containLabel: true },
  tooltip: { trigger: 'axis', renderMode: 'html', confine: true, className: 'holder-trend-tooltip', formatter: tooltip },
  xAxis: { type: 'time', axisLabel: { formatter: '{yyyy}-{MM}-{dd}', hideOverlap: true } },
  yAxis: [
    { type: 'value', scale: true, minInterval: 1, axisLabel: { formatter: (value: number) => shortCount.value.format(value) } },
    { type: 'value', scale: true, splitLine: { show: false } },
  ],
  series: [
    { type: 'line', name: countLabel.value, data: trend.value.map((row) => [row.time, row.count]),
      symbol: 'circle', symbolSize: 5, itemStyle: { color: trendColors.count } },
    { type: 'line', name: priceLabel.value, yAxisIndex: 1, data: trend.value.map((row) => [row.time, row.price?.close ?? null]),
      symbol: 'circle', symbolSize: 5, itemStyle: { color: trendColors.close } },
  ],
}))
const countChangeNotes = { increase: 'holderCountIncreased', decrease: 'holderCountDecreased' }
const countChange = computed(() => {
  const value = latest.value?.changePct ?? null
  const kind = countChangeKind(value)
  const previous = latest.value?.previousDate
  const notes = [
    kind && t('deepResearch.' + countChangeNotes[kind]),
    previous && t('deepResearch.holderCountComparedTo', { date: previous }),
  ]
  return {
    label: t('deepResearch.changePct'),
    value: formatChange(value),
    valueColor: kind === 'increase' ? 'green' as const : undefined,
    note: notes.filter(Boolean).join(' · '),
  }
})
const summary = computed(() => [
  { label: t('deepResearch.holderCount'), value: integer(latest.value?.count ?? null) },
  { label: t('deepResearch.asOf'), value: latest.value?.date || '—' },
  countChange.value,
])
const countColumns = computed(() => ([
  { key: 'date', label: 'date', align: 'left' },
  { key: 'count', label: 'count', align: 'right' },
  { key: 'previousDate', label: 'previousDate', align: 'left' },
  { key: 'previousCount', label: 'holderPreviousCount', align: 'right' },
  { key: 'countDifference', label: 'holderCountDifference', align: 'right' },
  { key: 'changePct', label: 'changePct', align: 'right' },
  { key: 'price', label: 'holderClosePrice', align: 'right' },
  { key: 'priceChange', label: 'holderPriceChange', align: 'right' },
] as const).map(({ key, label, align }) => ({ key, dataIndex: key, title: t('deepResearch.' + label), align })))
</script>

<style scoped>
h3 { margin: 0 0 10px; font-size: 1rem; }
summary { cursor: pointer; padding-bottom: 8px; }
.holder-trend { margin: 12px 0; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); padding: 10px; }
.holder-trend figcaption { font-size: .93rem; font-weight: 650; margin-bottom: 6px; }
.holder-trend :deep(.research-chart) { height: clamp(235px, 28vw, 330px); }
.trend-note { margin: 6px 0 0; color: var(--workspace-muted); font-size: .84rem; }
.trend-retry { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.price-value { white-space: nowrap; }
.price-date { display: block; color: var(--workspace-muted); white-space: nowrap; }
.change-direction { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.change-direction.increase { color: var(--theme-red); }
.change-direction.decrease { color: var(--theme-green); }
.price-change { white-space: nowrap; }
.price-change.increase, :global(.holder-trend-tooltip .price-change.increase) { color: var(--theme-red); }
.price-change.decrease, :global(.holder-trend-tooltip .price-change.decrease) { color: var(--theme-green); }
</style>
