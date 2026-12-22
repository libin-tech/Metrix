<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.params') }}</h2>
        <div class="quant-actions">
          <RouterLink to="/quant/strategy-library">{{ t('quant.strategyLibrary') }}</RouterLink>
          <a-button
            type="text"
            :aria-expanded="paramsExpanded"
            :aria-label="t(paramsExpanded ? 'quant.collapse' : 'quant.expand')"
            :title="t(paramsExpanded ? 'quant.collapse' : 'quant.expand')"
            @click="paramsExpanded = !paramsExpanded"
          >
            <CollapseIndicator :expanded="paramsExpanded" />
          </a-button>
        </div>
      </header>
      <div v-show="paramsExpanded">
        <div class="quant-form">
          <label class="quant-field"
            ><span>{{ t('quant.selected') }}</span
            ><a-select v-model:value="selected" :options="strategies" @change="choose"
          /></label>
          <label class="quant-field">
            <span>{{ t('quant.universeFilter') }}</span>
            <a-checkbox :checked="form.strategy.excludeSt !== false" :title="t('quant.excludeStNote')"
              @change="form.strategy.excludeSt = $event.target.checked">{{ t('quant.excludeSt') }}</a-checkbox>
          </label>
          <label class="quant-field"
            ><span>{{ t('quant.start') }}</span
            ><a-input type="date" v-model:value="form.start"
          /></label>
          <label class="quant-field"
            ><span>{{ t('quant.end') }}</span
            ><a-input type="date" v-model:value="form.end"
          /></label>
          <label class="quant-field"
            ><span>{{ t('quant.benchmark') }}</span
            ><a-select v-model:value="form.benchmark" :options="benchmarkOptions"
          /></label>
          <label v-for="item in parameters" :key="item.key" class="quant-field"
            ><span>{{ t('quant.' + item.key) }}</span
            ><a-input-number
              v-model:value="form[item.key]"
              :min="item.min"
              :max="item.max"
              :step="item.step ?? 1"
          /></label>
          <label class="quant-field"
            ><span>{{ t('quant.allocation') }}</span
            ><a-select v-model:value="form.allocation" :options="allocationOptions"
          /></label>
        </div>
        <p class="quant-muted">{{ t('quant.benchmarkMissing') }}</p>
      </div>
      <div v-if="!paramsExpanded" class="quant-muted" style="margin-bottom: 12px">
        {{ strategies.find((item) => item.value === selected)?.label ?? t('quant.noStrategy') }} ·
        {{ dateRange(form) }}
      </div>
      <a-button type="primary" :disabled="!selected" :loading="submitting" @click="launch">{{
        t('quant.launch')
      }}</a-button>
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.history') }}</h2>
        <a-button @click="load">{{ t('quant.refresh') }}</a-button>
      </header>
      <a-table
        class="backtest-table backtest-history"
        :data-source="jobs"
        :columns="jobColumns"
        row-key="id"
        size="small"
        :pagination="{ pageSize: 8 }"
        :scroll="{ x: historyTableWidth }"
      >
        <template #bodyCell="{ column, record }">
          <span v-if="column.key === 'name'" class="backtest-cell-text" :title="name(record.params?.strategy?.name)">
            {{ name(record.params?.strategy?.name) }}
          </span>
          <template v-else-if="column.key === 'range'">{{ dateRange(record.params) }}</template>
          <a-tag
            v-else-if="column.key === 'status'"
            :color="
              record.status === 'completed'
                ? 'green'
                : record.status === 'failed'
                  ? 'red'
                  : record.status === 'running'
                    ? 'blue'
                    : undefined
            "
            >{{ t('quant.state.' + record.status) }}</a-tag
          >
          <a-progress
            v-else-if="column.key === 'progress'"
            :percent="record.total ? Math.round((record.progress / record.total) * 100) : 0"
            size="small"
          />
          <span
            v-else-if="metricKeys.includes(column.key)"
            class="backtest-cell-text"
            :class="metricClass(column.key, record.metrics?.[column.key])"
            :title="formatMetric(column.key, record.metrics?.[column.key])"
          >
            {{ formatMetric(column.key, record.metrics?.[column.key]) }}
          </span>
          <div v-else-if="column.key === 'actions'" class="quant-actions history-actions">
            <a-button size="small" :disabled="active(record)" @click="view(record.id)">{{
              t('quant.detail')
            }}</a-button>
            <a-button v-if="active(record)" size="small" @click="action(record.id, 'cancel')">{{
              t('quant.cancel')
            }}</a-button>
            <template v-else
              ><a-button size="small" @click="action(record.id, 'retry')">{{ t('quant.retry') }}</a-button
              ><a-popconfirm :title="t('quant.delete') + '?'" @confirm="action(record.id, 'delete')"
                ><a-button size="small" danger>{{ t('quant.delete') }}</a-button></a-popconfirm
              ></template
            >
          </div>
        </template>
      </a-table>
      <div class="quant-actions" style="margin-top: 12px">
        <a-select
          v-model:value="compareIds"
          :options="compareOptions"
          mode="multiple"
          :placeholder="t('quant.compare')"
          style="min-width: 250px; max-width: 100%"
        /><a-button :disabled="compareIds.length < 2" @click="compare" :loading="comparing">{{
          t('quant.compare')
        }}</a-button>
      </div>
      <a-alert v-if="detail?.error" :message="detail.error" type="error" show-icon />
    </section>
    <section v-if="comparison.length" class="quant-panel">
      <header>
        <h2>{{ t('quant.compare') }}</h2>
      </header>
      <ResearchChart :options="compareChart" :label="t('quant.compare')" />
      <a-table
        class="backtest-table backtest-comparison"
        :data-source="
          comparison.map((row) => ({
            id: row.id,
            name: name(row.params.strategy.name),
            range: dateRange(row.params),
            ...row.result.metrics,
          }))
        "
        :columns="compareColumns"
        :pagination="false"
        row-key="id"
        size="small"
        :scroll="{ x: compareTableWidth }"
      >
        <template #bodyCell="{ column, text }">
          <span v-if="column.dataIndex === 'name'" class="backtest-cell-text" :title="text">{{ text }}</span>
          <span
            v-else-if="metricKeys.includes(column.dataIndex)"
            class="backtest-cell-text"
            :class="metricClass(column.dataIndex, text)"
            :title="formatMetric(column.dataIndex, text)"
          >{{ formatMetric(column.dataIndex, text) }}</span>
        </template>
      </a-table>
    </section>
    <template v-if="result">
      <div class="quant-metrics">
        <div v-for="key in metricKeys" :key="key" class="quant-metric">
          <span>{{ t('quant.' + key) }}</span><strong
            :class="metricClass(key, result.metrics[key])"
            >{{ formatMetric(key, result.metrics[key]) }}</strong
          >
        </div>
      </div>
      <a-alert
        v-if="result.missingDates.length"
        type="warning"
        show-icon
        :message="t('quant.missingDates') + ' (' + result.missingDates.length + ')'"
        :description="result.missingDates.slice(0, 20).join(', ')"
      />
      <section class="quant-panel">
        <header>
          <h2>{{ t('quant.equity') }}</h2>
          <span class="quant-muted"
            >{{ result.coverage.start }} – {{ result.coverage.end }} · {{ result.coverage.stocks }}
            {{ t('quant.stocks') }}</span
          >
        </header>
        <ResearchChart :options="equityChart" :label="t('quant.equity')" />
      </section>
      <div class="quant-two">
        <section class="quant-panel">
          <header>
            <h2>{{ t('quant.drawdown') }}</h2>
          </header>
          <ResearchChart :options="drawdownChart" :label="t('quant.drawdown')" />
        </section>
        <section class="quant-panel">
          <header>
            <h2>{{ t('quant.monthly') }}</h2>
          </header>
          <div class="monthly-grid">
            <span></span><span v-for="month in 12" :key="month" class="quant-muted">{{ month }}</span>
            <template v-for="year in monthlyYears" :key="year.year"
              ><strong class="quant-muted">{{ year.year }}</strong
              ><span
                v-for="(value, index) in year.values"
                :key="index"
                class="month-cell"
                :class="value == null ? '' : value >= 0 ? 'quant-positive' : 'quant-negative'"
                :style="
                  value != null
                    ? {
                        backgroundColor:
                          value >= 0
                            ? 'rgba(193,55,55,' + Math.min(0.3, Math.abs(value) / 40 + 0.04) + ')'
                            : 'rgba(33,142,97,' + Math.min(0.3, Math.abs(value) / 40 + 0.04) + ')',
                      }
                    : {}
                "
                >{{ value == null ? '—' : fmt(value, 1) + '%' }}</span
              ></template
            >
          </div>
        </section>
      </div>
      <section class="quant-panel">
        <a-tabs>
          <a-tab-pane key="trades" :tab="t('quant.trades')"
            ><div class="quant-actions">
              <a-button @click="exportTrades">{{ t('quant.export') }}</a-button>
            </div>
            <a-table
              :data-source="result.trades"
              :columns="tradeColumns"
              size="small"
              :pagination="{ pageSize: 15 }"
              :scroll="{ x: 'max-content' }"
            >
              <template #bodyCell="{ column, record }"
                ><span v-if="column.key === 'side'">{{ t('quant.' + record.side) }}</span
                ><span v-if="column.key === 'reason'">{{
                  t('quant.reasonLabels.' + record.reason)
                }}</span></template
              >
            </a-table></a-tab-pane
          >
          <a-tab-pane key="rebalances" :tab="t('quant.rebalances')"
            ><a-table
              :data-source="result.rebalances.map((r) => ({ ...r, codes: r.codes.join(', ') }))"
              :columns="rebalanceColumns"
              row-key="date"
              size="small"
          /></a-tab-pane>
          <a-tab-pane key="holdings" :tab="t('quant.holdings')"
            ><a-table :data-source="result.holdings" :columns="holdingColumns" row-key="code" size="small"
          /></a-tab-pane>
        </a-tabs>
      </section>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import type { SortOrder } from 'ant-design-vue/es/table/interface'
import { quantApi } from '../../api'
import ResearchChart from '../../components/ResearchChart.vue'
import CollapseIndicator from './CollapseIndicator.vue'
import {
  defaultStrategy,
  type BacktestResult,
  type BacktestParams,
  type StrategyDefinition,
} from '../../../shared/quant.ts'
import { csv, fmt, today, yearsAgo } from './format'
const { t, locale } = useI18n(),
  route = useRoute(),
  selected = ref(''),
  paramsExpanded = ref(false),
  jobs = ref<any[]>([]),
  detail = ref<any>(),
  result = ref<BacktestResult>(),
  submitting = ref(false),
  list = ref<{ key: string; label: string; strategy: StrategyDefinition }[]>([])
const form = reactive<BacktestParams>({
  strategy: defaultStrategy(),
  start: yearsAgo(1),
  end: today(),
  initialCash: 100000,
  benchmark: '000300.SH',
  rebalanceDays: 5,
  holdingDays: 20,
  maxPositions: 10,
  allocation: 'equal',
  commission: 0.03,
  stampDuty: 0.05,
  slippage: 0.1,
  stopLoss: 0,
  takeProfit: 0,
  maxWeight: 20,
})
const parameters = [
  { key: 'initialCash', min: 1000, max: 1e10, step: 10000 },
  { key: 'holdingDays', min: 1, max: 252 },
  { key: 'rebalanceDays', min: 1, max: 252 },
  { key: 'maxPositions', min: 1, max: 100 },
  { key: 'maxWeight', min: 0.1, max: 100 },
  { key: 'commission', min: 0, max: 10, step: 0.01 },
  { key: 'stampDuty', min: 0, max: 10, step: 0.01 },
  { key: 'slippage', min: 0, max: 10, step: 0.01 },
  { key: 'stopLoss', min: 0, max: 100 },
  { key: 'takeProfit', min: 0, max: 100 },
] as const
const benchmarkOptions = [
  { value: '000300.SH', label: 'CSI 300' },
  { value: '000905.SH', label: 'CSI 500' },
  { value: '000852.SH', label: 'CSI 1000' },
]
const allocationOptions = computed(() => [
  { value: 'equal', label: t('quant.equal') },
  { value: 'score', label: t('quant.scoreWeight') },
])
const strategies = computed(() => list.value.map((r) => ({ value: r.key, label: r.label })))
const name = (key: string) =>
  t('quant.presetLabels.' + key) === 'quant.presetLabels.' + key ? key : t('quant.presetLabels.' + key)
const dateRange = (params: Pick<BacktestParams, 'start' | 'end'>) => `${params.start} – ${params.end}`
const metricKeys = [
  'totalReturn',
  'annualReturn',
  'excessReturn',
  'maxDrawdown',
  'sharpe',
  'winRate',
  'profitRatio',
] as const
const returnMetricKeys = ['totalReturn', 'annualReturn', 'excessReturn']
const formatMetric = (key: string, value: number | null | undefined) =>
  fmt(value) + (value != null && !['sharpe', 'profitRatio'].includes(key) ? '%' : '')
const returnClass = (value: number | null | undefined) =>
  Number(value) > 0 ? 'quant-positive' : Number(value) < 0 ? 'quant-negative' : ''
function metricClass(key: string, value: number | null | undefined) {
  if (key === 'maxDrawdown') return value ? 'quant-negative' : ''
  return returnMetricKeys.includes(key) ? returnClass(value) : ''
}
function compareMetricValues(
  left: number | null | undefined,
  right: number | null | undefined,
  sortOrder?: SortOrder,
) {
  if (left == null || right == null) {
    const missingOrder = Number(left == null) - Number(right == null)
    return sortOrder === 'descend' ? -missingOrder : missingOrder
  }
  return left - right
}
type BacktestSummary = { metrics?: BacktestResult['metrics'] | null }
const active = (r: any) => ['running', 'queued'].includes(r.status)
const chineseLayout = computed(() => locale.value === 'zh-CN')
const strategyColumnWidth = computed(() => chineseLayout.value ? 112 : 142)
const dateColumnWidth = 180
const metricColumnWidths: Partial<Record<(typeof metricKeys)[number], number>> = { winRate: 62, profitRatio: 70 }
const metricColumnWidth = (key: (typeof metricKeys)[number]) =>
  chineseLayout.value ? (metricColumnWidths[key] ?? 80) : 128
const jobColumns = computed(() => [
  { title: t('quant.strategyName'), key: 'name', width: strategyColumnWidth.value, fixed: 'left' as const },
  { title: t('quant.date'), key: 'range', width: dateColumnWidth },
  { title: t('quant.status'), key: 'status', width: chineseLayout.value ? 76 : 100 },
  { title: t('quant.progress'), key: 'progress', width: 80 },
  ...metricKeys.map((key) => ({
    title: t('quant.' + key),
    key,
    width: metricColumnWidth(key),
    sorter: (a: BacktestSummary, b: BacktestSummary, sortOrder?: SortOrder) =>
      compareMetricValues(a.metrics?.[key], b.metrics?.[key], sortOrder),
  })),
  { title: t('quant.operations'), key: 'actions', width: chineseLayout.value ? 164 : 192, fixed: 'right' as const },
])
const historyTableWidth = computed(() => jobColumns.value.reduce((sum, column) => sum + column.width, 0))
const cols = (keys: string[]) => keys.map((key) => ({ title: t('quant.' + key), key, dataIndex: key }))
const tradeColumns = computed(() =>
  cols(['date', 'time', 'code', 'name', 'side', 'shares', 'price', 'fee', 'profit', 'reason']),
)
const rebalanceColumns = computed(() => [
  { title: t('quant.date'), dataIndex: 'date' },
  { title: t('quant.stock'), dataIndex: 'codes' },
])
const holdingColumns = computed(() => [
  { title: t('quant.code'), dataIndex: 'code' },
  { title: t('quant.name'), dataIndex: 'name' },
  { title: t('quant.shares'), dataIndex: 'shares' },
  { title: t('quant.price'), dataIndex: 'cost' },
  { title: t('quant.invested'), dataIndex: 'value' },
])
const baseChart = {
  tooltip: { trigger: 'axis' },
  grid: { left: 60, right: 20, bottom: 40, top: 36 },
  legend: { top: 0 },
}
const equityChart = computed(() => ({
  ...baseChart,
  xAxis: { type: 'category', data: result.value?.equity.map((r) => r.date) },
  yAxis: { type: 'value', scale: true },
  series: [
    {
      name: t('quant.equity'),
      type: 'line',
      showSymbol: false,
      data: result.value?.equity.map((r) => r.value),
    },
    {
      name: t('quant.benchmark'),
      type: 'line',
      showSymbol: false,
      data: result.value?.equity.map((r) => r.benchmark),
    },
    {
      name: t('quant.invested'),
      type: 'line',
      showSymbol: false,
      data: result.value?.equity.map((r) => r.invested),
    },
  ],
}))
const drawdownChart = computed(() => ({
  ...baseChart,
  xAxis: { type: 'category', data: result.value?.equity.map((r) => r.date) },
  yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
  series: [
    {
      name: t('quant.drawdown'),
      type: 'line',
      showSymbol: false,
      areaStyle: { opacity: 0.15 },
      data: result.value?.equity.map((r) => -r.drawdown),
    },
  ],
}))
const monthlyYears = computed(() => {
  const months = new Map<string, number>()
  for (const row of result.value?.equity ?? []) months.set(row.date.slice(0, 7), row.value)
  let previous = detail.value?.params?.initialCash ?? 1
  const groups = new Map<string, (number | null)[]>()
  for (const [month, value] of months) {
    const rate = (value / previous - 1) * 100
    previous = value
    const year = month.slice(0, 4),
      values = groups.get(year) ?? Array<number | null>(12).fill(null)
    values[Number(month.slice(5)) - 1] = Math.round(rate * 100) / 100
    groups.set(year, values)
  }
  return [...groups].map(([year, values]) => ({ year, values }))
})
const compareIds = ref<number[]>([]),
  comparison = ref<any[]>([]),
  comparing = ref(false)
const compareOptions = computed(() =>
  jobs.value
    .filter((row) => row.status === 'completed')
    .map((row) => ({
      value: row.id,
      label: name(row.params.strategy.name) + ' · ' + dateRange(row.params) + ' #' + row.id,
    })),
)
const compareColumns = computed(() => [
  { title: t('quant.strategyName'), dataIndex: 'name', width: strategyColumnWidth.value, fixed: 'left' as const },
  { title: t('quant.backtestRange'), dataIndex: 'range', width: dateColumnWidth, fixed: 'left' as const },
  ...metricKeys.map((key) => ({
    title: t('quant.' + key),
    dataIndex: key,
    width: metricColumnWidth(key),
    sorter: (a: BacktestResult['metrics'], b: BacktestResult['metrics'], sortOrder?: SortOrder) =>
      compareMetricValues(a[key], b[key], sortOrder),
  })),
])
const compareTableWidth = computed(() => compareColumns.value.reduce((sum, column) => sum + column.width, 0))
const compareChart = computed(() => ({
  ...baseChart,
  legend: { ...baseChart.legend, type: 'scroll' },
  xAxis: {
    type: 'category',
    data: [
      ...new Set(comparison.value.flatMap((row) => row.result.equity.map((point) => point.date))),
    ].sort(),
  },
  yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
  series: comparison.value.map((row) => ({
    name: name(row.params.strategy.name) + ' · ' + dateRange(row.params) + ' #' + row.id,
    type: 'line',
    showSymbol: false,
    data: row.result.equity.map((point) => [
      point.date,
      Math.round((point.value / row.params.initialCash - 1) * 10000) / 100,
    ]),
  })),
}))
async function compare() {
  comparing.value = true
  try {
    comparison.value = (
      await Promise.all(compareIds.value.slice(0, 8).map((id) => quantApi.task('backtest', id)))
    )
      .map((res) => res.data)
      .filter((row) => row.result)
  } finally {
    comparing.value = false
  }
}
function choose(key: string) {
  const row = list.value.find((r) => r.key === key)
  if (row) {
    form.strategy = JSON.parse(JSON.stringify(row.strategy))
    if (row.strategy.mode === 'tail') {
      form.rebalanceDays = 1
      form.holdingDays = 3
      form.maxPositions = 5
    }
  }
}
async function load() {
  jobs.value = (await quantApi.tasks('backtest')).data
}
async function launch() {
  submitting.value = true
  try {
    await quantApi.backtest(form)
    await load()
  } finally {
    submitting.value = false
  }
}
async function view(id: number) {
  detail.value = (await quantApi.task('backtest', id)).data
  result.value = detail.value.result
}
async function action(id: number, operation: 'retry' | 'cancel' | 'delete') {
  await quantApi.taskAction('backtest', id, operation)
  if (detail.value?.id === id) {
    detail.value = undefined
    result.value = undefined
  }
  await load()
}
function exportTrades() {
  csv(
    'backtest-trades',
    tradeColumns.value.map((c) => c.title),
    result.value?.trades.map((r) => tradeColumns.value.map((c) => r[c.key])) ?? [],
  )
}
let timer: ReturnType<typeof setInterval>
onMounted(async () => {
  const response = (await quantApi.strategies()).data
  list.value = [
    ...[...response.builtIn, ...(response.research ?? []), ...(response.analysis ?? [])].map((r) => ({ key: 'preset:' + r.name, label: name(r.name), strategy: r })),
    ...response.saved.map((r) => ({ key: String(r.id), label: r.strategy.name, strategy: r.strategy })),
  ]
  const key = String(route.query.strategy ?? list.value[0]?.key ?? '')
  selected.value = list.value.some((r) => r.key === key) ? key : (list.value[0]?.key ?? '')
  choose(selected.value)
  await load()
  timer = setInterval(() => {
    if (jobs.value.some(active)) void load()
  }, 2000)
})
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.backtest-table :deep(.ant-table.ant-table-small .ant-table-cell) {
  padding: 5px 4px;
}
.backtest-table :deep(.ant-table-thead .ant-table-cell) {
  white-space: normal;
}
.backtest-history :deep(.ant-tag) {
  margin-inline-end: 0;
}
.backtest-cell-text {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.history-actions {
  gap: 4px;
  flex-wrap: nowrap;
}
.monthly-grid {
  display: grid;
  grid-template-columns: 50px repeat(12, minmax(24px, 1fr));
  gap: 3px;
  align-items: center;
  overflow: auto;
  font-size: 10px;
  text-align: center;
}
.month-cell {
  display: grid;
  place-items: center;
  min-height: 30px;
  border-radius: 4px;
  background: var(--workspace-raised);
  white-space: nowrap;
}
</style>
