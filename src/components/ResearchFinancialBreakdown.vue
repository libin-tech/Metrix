<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!points.length" @retry="reload">
    <div class="breakdown-controls">
      <div v-if="cash" class="metric-buttons" role="group" :aria-label="t('deepResearch.cashFlows')">
        <a-button v-for="item in cashViews" :key="item" :type="cashView === item ? 'primary' : 'default'"
          :aria-pressed="cashView === item" @click="cashView = item">{{ label(item) }}</a-button>
      </div>
      <div v-else class="metric-buttons" role="group" :aria-label="label('breakdownMetric')">
        <a-button v-for="item in assetOptions" :key="item.value" :type="assetView === item.value ? 'primary' : 'default'"
          :aria-pressed="assetView === item.value" @click="assetView = item.value">{{ item.label }}</a-button>
      </div>
      <div class="control-group">
        <div v-if="cash" class="metric-buttons" role="group" :aria-label="label('earningsBasis')">
          <a-button v-for="item in bases" :key="item" :type="basis === item ? 'primary' : 'default'"
            :aria-pressed="basis === item" @click="basis = item">{{ label(item) }}</a-button>
        </div>
        <label class="control">{{ label('years') }}
          <a-select v-model:value="years" :options="yearOptions" :aria-label="label('years')" />
        </label>
        <label class="control">{{ label('period') }}
          <a-select :value="selectedPeriod" :options="periodOptions" :aria-label="label('period')" @change="period = String($event)" />
        </label>
      </div>
    </div>
    <p v-if="method" class="note">{{ label(method) }}</p>
    <ResearchFeedState :empty="!hasValues">
      <ResearchChart :options="chartOptions" :label="viewLabel" />
    </ResearchFeedState>
    <div v-if="hasValues || (cash && selected.length)" class="breakdown-table" role="region" :aria-label="viewLabel" tabindex="0">
      <table>
        <thead>
          <tr><th scope="col">{{ unit }}</th><th v-for="point in selected" :key="point.date" scope="col">{{ periodLabel(point.date) }}</th></tr>
        </thead>
        <tbody>
          <tr v-for="row in tableRows" :key="row.key">
            <th scope="row"><span class="swatch" :style="{ backgroundColor: row.color }" />{{ label(row.key) }}</th>
            <td v-for="(value, index) in row.values" :key="selected[index].date">{{ display(value) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="note">{{ label(statementSource) }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useResearchPeriods } from '../composables/useResearchPeriods'
import { calculationTooltipContent, hoveredChartPoint, singleQuarterStatements, type ResearchTooltipFormatter } from '../composables/researchCharts'
import { assetBreakdown, assetRatios, cashBreakdown, cashViews, type CashView } from '../composables/researchBreakdowns'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'
const useCashFlows = researchSnapshot('cashFlows')
const useAssetStructure = researchSnapshot('assetStructure')
const bases = ['cumulativeEarnings', 'singleQuarterEarnings'] as const
</script>

<script setup lang="ts">
// The directory gives each panel its own keyed instance.
const props = defineProps<{ code: string; mode: 'cash' | 'assets' }>()
const cash = props.mode === 'cash'
const { t, locale } = useI18n()
const label = (name: string) => t('deepResearch.' + name)
const snapshot = cash ? useCashFlows : useAssetStructure
const { checking, pending, failed, result, reload } = snapshot(toRef(props, 'code'))
const basis = ref<typeof bases[number]>('cumulativeEarnings')
const singleQuarter = computed(() => cash && basis.value === 'singleQuarterEarnings')
const points = computed(() => singleQuarter.value ? singleQuarterStatements(result.value ?? []) : result.value ?? [])
const { years, yearOptions, period, periodOptions, selected, selectedPeriod, periodLabel } = useResearchPeriods(points, !cash, singleQuarter)
const cashView = ref<CashView>('cashIn')
const assetView = ref('assetComposition')
const assetOptions = computed(() => [{ value: 'assetComposition', label: label('assetComposition') },
  ...assetRatios.map((value) => ({
    value, label: ['liabilityRatio', 'equityRatio', 'debtEquityRatio'].includes(value)
      ? label(value) : t('deepResearch.assetShare', { asset: label(value) }),
  })),
])
const view = computed(() => cash ? cashView.value : assetView.value)
const viewLabel = computed(() => cash ? label(view.value) + ' · ' + label(basis.value) : label(view.value))
const statementSource = computed(() => cash ? (singleQuarter.value ? 'cashQuarterSource' : 'cashStatementSource') : 'assetStatementSource')
const breakdown = computed(() => cash ? cashBreakdown(selected.value, cashView.value) : assetBreakdown(selected.value, assetView.value))
const method = computed(() => ({
  cashIn: 'cashShareMethod', cashOut: 'cashShareMethod', cashProfile: 'cashProfileMethod',
  freeCash: 'freeCashMethod', cashPurchaseSales: 'cashRatioMethod', assetComposition: 'assetResidualMethod',
})[view.value])
const visible = computed(() => breakdown.value.series.filter(({ values }) => values.some((value) => value != null)))
const tableRows = computed(() => breakdown.value.totals ? [...breakdown.value.series, breakdown.value.totals] : breakdown.value.series)
const hasValues = computed(() => visible.value.length > 0 || breakdown.value.totals?.values.some((value) => value != null))
const unit = computed(() => breakdown.value.unit === 'money' ? label('hundredMillion').trim() : '%')
const scaled = (value: number | null) => value == null ? null : Number((breakdown.value.unit === 'money' ? value / 1e8 : value).toFixed(2))
const display = (value: number | null) => value == null ? '—' : new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(scaled(value)!)
const cashTooltip: ResearchTooltipFormatter = (params) => {
  const point = hoveredChartPoint(selected.value, params)
  if (!point) return ''
  const index = selected.value.indexOf(point)
  return calculationTooltipContent(label('period') + ' · ' + point.date + ' · ' + label(basis.value),
    tableRows.value.map(({ key, values }) => [
      label(key), values[index] == null ? '—' : display(values[index]) + (breakdown.value.unit === 'pct' ? '%' : ' ' + unit.value),
    ]))
}
const chartOptions = computed(() => {
  const { chart, totals } = breakdown.value
  const data = visible.value.map(({ key, color, values }) => ({
    name: label(key),
    type: chart === 'line' || chart === 'area' ? 'line' : 'bar',
    data: values.map((value, index) => chart === 'area' && totals?.values[index] != null ? scaled(value ?? 0) : scaled(value)),
    stack: chart === 'stack' || chart === 'area' ? 'activities' : undefined,
    areaStyle: chart === 'area' ? { opacity: 0.75 } : undefined,
    showSymbol: chart !== 'area',
    lineStyle: chart === 'area' ? { width: 1 } : undefined,
    itemStyle: { color },
    barMaxWidth: 42,
  }))
  const totalLine = totals && (chart !== 'area' || !data.length) ? [{
    name: label(totals.key), type: 'line', data: totals.values.map(scaled), itemStyle: { color: totals.color },
  }] : []
  return {
    animation: false,
    backgroundColor: 'transparent',
    tooltip: cash
      ? { trigger: 'axis', renderMode: 'html', confine: true, className: 'cash-flow-calculation-tooltip', formatter: cashTooltip }
      : { trigger: 'axis' },
    legend: { type: 'scroll', top: 0 },
    grid: { left: 12, right: 22, top: 50, bottom: 18, containLabel: true },
    xAxis: { type: 'category', boundaryGap: chart !== 'area', data: selected.value.map(({ date }) => periodLabel(date)) },
    yAxis: { type: 'value', name: unit.value, max: ['cashIn', 'cashOut'].includes(view.value) ? 100 : undefined },
    series: [...data, ...totalLine],
  }
})
</script>

<style scoped>
.breakdown-controls, .metric-buttons, .control-group, .control { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.breakdown-controls { justify-content: space-between; margin-bottom: 10px; }
.metric-buttons { min-width: 0; }
.metric-buttons .ant-btn { height: auto; min-height: 32px; max-width: 100%; white-space: normal; }
.control { font-size: .85rem; color: var(--workspace-muted); }
.control .ant-select { min-width: 7rem; }
.note { margin: 10px 0; color: var(--workspace-muted); font-size: .83rem; }
.breakdown-table { overflow-x: auto; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
table { width: 100%; border-collapse: collapse; white-space: nowrap; font-variant-numeric: tabular-nums; font-size: .86rem; }
th, td { border-bottom: 1px solid var(--workspace-line); padding: 8px 10px; text-align: right; }
thead th, tbody th { background: var(--workspace-raised); }
th:first-child { text-align: left; }
tbody tr:last-child > * { border-bottom: 0; }
.swatch { display: inline-block; width: 8px; height: 8px; margin-inline-end: 7px; border-radius: 50%; }
</style>
