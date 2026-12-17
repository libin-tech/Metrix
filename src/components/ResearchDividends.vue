<template>
  <div class="dividend-controls">
    <div class="dividend-tabs" role="group" :aria-label="t('deepResearch.dividendAbility')">
      <a-button v-for="view in views" :key="view" :type="active === view ? 'primary' : 'default'"
        :aria-pressed="active === view" @click="active = view">{{ t('deepResearch.' + view) }}</a-button>
    </div>
    <a-popover placement="bottomRight" trigger="click">
      <template #content>
        <div class="dividend-help">
          <p>{{ t('deepResearch.dividendDefinition') }}</p>
          <p>{{ t('deepResearch.dividendUse') }}</p>
          <p>{{ t('deepResearch.dividendYieldFormula') }}<br />{{ t('deepResearch.trailingYieldFormula') }}</p>
          <p>{{ t('deepResearch.dividendGap') }}</p>
        </div>
      </template>
      <a-button>{{ t('deepResearch.dividendHelp') }}</a-button>
    </a-popover>
  </div>
  <ResearchFeedState v-if="!dividends.checking.value" :pending="dividends.pending.value"
    :failed="dividends.failed.value" @retry="dividends.reload">
    <template v-if="active === 'dividendPayout'">
      <ResearchMetrics :items="payoutMetrics" />
      <ResearchFeedState :empty="!validPayouts.length">
        <ResearchChart :options="payoutOptions" :label="t('deepResearch.dividendPayout')" />
      </ResearchFeedState>
      <p class="note">{{ t('deepResearch.dividendPayoutMethod') }}</p>
    </template>
    <ResearchFeedState v-else-if="!market.checking.value" :pending="market.pending.value" :failed="market.failed.value"
      :empty="!currentYield" @retry="market.reload">
      <ResearchMetrics :items="yieldMetrics" />
      <ResearchChart :options="yieldOptions" :label="t('deepResearch.dividendYield')" />
      <p class="note">{{ t('deepResearch.dividendYieldBasis', { date: currentYield?.date }) }}</p>
      <p class="note">{{ t('deepResearch.dividendGap') }}</p>
    </ResearchFeedState>
    <p class="note">{{ t('deepResearch.dividendTotalMethod') }} · {{ t('deepResearch.eastmoney') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { cashDividendTotal, dividendPayouts, dividendYields, implementedDividends } from '../composables/researchDividends'
import { calculationTooltipContent, financialPeriodNames, hoveredChartPoint, type ResearchTooltipFormatter } from '../composables/researchCharts'
import { useResearchDividendHistory, useResearchValuation } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchMetrics from './ResearchMetrics.vue'

const views = ['dividendPayout', 'dividendYield'] as const
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const active = ref<typeof views[number]>('dividendPayout')
const code = toRef(props, 'code')
const dividends = useResearchDividendHistory(code)
const market = useResearchValuation(computed(() => active.value === 'dividendYield' ? code.value : ''))
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' }).format(new Date())
const payments = computed(() => implementedDividends(dividends.result.value ?? [], today))
const payouts = computed(() => dividendPayouts(payments.value))
const validPayouts = computed(() => payouts.value.flatMap(({ payout }) => payout == null ? [] : [payout]))
const payoutAverage = computed(() => validPayouts.value.length
  ? validPayouts.value.reduce((total, value) => total + value, 0) / validPayouts.value.length : null)
const yieldHistory = computed(() => dividendYields(payments.value, market.result.value ?? []))
const currentYield = computed(() => yieldHistory.value.findLast(({ marketCap }) => marketCap != null && marketCap > 0))
const number = computed(() => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const currency = computed(() => new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol', maximumFractionDigits: 8 }))
const pct = (value: number | null) => value == null ? '—' : number.value.format(value) + '%'
const money = (value: number | null) => value == null ? '—' : number.value.format(value / 1e8) + t('deepResearch.hundredMillion')
const preciseMoney = (value: number | null) => value == null ? '—' : currency.value.format(value)
const payoutMetrics = computed(() => [
  { label: t('deepResearch.dividendAllTime'), value: money(cashDividendTotal(payments.value)) },
  { label: t('deepResearch.dividendAveragePayout'), value: pct(payoutAverage.value) },
])
const yieldMetrics = computed(() => [
  { label: t('deepResearch.dividendYield'), value: pct(currentYield.value?.annualYield ?? null), note: money(currentYield.value?.annualCash ?? null) },
  { label: t('deepResearch.trailingDividendYield'), value: pct(currentYield.value?.trailingYield ?? null), note: money(currentYield.value?.trailingCash ?? null) },
  { label: t('deepResearch.marketCap'), value: money(currentYield.value?.marketCap ?? null), note: currentYield.value?.date },
])
const chartBase = {
  animation: false,
  backgroundColor: 'transparent',
  grid: { top: 36, bottom: 44, left: 12, right: 20, containLabel: true },
  yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
  dataZoom: [{ type: 'inside', filterMode: 'none' }, { type: 'slider', height: 16, bottom: 5, filterMode: 'none' }],
}
const tooltipOptions = { trigger: 'axis', renderMode: 'html', confine: true, className: 'dividend-calculation-tooltip' } as const
function reportLabel(period: string) {
  const suffix = financialPeriodNames[period.slice(5)]
  return suffix ? t('deepResearch.dividendReport', { year: period.slice(0, 4), period: t('deepResearch.' + suffix) }) : period
}
const payoutTooltip: ResearchTooltipFormatter = (params) => {
  const point = hoveredChartPoint(payouts.value, params)
  if (!point) return ''
  return calculationTooltipContent(reportLabel(point.period) + ' · ' + point.period, [
    [t('deepResearch.dividendCashPerShare'), preciseMoney(point.cashPerShare)],
    [t('deepResearch.dividendBasicEps'), preciseMoney(point.basicEps)],
    [t('deepResearch.dividendPayout'), pct(point.payout)],
  ])
}
const yieldTooltip: ResearchTooltipFormatter = (params) => {
  const point = hoveredChartPoint(yieldHistory.value, params)
  if (!point) return ''
  return calculationTooltipContent(point.date, [
    [t('deepResearch.marketCap'), preciseMoney(point.marketCap)],
    [t('deepResearch.dividendAnnualCash', { year: Number(point.date.slice(0, 4)) - 1 }), preciseMoney(point.annualCash)],
    [t('deepResearch.dividendYield'), pct(point.annualYield)],
    [t('deepResearch.dividendTrailingCash'), preciseMoney(point.trailingCash)],
    [t('deepResearch.trailingDividendYield'), pct(point.trailingYield)],
  ])
}
const payoutOptions = computed(() => ({
  ...chartBase,
  color: ['#4f91e1'],
  tooltip: { ...tooltipOptions, formatter: payoutTooltip },
  xAxis: { type: 'category', boundaryGap: false, data: payouts.value.map(({ period }) => reportLabel(period)) },
  series: [{
    name: t('deepResearch.dividendPayout'), type: 'line', data: payouts.value.map(({ payout }) => payout), showSymbol: payouts.value.length < 20,
    markLine: payoutAverage.value == null ? undefined : {
      silent: true, symbol: 'none', lineStyle: { color: '#60a475' }, label: { show: false },
      data: [{ name: t('deepResearch.dividendAveragePayout'), yAxis: payoutAverage.value }],
    },
  }],
}))
const yieldOptions = computed(() => ({
  ...chartBase,
  tooltip: { ...tooltipOptions, formatter: yieldTooltip },
  color: ['#4f91e1', '#cf8f48'],
  legend: { top: 0 },
  xAxis: { type: 'category', boundaryGap: false, data: yieldHistory.value.map(({ date }) => date) },
  series: [
    { name: t('deepResearch.dividendYield'), type: 'line', showSymbol: false, data: yieldHistory.value.map(({ annualYield }) => annualYield) },
    { name: t('deepResearch.trailingDividendYield'), type: 'line', showSymbol: false, data: yieldHistory.value.map(({ trailingYield }) => trailingYield) },
  ],
}))
</script>

<style scoped>
.dividend-controls, .dividend-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.dividend-controls { justify-content: space-between; margin-bottom: 12px; }
.dividend-help { width: min(24rem, 74vw); font-size: .88rem; }
.dividend-help p { margin: 0 0 8px; }
.dividend-help p:last-child { margin-bottom: 0; }
.note { color: var(--workspace-muted); font-size: .85rem; margin: 8px 0 0; }
</style>
