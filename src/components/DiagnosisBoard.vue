<template>
  <div v-if="current && row" class="diagnosis">
    <div class="controls">
      <a-select v-model:value="date" :aria-label="label('period')" :options="periods" />
      <RadioGroup v-model:value="mode" :aria-label="label('mode')" button-style="solid">
        <RadioButton v-for="item in modes" :key="item" :value="item">{{ label(item) }}</RadioButton>
      </RadioGroup>
      <a-select v-model:value="years" :aria-label="label('window')" :options="windows" />
    </div>
    <div class="overview">
      <strong>{{ label('overview') }}</strong>
      <span>{{ data.industry }}</span>
      <span>{{
        t('brief.coverageNote', {
          available: core.filter((k) => current.values[k] != null).length,
          total: core.length,
        })
      }}</span>
      <span>{{
        checks.checked
          ? t('brief.checks', { checked: checks.checked, count: checks.flags.length })
          : label('noChecks')
      }}</span>
    </div>
    <div class="highlights">
      <div v-for="key in core" :key="key">
        <span>{{ label(key) }}</span>
        <strong>{{ format(key, current.values[key]) }}</strong>
        <small>{{ label('yearOnYear') }} {{ change(key, prior) }}</small>
        <small v-if="mode === 'quarter'">{{ label('quarterOnQuarter') }} {{ change(key, previous) }}</small>
      </div>
    </div>
    <p v-if="data.sector !== 'general'" class="notice">
      {{ label(data.sector === 'financial' ? 'restricted' : 'unknown') }}
    </p>
    <p v-if="conflicts" class="notice">{{ t('brief.conflict', { n: conflicts }) }}</p>
    <section v-if="checks.flags.length" class="flags">
      <details v-for="flag in checks.flags" :key="flag.id">
        <summary>
          <b :class="flag.level">{{ label(flag.level === 'verify' ? 'review' : flag.level) }}</b>{{
            label(flag.id)
          }}
        </summary>
        <div class="values">
          <span v-for="entry in flag.evidence" :key="entry.period + entry.field"
            >{{ entry.period }} · {{ label(entry.field) }}
            <strong>{{ format(entry.field, entry.value) }}</strong></span
          >
        </div>
      </details>
    </section>
    <small>{{ label('rules') }}</small>
    <div class="charts">
      <section v-for="(keys, name) in plots" :key="name">
        <h3>
          {{ label(name) }} <small>· {{ t('deepResearch.hundredMillion') }}</small>
        </h3>
        <ResearchChart
          v-if="trend.some((p) => keys.some((k) => p.values[k] != null))"
          class="plot"
          :options="options(keys)"
          :label="label(name)"
        />
        <div v-else class="no-data">{{ label('noData') }}</div>
      </section>
    </div>
    <div class="controls" role="group" :aria-label="label('segments')">
      <a-button
        v-for="(_, key) in dimensions"
        :key="key"
        :type="dimension === key ? 'primary' : 'default'"
        :aria-pressed="dimension === key"
        @click="dimension = key"
        >{{ label(key === 'growth' ? 'expansion' : key) }}</a-button
      >
    </div>
    <p v-if="dimension === 'returns'">{{ label('dupont') }}</p>
    <div v-if="bridge.length" class="bridge">
      <strong>{{ label('drivers') }} · {{ label('yearOnYear') }}</strong>
      <div class="values">
        <span v-for="key in bridge" :key="key">
          {{ label(key) }} <strong>{{ format(key, current.values[key]) }}</strong>
        </span>
      </div>
      <small>{{ label('explain_' + dimension) }}</small>
    </div>
    <div class="scroll" tabindex="0">
      <table>
        <thead>
          <tr>
            <th>{{ label('metric') }}</th>
            <th>{{ date }}</th>
            <th>{{ label('prior') }}</th>
            <th>{{ label('diff') }}</th>
            <th>{{ label('basis') }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="key in dimensions[dimension]" :key="key">
            <th>{{ label(key) }}</th>
            <td>{{ format(key, current.values[key]) }}</td>
            <td>{{ format(key, prior?.values[key]) }}</td>
            <td>{{ change(key, prior) }}</td>
            <td>{{ formula(key) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p>{{ label('method') }} {{ label('smallProfit') }}</p>
    <FinancialInputs :periods="data.periods" :date="date" />
  </div>
</template>
<script setup lang="ts">
import { RadioGroup, RadioButton } from 'ant-design-vue'
import { computed, ref, watch } from 'vue'
import {
  comparableProfit,
  diagnose,
  dimensions,
  financialSeries,
  growth,
  modes,
  type Diagnosis,
  type FinancialPoint,
  type Mode,
} from '../../shared/financialDiagnosis'
import { offsetFinancialPeriod } from '../../shared/financialPeriods'
import { useFinancialLabels } from '../composables/useFinancialLabels'
import FinancialInputs from './FinancialInputs.vue'
import ResearchChart from './ResearchChart.vue'

const props = withDefaults(defineProps<{ data: Diagnosis }>(), {})
const { label, t, format, numeric, formula, unit } = useFinancialLabels()
const date = ref(props.data.periods[0].date)
const mode = ref<Mode>('cumulative')
const years = ref(5)
const dimension = ref<keyof typeof dimensions>('growth')
const effects: Partial<Record<keyof typeof dimensions, string[]>> = {
  growth: ['grossProfitChange', 'otherProfitChange', 'profitChange'],
  quality: ['cashFlowChange', 'capexChange', 'freeCashChange'],
  returns: ['marginEffect', 'turnoverEffect', 'leverageEffect', 'roeChange'],
}
const bridge = computed(() => {
  const keys = effects[dimension.value] ?? []
  if (props.data.sector === 'financial' && dimension.value !== 'returns') return []
  return keys.every((key) => current.value?.values[key] != null) ? keys : []
})
const core = ['revenue', 'profit', 'adjustedProfit', 'cashFlow']
const plots = {
  performance: ['revenue', 'profit'],
  conversion: ['netProfit', 'cashFlow'],
  recurring: ['profit', 'adjustedProfit'],
  investmentCash: ['cashFlow', 'capitalExpenditure', 'freeCash'],
}
const periods = computed(() => props.data.periods.slice(0, 20).map((p) => ({ label: p.date, value: p.date })))
const windows = computed(() =>
  [3, 5].map((value) => ({ value, label: t('deepResearch.yearCount', { value }) })),
)
const series = computed(() => financialSeries(props.data.periods, mode.value))
const at = (offset: number) => series.value.find((p) => p.date === offsetFinancialPeriod(date.value, offset))
const row = computed(() => props.data.periods.find((p) => p.date === date.value))
const current = computed(() => at(0)!)
const prior = computed(() => at(-4))
const previous = computed(() => at(-1))
const checks = computed(() => diagnose(series.value, date.value, mode.value, props.data.sector))
const conflicts = computed(() =>
  props.data.periods
    .filter((r) => r.date <= date.value)
    .reduce((n, r) => n + Object.keys(r.conflicts).length, 0),
)
watch(
  () => props.data,
  (_, before) => {
    if (!row.value || date.value === before.periods[0].date) date.value = props.data.periods[0].date
  },
)
function change(key: string, base?: FinancialPoint) {
  const a = current.value.values[key],
    b = base?.values[key]
  if (a == null || b == null) return '—'
  const denominator = ['profit', 'adjustedProfit', 'netProfit'].includes(key)
    ? comparableProfit(b, base!.values.revenue)
    : b
  const delta = unit(key) === 'money' ? growth(a, denominator) : a - b
  if (delta == null) return '—'
  const text =
    unit(key) === 'percent'
      ? numeric(delta) + ' ' + label('pp')
      : format(unit(key) === 'money' ? 'revenueGrowth' : key, delta)
  return (delta > 0 ? '+' : '') + text
}
const trend = computed(() => {
  const step = mode.value === 'cumulative' ? 4 : 1
  const oldest = series.value.at(-1)!.date
  return Array.from({ length: (4 * years.value) / step }, (_, i) => -i * step)
    .map(
      (offset) =>
        at(offset) ?? {
          date: offsetFinancialPeriod(date.value, offset),
          values: {} as FinancialPoint['values'],
        },
    )
    .filter((point) => point.date >= oldest)
    .reverse()
})
function options(keys: string[]) {
  return {
    backgroundColor: 'transparent',
    color: ['#4385d9', '#26a18c', '#d99b31'],
    legend: { top: 0, type: 'scroll', itemWidth: 12, itemHeight: 8, textStyle: { fontSize: 11 } },
    grid: { top: 38, bottom: 12, left: 4, right: 10, containLabel: true },
    tooltip: { trigger: 'axis', confine: true },
    xAxis: {
      type: 'category',
      data: trend.value.map((p) => (mode.value === 'cumulative' ? p.date.slice(0, 4) : p.date.slice(2, 7))),
    },
    yAxis: { type: 'value', splitNumber: 4 },
    series: keys.map((key, i) => ({
      name: label(key),
      type: i === 0 ? 'bar' : 'line',
      barMaxWidth: 32,
      data: trend.value.map((p) => (p.values[key] == null ? null : Number((p.values[key]! / 1e8).toFixed(4)))),
    })),
  }
}
</script>
<style scoped>
.diagnosis {
  container-type: inline-size;
  font-variant-numeric: tabular-nums;
}
.controls,
.overview,
.values {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.controls {
  margin: 10px 0 4px;
}
.controls :deep(.ant-radio-group) {
  display: flex;
  flex-wrap: wrap;
}
.controls :deep(.ant-select) {
  min-width: 8rem;
}
.overview {
  padding: 10px 0;
  gap: 6px 16px;
  color: var(--workspace-muted);
  font-size: 0.85rem;
}
.overview strong,
h3 {
  font-size: 1rem;
  color: var(--workspace-ink);
}
.highlights,
.charts {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 12px;
}
.highlights > div {
  display: grid;
  align-content: start;
  gap: 4px;
  padding: 10px 14px;
  background: var(--workspace-raised);
  border-radius: 12px;
  font-size: 0.875rem;
  overflow-wrap: anywhere;
}
.highlights strong {
  font-size: clamp(1.12rem, 2.5cqw, 1.65rem);
  letter-spacing: -0.03em;
}
small,
p,
.values {
  font-size: 0.805rem;
  color: var(--workspace-muted);
  line-height: 1.6;
  font-weight: 400;
}
.values {
  padding: 6px 4px;
  gap: 6px 18px;
}
.bridge {
  padding: 12px 14px;
  margin-block: 8px;
  border-radius: 10px;
  background: var(--workspace-raised);
  font-size: 0.875rem;
}
.bridge strong {
  color: var(--workspace-text, inherit);
}
.flags {
  margin-block: 12px 6px;
  padding: 4px 14px;
  border-radius: 10px;
  background: var(--theme-amber-surface);
}
.notice,
b {
  color: var(--theme-amber);
}
b {
  margin-right: 9px;
}
.priority {
  color: var(--theme-red);
}
summary {
  cursor: pointer;
  padding: 8px 0;
  line-height: 1.6;
  font-size: 0.875rem;
}
.charts {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  margin-top: 14px;
}
.charts section {
  border-radius: 12px;
  border: 1px solid var(--workspace-line);
  padding: 14px 12px 0;
}
h3 {
  margin: 0 0 10px;
  font-size: 0.93rem;
}
.plot,
.no-data {
  height: 195px;
}
.no-data {
  display: grid;
  place-content: center;
  color: var(--workspace-muted);
}
.scroll {
  overflow-x: auto;
}
table {
  width: 100%;
  font-size: 0.825rem;
  white-space: nowrap;
  text-align: right;
  border-collapse: collapse;
}
th,
td {
  padding: 9px 10px;
  border-bottom: 1px solid var(--workspace-line);
}
th:first-child {
  text-align: left;
}
thead,
.scroll td:last-child {
  color: var(--workspace-muted);
}
.diagnosis > .scroll td:last-child,
.diagnosis > .scroll th:last-child {
  white-space: normal;
  text-align: left;
  min-width: 13rem;
  max-width: 27rem;
}
@container (max-width:720px) {
  .highlights {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .charts {
    grid-template-columns: 1fr;
  }
  .controls :deep(.ant-radio-button-wrapper) {
    padding-inline: 8px;
  }
}
</style>
