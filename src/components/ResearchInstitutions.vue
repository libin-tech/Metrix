<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!reports.length" @retry="reload">
    <ResearchMetrics :items="metrics" />
    <div class="institution-charts">
      <section class="ratings">
        <h3>{{ label('ratingDistribution') }}</h3>
        <ResearchFeedState :empty="!ratingValues.some(({ value }) => value)">
          <ResearchChart :options="pie" :label="label('ratingDistribution')" />
          <ul class="rating-legend">
            <li v-for="item in ratingValues" :key="item.name"><span :style="{ backgroundColor: item.itemStyle.color }" />{{ item.name }} {{ item.value }}</li>
          </ul>
        </ResearchFeedState>
      </section>
      <section>
        <h3>{{ label('targetTrend') }}</h3>
        <ResearchFeedState v-if="!quotes.checking.value" :pending="quotes.pending.value" :failed="quotes.failed.value"
          :empty="!priceTrend.length" @retry="quotes.reload">
          <ResearchChart :options="priceChart" :label="label('targetTrend')" />
        </ResearchFeedState>
      </section>
    </div>
    <p class="source">{{ label('institutionMethod') }}</p>
    <details class="reports">
      <summary>{{ label('institutionDetails') }}</summary>
      <ul>
        <li v-for="report in reports" :key="report.id">
          <time :datetime="report.date">{{ report.date }}</time>
          <span>{{ report.source || '—' }} · {{ ratingName(report.rating) }} <template v-if="bounds(report)">· {{ priceRange(bounds(report)!) }}</template></span>
          <a v-if="report.url" :href="report.url" target="_blank" rel="noopener noreferrer">{{ report.title }}</a>
          <span v-else>{{ report.title }}</span>
        </li>
      </ul>
    </details>
    <p class="source">{{ label('eastmoney') }} · {{ quotes.result.value?.quoteSource || label('quoteSource') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { InstitutionReport } from '../../shared/research'
import { researchSnapshot, useResearchQuote } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchMetrics from './ResearchMetrics.vue'

const useInstitutions = researchSnapshot('institutionReports')
const ratingMap = new Map(Object.entries({
  买入: 'buy', 强烈推荐: 'buy', 强烈买入: 'buy',
  增持: 'outperform', 推荐: 'outperform', 优于大市: 'outperform', 跑赢行业: 'outperform',
  中性: 'hold', 持有: 'hold', 中立: 'hold', 同步大市: 'hold',
  减持: 'underperform', 弱于大市: 'underperform', 跑输行业: 'underperform',
  卖出: 'sell', 强烈卖出: 'sell',
}))
const ratings = ['buy', 'outperform', 'hold', 'underperform', 'sell']
const ratingColors = ['#db8145', '#5d9f6e', '#d8ab4d', '#5b88be', '#c8606a']
const currency = (value: number | null) => value != null && value > 0
const bounds = (report: InstitutionReport) => {
  const range = [report.targetLow, report.targetHigh].filter((value): value is number => currency(value))
  return range.length ? { low: Math.min(...range), high: Math.max(...range) } : null
}
function latestByInstitution(reports: InstitutionReport[], day: string, accept: (row: InstitutionReport) => boolean) {
  const cutoff = new Date(Date.parse(day) - 180 * 86400000).toISOString().slice(0, 10)
  const institutions = new Map<string, InstitutionReport>()
  for (const report of reports) {
    if (!report.institutionId || report.date > day || report.date < cutoff || !accept(report)) continue
    if (!institutions.has(report.institutionId)) institutions.set(report.institutionId, report)
  }
  return [...institutions.values()]
}

function targets(reports: InstitutionReport[], date: string) {
  const available = latestByInstitution(reports, date, (row) => bounds(row) !== null).map((row) => bounds(row)!)
  if (!available.length) return null
  return {
    low: Math.min(...available.map(({ low }) => low)),
    high: Math.max(...available.map(({ high }) => high)),
    mean: available.reduce((sum, { low, high }) => sum + (low + high) / 2, 0) / available.length,
  }
}
</script>

<script setup lang="ts">
const props = defineProps<{ code: string }>()
const { t, locale } = useI18n()
const label = (key: string) => t('deepResearch.' + key)
const code = toRef(props, 'code')
const { result, checking, pending, failed, reload } = useInstitutions(code)
const quotes = useResearchQuote(code)
const reports = computed(() => result.value ?? [])
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' }).format(new Date())
const rated = computed(() => latestByInstitution(reports.value, today, (row) => ratingMap.has(row.rating ?? '')))
const target = computed(() => targets(reports.value, today))
const price = computed(() => quotes.result.value?.quote.lastPrice)
const gap = computed(() => target.value && price.value != null && price.value > 0 ? (target.value.mean / price.value - 1) * 100 : null)
const ratingName = (rating?: string) => ratingMap.has(rating ?? '') ? label(ratingMap.get(rating!)!) : rating || '—'
const decimal = (value: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2, minimumFractionDigits: 2 }).format(value)
const priceRange = ({ low, high }: { low: number; high: number }) => low === high ? decimal(low) : decimal(low) + '–' + decimal(high)
const ratingValues = computed(() => ratings.map((key, index) => ({
  name: label(key), itemStyle: { color: ratingColors[index] },
  value: rated.value.filter((row) => ratingMap.get(row.rating!) === key).length,
})))
const consensus = computed(() => {
  const [first, second] = ratingValues.value.toSorted((a, b) => b.value - a.value)
  if (!first.value) return '—'
  return first.value === second.value ? label('mixedRatings') : first.name
})
const metrics = computed(() => [
  { label: label('ratingCount'), value: String(rated.value.length) },
  { label: label('consensus'), value: consensus.value },
  { label: label('targetMean'), value: target.value ? decimal(target.value.mean) : '—', note: target.value ? priceRange(target.value) : undefined },
  { label: label('targetGap'), value: gap.value == null ? '—' : (gap.value > 0 ? '+' : '') + decimal(gap.value) + '%' },
])
const pie = computed(() => ({
  animation: false, backgroundColor: 'transparent',
  tooltip: { trigger: 'item' },
  series: [{ type: 'pie', radius: ['48%', '72%'], label: { show: false }, data: ratingValues.value.filter(({ value }) => value > 0) }],
}))
const priceTrend = computed(() => (quotes.result.value?.bars ?? []).map((bar) => ({ ...bar, target: targets(reports.value, bar.date) })))
const priceChart = computed(() => ({
  animation: false, backgroundColor: 'transparent',
  legend: { type: 'scroll', top: 0, data: [label('forwardAdjusted'), label('targetMean'), label('targetRange')] },
  grid: { left: 10, right: 18, top: 45, bottom: 15, containLabel: true },
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', boundaryGap: false, data: priceTrend.value.map(({ date }) => date) },
  yAxis: { type: 'value', scale: true },
  series: [
    { name: 'base', type: 'line', stack: 'target', symbol: 'none', lineStyle: { opacity: 0 }, tooltip: { show: false },
      data: priceTrend.value.map(({ target }) => target?.low ?? null) },
    { name: label('targetRange'), type: 'line', stack: 'target', symbol: 'none', lineStyle: { opacity: 0 }, tooltip: { show: false },
      itemStyle: { color: '#db795f' }, areaStyle: { opacity: .16 },
      data: priceTrend.value.map(({ target }) => target ? target.high - target.low : null) },
    { name: label('forwardAdjusted'), type: 'line', symbol: 'none', itemStyle: { color: '#5097d3' }, data: priceTrend.value.map(({ close }) => close) },
    { name: label('targetMean'), type: 'line', symbol: 'none', step: 'end', itemStyle: { color: '#db795f' },
      data: priceTrend.value.map(({ target }) => target ? Number(target.mean.toFixed(2)) : null) },
  ],
}))
</script>

<style scoped>
.institution-charts { display: grid; grid-template-columns: minmax(15rem, .8fr) minmax(0, 1.6fr); gap: 14px; }
.institution-charts section { min-width: 0; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); padding: 10px; }
.institution-charts h3 { margin: 0 0 8px; font-size: .93rem; }
.institution-charts :deep(.research-chart) { height: 255px; }
.rating-legend { display: flex; justify-content: center; flex-wrap: wrap; gap: 5px 12px; list-style: none; margin: 0; padding: 0; font-size: .8rem; }
.rating-legend span { display: inline-block; width: 8px; height: 8px; margin-inline-end: 5px; border-radius: 50%; }
.source { margin: 10px 0; font-size: .83rem; color: var(--workspace-muted); }
.reports { padding: 10px 0; border-block: 1px solid var(--workspace-line); }
.reports summary { cursor: pointer; font-weight: 600; }
.reports ul { padding: 0; margin: 8px 0 0; list-style: none; }
.reports li { display: grid; grid-template-columns: 6rem minmax(8rem, .5fr) minmax(0, 1fr); gap: 8px; padding: 7px 0; border-bottom: 1px solid var(--workspace-line); }
.reports li:last-child { border-bottom: 0; }
.reports time, .reports li > span:nth-child(2) { font-size: .83rem; color: var(--workspace-muted); }
@media (max-width: 68rem) { .institution-charts { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 42rem) { .reports li { grid-template-columns: 1fr; gap: 3px; } }
</style>
