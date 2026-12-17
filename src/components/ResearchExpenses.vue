<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!points.length" @retry="reload">
    <div class="expense-filters">
      <div class="expense-buttons" role="group" :aria-label="label('expenses')">
        <a-button v-for="item in expenseViews" :key="item" :type="view === item ? 'primary' : 'default'"
          :aria-pressed="view === item" @click="view = item">{{ label(item) }}</a-button>
      </div>
      <div class="expense-periods">
        <label>{{ label('years') }} <a-select v-model:value="years" :options="yearOptions" :aria-label="label('years')" /></label>
        <label>{{ label('period') }}
          <a-select :value="selectedPeriod" :options="periodOptions" :aria-label="label('period')" @change="period = String($event)" />
        </label>
      </div>
    </div>
    <p class="expense-note">{{ label(note) }}</p>
    <p v-if="view === 'interestExpense'" class="expense-note">{{ label('expenseDebtNote') }}</p>
    <ResearchFeedState :empty="!series.length">
      <ResearchChart :options="options" :label="label(view)" />
    </ResearchFeedState>
    <div v-if="analysis.length" class="expense-table" role="region" :aria-label="label(view)" tabindex="0">
      <table>
        <thead>
          <tr><th scope="col">{{ label('period') }}</th><th v-for="point in analysis" :key="point.date" scope="col">{{ point.date }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.key">
            <th scope="row">{{ label(row.key) }}</th>
            <td v-for="(value, index) in row.values" :key="analysis[index].date">{{ display(value, row.unit) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="expense-note">{{ label('eastmoney') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { calculationTooltipContent, hoveredChartPoint, type ResearchTooltipFormatter } from '../composables/researchCharts'
import { expenseAnalysis, expenseViews, type ExpenseView } from '../composables/researchExpenses'
import { useResearchPeriods } from '../composables/useResearchPeriods'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const useExpenses = researchSnapshot('expenseHistory')
const notes: Partial<Record<ExpenseView, string>> = {
  expenseGrowthComparison: 'expenseGrowthNote', interestExpense: 'expenseInterestNote',
}
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const label = (key: string) => t('deepResearch.' + key)
const { result, checking, pending, failed, reload } = useExpenses(toRef(props, 'code'))
const points = computed(() => result.value ?? [])
const { years, yearOptions, period, periodOptions, selected, selectedPeriod, periodLabel } = useResearchPeriods(points, false)
const view = ref<ExpenseView>('expenseShares')
const note = computed(() => notes[view.value] ?? 'expenseDefinition')
const analysis = computed(() => expenseAnalysis(points.value, selected.value, view.value))
const rows = computed(() => (analysis.value[0]?.series ?? []).map((row, index) => ({
  ...row, values: analysis.value.map((point) => point.series[index].value),
})))
const series = computed(() => rows.value.filter((row) => row.values.some((value) => value != null)))
const units = computed(() => [...new Set(series.value.map(({ unit }) => unit))])
const number = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }))
const unitName = (unit: 'money' | 'pct') => unit === 'pct' ? '%' : label('hundredMillion')
const scale = (value: number | null, unit: 'money' | 'pct') => value == null || unit === 'pct' ? value : value / 1e8
const display = (value: number | null, unit: 'money' | 'pct') =>
  value == null ? '—' : number.value.format(scale(value, unit)!) + unitName(unit)
const tooltip: ResearchTooltipFormatter = (params) => {
  const point = hoveredChartPoint(analysis.value, params)
  if (!point) return ''
  const dates: [string, string][] = point.comparisonDate ? [[label('expenseComparisonPeriod'), point.comparisonDate]] : []
  return calculationTooltipContent(label('period') + ' · ' + point.date, [
    ...dates,
    ...[...point.series, ...point.inputs].map(({ key, value, unit }): [string, string] => [label(key), display(value, unit)]),
  ])
}
const options = computed(() => ({
  animation: false,
  backgroundColor: 'transparent',
  tooltip: { trigger: 'axis', renderMode: 'html', confine: true, className: 'expense-calculation-tooltip', formatter: tooltip },
  legend: { type: 'scroll', top: 0 },
  grid: { top: 54, bottom: 10, left: 14, right: 14, containLabel: true },
  xAxis: { type: 'category', data: analysis.value.map(({ date }) => periodLabel(date)) },
  yAxis: units.value.map((unit) => ({ type: 'value', name: unitName(unit) })),
  series: series.value.map((row) => ({
    type: row.style ?? 'bar',
    name: label(row.key),
    yAxisIndex: units.value.indexOf(row.unit),
    data: row.values.map((value) => scale(value, row.unit)),
    itemStyle: { color: row.color },
    stack: row.style !== 'line' && (view.value === 'expenseShares' || view.value === 'expenseComposition') ? 'expenses' : undefined,
    barMaxWidth: 44,
  })),
}))
</script>

<style scoped>
.expense-filters, .expense-buttons, .expense-periods, .expense-periods label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.expense-filters { justify-content: space-between; }
.expense-buttons { min-width: 0; }
.expense-buttons .ant-btn { height: auto; min-height: 32px; max-width: 100%; white-space: normal; }
.expense-periods label, .expense-note { color: var(--workspace-muted); font-size: .85rem; }
.expense-periods .ant-select { min-width: 7rem; }
.expense-note { margin: 8px 0; }
.expense-table { overflow-x: auto; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
table { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; font-size: .86rem; white-space: nowrap; }
th, td { padding: 8px 10px; border-bottom: 1px solid var(--workspace-line); text-align: right; }
th { background: var(--workspace-raised); }
th:first-child { text-align: left; }
tbody tr:last-child > * { border-bottom: 0; }
</style>
