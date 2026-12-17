<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!points.length" @retry="reload">
    <div class="profitability-controls">
      <div class="margin-buttons" role="group" :aria-label="label('profitability')">
        <a-button v-for="group in groups" :key="group" :type="active === group ? 'primary' : 'default'"
          :aria-pressed="active === group" @click="active = group">{{ label(group) }}</a-button>
      </div>
      <div class="margin-filters">
        <div class="margin-buttons" role="group" :aria-label="label('earningsBasis')">
          <a-button v-for="item in bases" :key="item" :type="basis === item ? 'primary' : 'default'"
            :aria-pressed="basis === item" @click="basis = item">{{ label(item) }}</a-button>
        </div>
        <label>{{ label('years') }} <a-select v-model:value="years" :options="yearOptions" :aria-label="label('years')" /></label>
        <label>{{ label('period') }}
          <a-select :value="selectedPeriod" :options="periodOptions" :aria-label="label('period')" @change="period = String($event)" />
        </label>
        <a-popover trigger="click" placement="bottomRight">
          <template #content>
            <div class="margin-method">
              <p>{{ label('profitabilityDefinition') }}</p>
              <ul>
                <li v-for="key in formulas" :key="key">{{ label(key) }}</li>
              </ul>
            </div>
          </template>
          <a-button>{{ label('dividendHelp') }}</a-button>
        </a-popover>
      </div>
    </div>

    <ResearchMetrics :items="averages" />
    <ResearchFeedState :empty="!series.some(({ values }) => values.some((value) => value != null))">
      <ResearchChart :options="chartOptions" :label="label(active) + ' · ' + label(basis)" />
    </ResearchFeedState>
    <div v-if="selected.length" class="margin-table" role="region" :aria-label="label('profitability') + ' · ' + label(basis)" tabindex="0">
      <table>
        <thead>
          <tr><th scope="col">{{ label('profitability') }}</th>
            <th v-for="point in selected" :key="point.date" scope="col">{{ periodLabel(point.date) }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="line in series" :key="line.key">
            <th scope="row">{{ label(line.key) }}</th>
            <td v-for="(value, index) in line.values" :key="selected[index].date">{{ percent(value) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="note">{{ label(singleQuarter ? 'profitabilityQuarterSource' : 'profitabilitySource') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { operatingMargins, profitabilityGroups } from '../composables/researchProfitability'
import { calculationTooltipContent, hoveredChartPoint, singleQuarterStatements, type ResearchTooltipFormatter } from '../composables/researchCharts'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import { useResearchPeriods } from '../composables/useResearchPeriods'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchMetrics from './ResearchMetrics.vue'

const useProfitability = researchSnapshot('profitabilityHistory')
const groups = Object.keys(profitabilityGroups) as (keyof typeof profitabilityGroups)[]
const bases = ['cumulativeEarnings', 'singleQuarterEarnings'] as const
const formulas = ['grossMarginFormula', 'netMarginFormula', 'parentProfitMarginFormula', 'operatingMarginFormula',
  'coreProfitMarginFormula', 'coreProfitFormula', 'adjustedProfitMarginFormula']
const colors = ['#5097d3', '#d6953d', '#5ba07c']
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const label = (name: string) => t('deepResearch.' + name)
const active = ref<keyof typeof profitabilityGroups>('reportingMargins')
const basis = ref<typeof bases[number]>('cumulativeEarnings')
const singleQuarter = computed(() => basis.value === 'singleQuarterEarnings')
const { result, checking, pending, failed, reload } = useProfitability(toRef(props, 'code'))
const points = computed(() => singleQuarter.value ? singleQuarterStatements(result.value ?? []) : result.value ?? [])
const { years, yearOptions, period, periodOptions, selected, selectedPeriod, periodLabel } = useResearchPeriods(points, true, singleQuarter)
const number = computed(() => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const percent = (value: number | null) => value == null ? '—' : number.value.format(value) + '%'
const currency = computed(() => new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol' }))
const money = (value: number | null) => value == null ? '—' : currency.value.format(value)
const marginPoints = computed(() => selected.value.map(operatingMargins))
const series = computed(() => profitabilityGroups[active.value].map((key) => ({
  key, values: marginPoints.value.map((point) => point.metrics[key].margin),
})))
const averages = computed(() => series.value.map(({ key, values }, index) => {
  const valid = values.filter((value): value is number => value != null)
  const average = valid.length ? valid.reduce((sum, value) => sum + value, 0) / valid.length : null
  return { label: t('deepResearch.profitabilityAverage', { metric: label(key) }), value: percent(average), color: colors[index] }
}))
const marginTooltip: ResearchTooltipFormatter = (params) => {
  const point = hoveredChartPoint(marginPoints.value, params)
  if (!point) return ''

  const rows: [string, string][] = [[label('revenue'), money(point.revenue)]]
  if (active.value === 'coreProfitMargin') {
    for (const { key, amount } of point.coreExpenses) rows.push([label(key), money(amount)])
  }
  for (const key of profitabilityGroups[active.value]) {
    const detail = point.metrics[key]
    rows.push([label(detail.profitLabel), money(detail.profit)], [label(key), percent(detail.margin)])
  }
  return calculationTooltipContent(label('period') + ' · ' + point.date + ' · ' + label(basis.value), rows)
}
const chartOptions = computed(() => ({
  animation: false,
  backgroundColor: 'transparent',
  color: colors,
  legend: { top: 0 },
  grid: { left: 12, right: 24, top: 42, bottom: 16, containLabel: true },
  xAxis: { type: 'category', data: selected.value.map(({ date }) => periodLabel(date)) },
  yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
  tooltip: { trigger: 'axis', renderMode: 'html', confine: true, className: 'profitability-calculation-tooltip', formatter: marginTooltip },
  series: series.value.map(({ key, values }) => ({ name: label(key), type: 'line', data: values })),
}))
</script>

<style scoped>
.profitability-controls, .margin-buttons, .margin-filters, .margin-filters label { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.profitability-controls { justify-content: space-between; margin-bottom: 10px; }
.margin-filters label, .note { font-size: .85rem; color: var(--workspace-muted); }
.margin-method { max-width: min(28rem, 75vw); }
.margin-method ul { padding-inline-start: 1.4em; margin: 0; }
.margin-table { overflow-x: auto; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
table { width: 100%; border-collapse: collapse; font-size: .86rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
th, td { padding: 8px 10px; border-bottom: 1px solid var(--workspace-line); text-align: right; }
thead th { background: var(--workspace-raised); }
th:first-child { text-align: left; }
tbody tr:last-child > * { border-bottom: 0; }
.note { margin: 8px 0 0; }
</style>
