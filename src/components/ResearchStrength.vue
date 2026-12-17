<template>
  <ResearchFeedState v-if="!checking || bars.length" :pending="pending && !bars.length" :failed="failed && !bars.length" :empty="!bars.length" @retry="reload">
    <div class="strength-charts">
      <section v-if="strength.total != null" class="strength-gauge">
        <ResearchChart :options="gauge" :label="label('strengthTotal') + ' ' + strength.total" />
        <strong>{{ label('strengthTotal') }} {{ strength.total }}</strong>
        <span>{{ strengthLabel }} · {{ scoringTime }}</span>
      </section>
      <p v-else class="source strength-gauge">{{ label('strengthIncomplete') }}</p>
      <section class="strength-radar">
        <ResearchChart v-if="strength.total != null" :options="radar" :label="label('priceStrength')" />
        <dl>
          <div v-for="part in parts" :key="part.key">
            <dt>{{ label(part.key + 'Score') }} <small>{{ part.weight * 100 }}%</small></dt>
            <dd>{{ part.value == null ? '—' : part.value + ' / 100' }}</dd>
          </div>
        </dl>
      </section>
    </div>
    <p class="source">{{ label('strengthMethod') }} <template v-if="strength.rsi != null">{{ t('deepResearch.rsiNow', { value: strength.rsi.toFixed(2), zone: label(rsiZone) }) }}</template></p>
  </ResearchFeedState>
  <div class="strength-table" role="region" :aria-label="label('pricePerformance')" tabindex="0">
    <table>
      <thead><tr><th scope="col">{{ label('pricePerformance') }}</th>
        <th v-for="item in performance" :key="item.label" scope="col" :title="item.hints.change">{{ item.label }}</th>
      </tr></thead>
      <tbody>
        <tr v-for="row in performanceRows" :key="row.key">
          <th scope="row">{{ label(row.label) }}</th>
          <td v-for="item in performance" :key="item.label" :class="row.key === 'change' && changeClass(item.stats?.change)">
            <a-tooltip v-if="item.hints[row.key]" :title="item.hints[row.key]" :overlay-inner-style="{ whiteSpace: 'pre-line' }" :trigger="['hover', 'focus']">
              <span class="performance-value" tabindex="0">{{ percent(item.stats?.[row.key]) }}</span>
            </a-tooltip>
            <template v-else>—</template>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <p class="source">{{ label('longHistoryMethod') }} <template v-if="historyDate">{{ t('deepResearch.longHistoryAsOf', { date: historyDate }) }}</template></p>
  <p v-if="history.pending.value" class="source" role="status">{{ label('loadingLongHistory') }}</p>
  <div v-if="history.failed.value" class="history-retry" role="status">
    <span>{{ label('longHistoryFailed') }}</span>
    <a-button size="small" @click="history.reload">{{ label('retry') }}</a-button>
  </div>
</template>

<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { annualPricePerformance, performanceYears, pricePerformance, strengthWeights, technicalStrength } from '../../shared/technical'
import { useResearchQuote, useResearchStrengthHistory } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const props = defineProps<{ code: string }>()
const { t, locale } = useI18n()
const label = (key: string) => t('deepResearch.' + key)
const code = toRef(props, 'code')
const { result, checking, pending, failed, reload } = useResearchQuote(code)
const history = useResearchStrengthHistory(code)
const historicalBars = computed(() => history.result.value?.bars ?? [])
const historyDate = computed(() => historicalBars.value.at(-1)?.date)
const bars = computed(() => result.value?.bars.length
  ? result.value.bars : historicalBars.value.filter(({ close }) => close > 0).slice(-252))
const scoringTime = computed(() => result.value?.dataTime || history.result.value?.dataTime || historyDate.value)
const strength = computed(() => technicalStrength(bars.value))
const parts = computed(() => Object.entries(strengthWeights).map(([key, weight]) => ({
  key, weight, value: strength.value.scores[key as keyof typeof strengthWeights],
})))
const performanceRows = [{ key: 'change', label: 'priceReturn' }, { key: 'drawdown', label: 'maxPriceDrawdown' }] as const
const closeFormatter = computed(() => new Intl.NumberFormat(locale.value, {
  style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 20,
}))
function performanceHints(stats: ReturnType<typeof pricePerformance>) {
  if (!stats) return { change: undefined, drawdown: undefined }
  const format = closeFormatter.value
  const change = t('deepResearch.performanceEndpoints', {
    startDate: stats.start.date,
    startClose: format.format(stats.start.close),
    endDate: stats.end.date,
    endClose: format.format(stats.end.close),
  })
  const period = stats.drawdownPeriod
  const drawdownDetails = period ? t('deepResearch.drawdownEndpoints', {
    peakDate: period.peak.date,
    peakClose: format.format(period.peak.close),
    troughDate: period.trough.date,
    troughClose: format.format(period.trough.close),
    duration: t('deepResearch.drawdownDuration', period.tradingDays),
  }) : label('noDrawdown')
  return { change, drawdown: change + '\n' + drawdownDetails }
}
const performance = computed(() => {
  const short = [10, 30, 90].map((days) => ({ label: t('deepResearch.tradingDays', { days }), stats: pricePerformance(bars.value, days) }))
  const long = performanceYears.map((years) => ({
    label: years === 1 ? label('years1') : t('deepResearch.yearCount', { value: years }),
    stats: annualPricePerformance(historicalBars.value, years),
  }))
  return [...short, ...long].map((item) => ({ ...item, hints: performanceHints(item.stats) }))
})
const percent = (value?: number) => value == null ? '—' : value.toFixed(2) + '%'
const changeClass = (value?: number) => value == null || !value ? '' : value > 0 ? 'price-up' : 'price-down'
const levels = [
  { max: 25, key: 'strengthWeak', color: '#527fa8' },
  { max: 50, key: 'strengthSoft', color: '#5babc2' },
  { max: 75, key: 'strengthFirm', color: '#cf9b49' },
  { max: 100, key: 'strengthStrong', color: '#c96659' },
]
const strengthLabel = computed(() => label(levels.find(({ max }) => max >= (strength.value.total ?? 0))!.key))
const rsiZone = computed(() => (strength.value.rsi ?? 50) >= 70 ? 'rsiOverbought' : (strength.value.rsi ?? 50) <= 30 ? 'rsiOversold' : 'rsiNeutral')
const gauge = computed(() => ({
  animation: false, backgroundColor: 'transparent',
  series: [{
    type: 'gauge', min: 0, max: 100, startAngle: 180, endAngle: 0, center: ['50%', '75%'], radius: '83%',
    axisLine: { lineStyle: { width: 11, color: levels.map(({ max, color }) => [max / 100, color]) } },
    pointer: { show: true, width: 5, length: '65%', itemStyle: { color: 'auto' } },
    axisTick: { show: false }, splitLine: { length: 5 }, axisLabel: { distance: 13 },
    detail: { show: false }, data: [{ value: strength.value.total }],
  }],
}))
const radar = computed(() => ({
  animation: false, backgroundColor: 'transparent', tooltip: {},
  radar: { radius: '58%', indicator: parts.value.map(({ key }) => ({ name: label(key + 'Score'), max: 100 })) },
  series: [{ type: 'radar', data: [{ value: parts.value.map(({ value }) => value) }], itemStyle: { color: '#6199cf' }, areaStyle: { opacity: .18 } }],
}))
</script>

<style scoped>
.strength-charts { display: grid; grid-template-columns: minmax(0, .7fr) minmax(0, 1.3fr); gap: 10px; margin: 12px 0; }
.strength-gauge, .strength-radar { border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); min-width: 0; padding: 8px 12px; }
.strength-gauge { display: flex; flex-direction: column; text-align: center; justify-content: center; }
.strength-gauge :deep(.research-chart) { height: 182px; }
.strength-gauge strong { font-size: 1.4rem; }
.strength-gauge span, .source { color: var(--workspace-muted); font-size: .83rem; }
.strength-radar { display: grid; grid-template-columns: minmax(0, 1fr) minmax(8rem, auto); align-items: center; }
.strength-radar :deep(.research-chart) { height: 235px; }
.strength-radar dl { grid-column: 2; margin: 0; }
.strength-radar dl > div { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 6px; padding: 6px 0; border-bottom: 1px solid var(--workspace-line); }
.strength-radar dl > div:last-child { border-bottom: 0; }
.strength-radar dt, .strength-radar dd { margin: 0; font-size: .84rem; }
.strength-radar dd { font-weight: 600; font-variant-numeric: tabular-nums; }
.strength-radar small { color: var(--workspace-muted); }
.strength-table { overflow-x: auto; margin-top: 10px; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
.performance-value { display: block; cursor: help; }
table { width: 100%; border-collapse: collapse; white-space: nowrap; font-size: .86rem; font-variant-numeric: tabular-nums; }
td, th { padding: 8px 10px; text-align: right; border-bottom: 1px solid var(--workspace-line); }
th:first-child { text-align: left; }
thead th { background: var(--workspace-raised); }
tbody tr:last-child > * { border-bottom: 0; }
.price-up { color: var(--theme-red); }
.price-down { color: var(--theme-green); }
.source { margin: 10px 0 0; }
.history-retry { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 8px; }
@media (max-width: 67rem) { .strength-charts { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 42rem) { .strength-radar { display: block; } }
</style>
