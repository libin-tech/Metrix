<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!result" @retry="reload">
    <div class="composition-controls">
      <div class="composition-tabs" role="group" :aria-label="label('businessComposition')">
        <a-button v-for="item in businessDimensions" :key="item" :type="dimension === item ? 'primary' : 'default'"
          :aria-pressed="dimension === item" @click="dimension = item">{{ label('businessBy' + item) }}</a-button>
      </div>
      <span class="report-period">{{ label('period') }} · {{ reportLabel }} <time :datetime="result?.period">{{ result?.period }}</time></span>
    </div>
    <p class="composition-note">{{ label('compositionDisclosure') }}</p>
    <div v-if="rows.length" class="composition-grid">
      <div class="composition-table" role="region" :aria-label="label('businessBy' + dimension)" tabindex="0">
        <table>
          <thead>
            <tr>
              <th scope="col">{{ label('name') }}</th>
              <th scope="col">{{ label('revenue') }}</th>
              <th scope="col">{{ label('compositionRevenueShare') }}</th>
              <th scope="col">{{ label('grossMargin') }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.id">
              <th scope="row"><i v-if="row.plotted" class="swatch" aria-hidden="true" :style="{ background: row.color }" />{{ row.name }}</th>
              <td>{{ amount(row.revenue) }}</td>
              <td>{{ percent(row.revenueShare) }}</td>
              <td>{{ percent(row.grossMargin) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <ResearchChart v-if="slices.length" :options="options" :label="label('compositionRevenueShare')" />
    </div>
    <ResearchFeedState v-else empty />
    <p class="composition-note">{{ label('eastmoney') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { businessDimensions, type BusinessDimension } from '../../shared/research'
import { calculationTooltipContent, hoveredChartPoint, type ResearchTooltipFormatter } from '../composables/researchCharts'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const useComposition = researchSnapshot('businessComposition')
const colors = ['#5198d1', '#54a495', '#dc9a56', '#b2749b', '#887fdb', '#d37563', '#849d53', '#637d9c']
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const label = (key: string) => t('deepResearch.' + key)
const { result, checking, pending, failed, reload } = useComposition(toRef(props, 'code'))
const dimension = ref<BusinessDimension>('product')
const reportLabel = computed(() => {
  const date = result.value?.period ?? ''
  return t('deepResearch.dividendReport', { year: date.slice(0, 4), period: label(date.endsWith('12-31') ? 'annual' : 'half') })
})
const rows = computed(() => (result.value?.dimensions[dimension.value] ?? []).map((row, index) => ({
  ...row, id: index, color: colors[index % colors.length], plotted: !row.subtotal && (row.revenue ?? 0) > 0,
})))
const slices = computed(() => rows.value.filter(({ plotted }) => plotted))
const number = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2, minimumFractionDigits: 2 }))
const percent = (value: number | null) => value == null ? '—' : number.value.format(value) + '%'
const amount = (value: number | null) => value == null ? '—' : number.value.format(value / 1e8) + label('hundredMillion')
const tooltip: ResearchTooltipFormatter = (params) => {
  const row = hoveredChartPoint(slices.value, params)
  return row ? calculationTooltipContent(row.name, [
    [label('revenue'), amount(row.revenue)],
    [label('compositionRevenueShare'), percent(row.revenueShare)],
    [label('grossMargin'), percent(row.grossMargin)],
  ]) : ''
}
const options = computed(() => ({
  animation: false,
  backgroundColor: 'transparent',
  tooltip: { trigger: 'item', renderMode: 'html', confine: true, className: 'composition-tooltip', formatter: tooltip },
  series: [{
    type: 'pie', radius: ['41%', '74%'], label: { show: false },
    data: slices.value.map((row) => ({ name: row.name, value: row.revenue, itemStyle: { color: row.color } })),
  }],
}))
</script>

<style scoped>
.composition-controls, .composition-tabs { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.composition-controls { justify-content: space-between; }
.composition-note, .report-period { color: var(--workspace-muted); font-size: .85rem; }
.composition-note { margin: 8px 0; }
.report-period time { margin-inline-start: 5px; }
.composition-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, .48fr); align-items: start; gap: 12px; }
.composition-table { overflow-x: auto; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
.composition-table:only-child { grid-column: 1 / -1; }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; font-size: .87rem; }
th, td { padding: 8px 10px; border-bottom: 1px solid var(--workspace-line); text-align: right; white-space: nowrap; }
thead { background: var(--workspace-raised); }
th:first-child { text-align: left; }
tbody tr:last-child > * { border-bottom: 0; }
.swatch { display: inline-block; width: 8px; height: 8px; margin-inline-end: 6px; border-radius: 50%; }
.composition-grid :deep(.research-chart) { height: clamp(220px, 28vw, 330px); }
@media (max-width: 68rem) { .composition-grid { grid-template-columns: minmax(0, 1fr); } }
</style>
