<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <header class="tail-header">
        <div class="tail-intro">
          <h2>{{ t('quant.tailTitle') }}</h2>
          <p class="quant-muted">{{ t('quant.tailNote') }}</p>
        </div>
        <div class="tail-toolbar">
          <div class="quant-actions">
            <a-button type="primary" @click="save">{{ t('quant.save') }}</a-button>
            <a-button :loading="running" @click="run">{{ t('quant.run') }}</a-button>
            <a-button @click="refreshAll">{{ t('quant.refresh') }}</a-button>
            <RouterLink
              v-slot="{ href, navigate }"
              :to="{ path: '/quant/backtest', query: { strategy: 'preset:tail' } }"
              custom
            >
              <a-button :href="href" @click="navigate">{{ t('quant.backtest') }}</a-button>
            </RouterLink>
            <a-button aria-haspopup="dialog" @click="openPerformance">
              <template #icon><BarChartOutlined /></template>
              {{ t('quant.tailPerformance') }}
            </a-button>
          </div>
          <div class="quant-actions settings-actions">
            <a-switch
              :checked="settings.enabled"
              :checked-children="t('quant.enable')"
              :un-checked-children="t('quant.automatic')"
              @change="toggle"
            />
            <a-button
              type="text"
              :aria-expanded="settingsExpanded"
              aria-controls="tail-settings"
              :aria-label="t(settingsExpanded ? 'quant.collapse' : 'quant.expand')"
              :title="t(settingsExpanded ? 'quant.collapse' : 'quant.expand')"
              @click="settingsExpanded = !settingsExpanded"
            >
              <CollapseIndicator :expanded="settingsExpanded" />
            </a-button>
          </div>
        </div>
      </header>
      <div v-show="settingsExpanded" id="tail-settings" class="tail-settings">
        <h3>{{ t('quant.params') }}</h3>
        <div class="quant-form">
          <label class="quant-field">
            <span>{{ t('quant.tailMarketScope') }}</span>
            <a-select v-model:value="settings.marketScope" :options="marketScopeOptions" />
          </label>
          <label v-for="key in settingKeys" :key="key" class="quant-field"
            ><span>{{ t('quant.' + key) }}</span
            ><a-input-number
              v-model:value="settings[key]"
              :step="decimalSettingKeys.includes(key) ? 0.1 : 1"
              :min="key === 'limit' ? 1 : optionalMaxKeys.includes(key) ? 0 : undefined"
              :max="key === 'limit' ? 5 : undefined"
              :placeholder="optionalSettingKeys.includes(key) ? t('quant.tailLimitUnlimited') : undefined"
          /></label>
        </div>
        <h3>{{ t('quant.weights') }}</h3>
        <div class="quant-form">
          <label v-for="key in weightKeys" :key="key" class="quant-field"
            ><span>{{ t('quant.' + key) }}</span
            ><a-input-number v-model:value="settings.weights[key]" :min="0" :max="100"
          /></label>
        </div>
        <h3>{{ t('quant.tailExitRules') }}</h3>
        <div class="quant-form">
          <label v-for="key in exitKeys" :key="key" class="quant-field">
            <span>{{ t('quant.' + key) }}</span>
            <a-input-number v-model:value="settings[key]" :step="0.5" :min="0" :max="100"
              :placeholder="t('quant.tailLimitUnlimited')" />
          </label>
        </div>
        <p class="quant-muted">{{ t('quant.tailExitMethod') }}</p>
      </div>
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.result') }}</h2>
        <div class="quant-actions">
          <a-button :disabled="!data?.previousDate || loading" @click="chooseDate(data.previousDate)">{{
            t('quant.previousDay')
          }}</a-button>
          <a-input
            :value="selectedDate"
            type="date"
            :max="today()"
            @change="chooseDate($event.target.value)"
            style="width: 155px"
          />
          <a-button :disabled="!data?.nextDate || loading" @click="chooseDate(data.nextDate)">{{
            t('quant.nextDay')
          }}</a-button>
          <a-select
            v-if="data?.results?.length"
            v-model:value="selectedTime"
            :options="times"
            style="min-width: 140px"
          /><a-button v-if="selectedDate < today()" @click="run" :loading="running">{{
            t('quant.historicalRun')
          }}</a-button>
        </div>
      </header>
      <a-alert v-if="!shown" type="info" show-icon :message="t('quant.pendingTail')" />
      <template v-if="shown">
        <div class="quant-metrics tail-metrics">
          <div class="quant-metric">
            <span>{{ t('quant.dataTime') }}</span><strong>{{ shown.time }}</strong
            ><small class="quant-muted"
              >{{ shown.date }} · {{ t(shown.final ? 'quant.final' : 'quant.intradayResult') }}</small
            >
          </div>
          <div class="quant-metric">
            <span>{{ t('quant.universe') }}</span><strong>{{ shown.universe }}</strong>
          </div>
          <div class="quant-metric">
            <span>{{ t('quant.eligible') }}</span><strong>{{ shown.candidates }}</strong>
          </div>
          <div class="quant-metric">
            <span>{{ t('quant.evaluated') }}</span><strong>{{ shown.evaluated }}</strong>
          </div>
          <div class="quant-metric">
            <span>{{ t('quant.resultCoverage') }}</span><strong>{{ fmt(shown.coverage * 100) }}%</strong>
          </div>
        </div>
        <a-alert
          v-if="shown.marketFilter"
          :type="shown.marketFilter.status === 'passed' ? 'info' : 'warning'"
          show-icon
          :message="t('quant.tailMarketFilterStatus.' + shown.marketFilter.status)"
          :description="t('quant.tailMarketFilterDetail', {
            trend: percent(shown.marketFilter.fiveDayReturn, true),
            breadth: percent(shown.marketFilter.breadth),
            previous: percent(shown.marketFilter.previousBreadth),
            change: fmt(shown.marketFilter.breadthChange, 2),
          })"
        />
        <FactorTable
          ref="table"
          :rows="shown.rows"
          inline-score
          :paginated="false"
          score-method="tail"
          :fields="displayFields"
          :export-fields="exportFields"
        />
        <div class="quant-actions chart-toolbar">
          <a-button :disabled="!shown.rows.length" @click="table?.exportRows('tail-' + shown.date)">{{
            t('quant.export')
          }}</a-button>
          <div class="quant-actions">
            <a-select
              v-if="chartExpanded && shown.rows.length"
              v-model:value="selectedStock"
              :options="stocks"
              style="min-width: 200px"
              @change="loadChart"
            />
            <a-button
              v-if="shown.rows.length"
              type="text"
              :aria-expanded="chartExpanded"
              aria-controls="tail-chart"
              :aria-label="
                t('quant.intradayChart') + ' ' + t(chartExpanded ? 'quant.collapse' : 'quant.expand')
              "
              :title="t(chartExpanded ? 'quant.collapse' : 'quant.expand')"
              @click="chartExpanded = !chartExpanded"
            >
              {{ t('quant.intradayChart') }}
              <CollapseIndicator :expanded="chartExpanded" />
            </a-button>
          </div>
        </div>
        <div v-show="chartExpanded && shown.rows.length" id="tail-chart">
          <ResearchChart
            v-if="chartExpanded && points.length"
            :options="lineChart"
            :label="t('quant.intradayChart')"
          />
        </div>
      </template>
      <p v-if="data?.error" class="quant-muted">{{ data.error.time }} — {{ data.error.error }}</p>
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.followup') }}</h2>
      </header>
      <a-table
        :data-source="data?.returns ?? []"
        :columns="returnColumns"
        row-key="code"
        size="small"
        :pagination="false"
      >
        <template #bodyCell="{ column, record }">
          <div v-if="column.key === 'stock'">
            <RouterLink :to="{ path: '/deep-research', query: { stock: record.code } }">{{
              record.name
            }}</RouterLink>
            <div class="quant-muted">{{ record.code }}</div>
          </div>
          <span
            v-else
            :class="
              record[column.dataIndex] > 0
                ? 'quant-positive'
                : record[column.dataIndex] < 0
                  ? 'quant-negative'
                  : ''
            "
            >{{ fmt(record[column.dataIndex]) }}</span
          >
        </template>
      </a-table>
      <p
        v-if="data?.returns?.some((row) => row.return1 == null || row.return3 == null || row.return5 == null)"
        class="quant-muted"
      >
        {{ t('quant.followupPending') }}
      </p>
    </section>
    <a-modal v-model:open="performanceOpen" :title="t('quant.tailPerformance')" :width="1120" :body-style="{ maxHeight: '70vh', overflowY: 'auto' }" centered>
      <a-spin :spinning="performanceLoading">
        <a-alert v-if="performanceError" type="warning" show-icon :message="t('quant.tailPerformanceUnavailable')" />
        <a-alert
          v-if="performanceReport?.status === 'running'" type="info" show-icon
          :message="t('quant.tailHistoryStage.' + performanceReport.stage)"
        >
          <template #description>
            <a-progress v-if="performanceReport.stage === 'minutes'" :percent="minuteProgress" />
            <p v-if="performanceReport.stage === 'minutes'" class="quant-muted">
              {{ t('quant.tailHistoryMinuteProgress', { done: performanceReport.minutesAttempted, total: performanceReport.minutesTotal, filled: performanceReport.minutesFilled }) }}
            </p>
          </template>
        </a-alert>
        <a-alert
          v-if="performanceReport?.status === 'partial'" type="warning" show-icon
          :message="performanceReport.error || t('quant.tailHistoryPartial', { days: performanceReport.missingDays.length, candidates: performanceReport.missingCandidates })"
        />
        <a-alert
          v-if="performanceReport?.status === 'waiting'" type="warning" show-icon
          :message="t('quant.tailHistoryWaiting', { time: new Date(performanceReport.retryAt ?? 0).toLocaleString() })"
          :description="t('quant.tailHistoryPartial', { days: performanceReport.missingDays.length, candidates: performanceReport.missingCandidates })"
        />
        <a-alert v-if="performanceReport?.status === 'failed'" type="error" show-icon :message="performanceReport.error || t('quant.tailPerformanceUnavailable')" />
        <p v-if="performanceReport" class="quant-muted performance-coverage">
          {{ t('quant.tailHistoryCoverage', { scope: t('quant.tailMarketScopes.' + (performanceReport.marketScope ?? 'all')), start: performanceReport.start, end: performanceReport.signalEnd ?? '—', asOf: performanceReport.end, done: performanceReport.completedDays, total: performanceReport.totalDays }) }}
        </p>
        <p v-if="performanceReport && (performanceReport.marketFilteredDays || performanceReport.marketMissingDays)" class="quant-muted performance-coverage">
          {{ t('quant.tailHistoryMarketCoverage', { filtered: performanceReport.marketFilteredDays, missing: performanceReport.marketMissingDays }) }}
        </p>
        <a-row :gutter="16">
          <a-col v-for="group in performanceTables" :key="group.key" :xs="24" :lg="12">
            <section class="performance-table-section">
              <h3>{{ t('quant.' + group.key) }}</h3>
              <div class="performance-table-wrap">
                <table class="performance-table">
                  <thead>
                    <tr>
                      <th scope="col">{{ t('quant.tailPerformanceRange') }}</th>
                      <th scope="col">{{ t('quant.tailPerformanceMetric') }}</th>
                      <th v-for="horizon in tailPerformanceHorizons" :key="horizon" scope="col">T+{{ horizon }}</th>
                    </tr>
                  </thead>
                  <tbody v-for="period in group.periods" :key="period.months">
                    <tr class="performance-win-rate">
                      <th scope="rowgroup" rowspan="3" class="performance-period">
                        {{ t(period.months === 12 ? 'quant.tailPerformanceYear' : 'quant.tailPerformancePeriod', { months: period.months }) }}
                      </th>
                      <th scope="row">{{ t('quant.tailPerformanceWinRate') }}</th>
                      <td v-for="metric in period.metrics" :key="metric.days">{{ percent(metric.winRate) }}</td>
                    </tr>
                    <tr class="performance-return">
                      <th scope="row">{{ t('quant.tailPerformanceAverageReturn') }}</th>
                      <td v-for="metric in period.metrics" :key="metric.days" :class="returnColor(metric.averageReturn)">
                        {{ percent(metric.averageReturn, true) }}
                      </td>
                    </tr>
                    <tr class="performance-samples">
                      <th scope="row">{{ t('quant.tailPerformanceSamples') }}</th>
                      <td v-for="metric in period.metrics" :key="metric.days">{{ metric.samples }}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </section>
          </a-col>
        </a-row>
      </a-spin>
      <p class="quant-muted performance-note">{{ t('quant.tailPerformanceNote') }}</p>
      <p v-if="performanceReport?.exitRules && ((performanceReport.exitRules.exitStopLoss ?? 0) > 0 || (performanceReport.exitRules.exitTakeProfit ?? 0) > 0)" class="quant-muted performance-note">
        {{ t('quant.tailPerformanceExitNote', {
          stop: performanceReport.exitRules.exitStopLoss ? percent(performanceReport.exitRules.exitStopLoss) : t('quant.tailLimitUnlimited'),
          take: performanceReport.exitRules.exitTakeProfit ? percent(performanceReport.exitRules.exitTakeProfit) : t('quant.tailLimitUnlimited'),
        }) }}
      </p>
      <template #footer>
        <a-button :loading="performanceLoading" :disabled="performanceReport?.status === 'running' || performanceReport?.status === 'waiting'" @click="loadPerformance(true)">{{ t('quant.tailHistoryRebuild') }}</a-button>
        <a-button type="primary" @click="performanceOpen = false">{{ t('quant.close') }}</a-button>
      </template>
    </a-modal>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { BarChartOutlined } from '@ant-design/icons-vue'
import { quantApi } from '../../api'
import { defaultTailConfig, tailMarketScopes, tailPerformanceHorizons, type TailPerformanceReport, type TailConfig, type TailResult, type MinuteBar } from '../../../shared/quant.ts'
import FactorTable from './FactorTable.vue'
import CollapseIndicator from './CollapseIndicator.vue'
import ResearchChart from '../../components/ResearchChart.vue'
import { fmt, today } from './format'
const { t } = useI18n(),
  settings = ref<TailConfig>(JSON.parse(JSON.stringify(defaultTailConfig))),
  settingsExpanded = ref(false),
  chartExpanded = ref(false),
  selectedDate = ref(today()),
  data = ref<any>(),
  selectedTime = ref(''),
  selectedStock = ref(''),
  running = ref(false),
  loading = ref(false),
  points = ref<MinuteBar[]>([]),
  table = ref<InstanceType<typeof FactorTable>>()
const performanceReport = ref<TailPerformanceReport>()
const performanceTables = computed(() => [
  { key: 'tailPerformanceAll', periods: performanceReport.value?.periods ?? [] },
  { key: 'tailPerformanceTopOne', periods: performanceReport.value?.topOnePeriods ?? [] },
].filter((group) => group.periods.length))
const minuteProgress = computed(() => {
  const report = performanceReport.value
  return report?.minutesTotal ? Math.floor(report.minutesAttempted / report.minutesTotal * 100) : 0
})
const performanceOpen = ref(false)
const performanceLoading = ref(false)
const performanceError = ref(false)
let lastPerformanceRefresh = 0
const marketScopeOptions = computed(() => tailMarketScopes.map((value) => ({
  value, label: t('quant.tailMarketScopes.' + value),
})))
const settingKeys = [
    'floatMin',
    'floatMax',
    'changeMin',
    'changeMax',
    'openMax',
    'volumeMin',
    'volumeMax',
    'intradayTrendMax',
    'vwapPremiumMax',
    'marketReturn5Min',
    'marketReturn5Max',
    'marketBreadthChangeMin',
    'limit',
  ] as const,
  weightKeys = ['volumePrice', 'trend', 'intraday', 'volume'] as const
const exitKeys = ['exitStopLoss', 'exitTakeProfit'] as const
const optionalMaxKeys = ['intradayTrendMax', 'vwapPremiumMax']
const optionalSettingKeys = [...optionalMaxKeys, 'marketReturn5Min', 'marketReturn5Max', 'marketBreadthChangeMin']
const decimalSettingKeys = ['volumeMin', 'volumeMax', ...optionalSettingKeys]
const displayFields = [
  'industry',
  'close',
  'changePct',
  'openPct',
  'floatCap',
  'intradayRatio',
  'intradayTrend',
  'vwapPremium',
  'bullishMa',
  'volumeTrend',
]
const exportFields = [...displayFields, 'volumePriceScore', 'trendScore', 'closingTrendScore', 'volumeScore']
const key = (row: TailResult) => row.time + (row.final ? 'F' : '')
const times = computed(
  () =>
    data.value?.results.map((row) => ({
      value: key(row),
      label: row.time + ' · ' + t(row.final ? 'quant.final' : 'quant.intradayResult'),
    })) ?? [],
)
const shown = computed<TailResult | null>(
  () => data.value?.results.find((row) => key(row) === selectedTime.value) ?? data.value?.latest ?? null,
)
const stocks = computed(
  () => shown.value?.rows.map((row) => ({ value: row.code, label: row.name + ' · ' + row.code })) ?? [],
)
const returnColumns = computed(() => [
  { title: t('quant.stock'), key: 'stock', dataIndex: 'name' },
  ...['return1', 'return3', 'return5'].map((key) => ({
    title: t('quant.' + key),
    dataIndex: key,
  })),
])
const lineChart = computed(() => ({
  tooltip: { trigger: 'axis' },
  grid: [
    { top: 20, height: '56%', left: 55, right: 20 },
    { top: '70%', height: '20%', left: 55, right: 20 },
  ],
  xAxis: [
    { type: 'category', data: points.value.map((r) => r.time), axisLabel: { show: false } },
    { type: 'category', gridIndex: 1, data: points.value.map((r) => r.time) },
  ],
  yAxis: [
    { type: 'value', scale: true },
    { type: 'value', gridIndex: 1 },
  ],
  series: [
    { name: t('quant.price'), type: 'line', showSymbol: false, data: points.value.map((r) => r.price) },
    {
      name: t('quant.factors.volume'),
      type: 'bar',
      xAxisIndex: 1,
      yAxisIndex: 1,
      data: points.value.map((r) => r.volume),
    },
  ],
}))
async function refresh() {
  const requestDay = selectedDate.value
  const requestTime = selectedTime.value
  const followLatest =
    !requestTime || requestTime === key(data.value?.latest ?? ({ time: '', final: false } as TailResult))
  const request = ++refreshRequest
  loading.value = true
  try {
    const next = (await quantApi.tail(requestDay, followLatest ? undefined : requestTime)).data
    if (request !== refreshRequest) return
    data.value = next
    if (followLatest || !next.results.some((row) => key(row) === selectedTime.value))
      selectedTime.value = next.latest ? key(next.latest) : ''
  } finally {
    if (request === refreshRequest) loading.value = false
  }
}
const percent = (value: number | null, signed = false) => {
  if (value == null) return '—'
  const digits = signed && value !== 0 && Math.abs(value) < 0.01 ? 4 : 2
  return (signed && value > 0 ? '+' : '') + value.toFixed(digits) + '%'
}
const returnColor = (value: number | null) =>
  value == null || value === 0 ? '' : value > 0 ? 'quant-positive' : 'quant-negative'
function openPerformance() {
  performanceOpen.value = true
  void loadPerformance()
}
async function loadPerformance(rebuild = false) {
  if (performanceLoading.value) return
  lastPerformanceRefresh = Date.now()
  performanceLoading.value = true
  performanceError.value = false
  try {
    performanceReport.value = (await (rebuild ? quantApi.rebuildTailPerformance() : quantApi.tailPerformance())).data
  } catch {
    performanceError.value = true
  } finally {
    performanceLoading.value = false
  }
}
async function refreshAll() {
  await Promise.all([refresh(), performanceOpen.value ? loadPerformance() : undefined])
}
let refreshRequest = 0
async function save() {
  settings.value = (await quantApi.saveTailSettings(settings.value)).data
  if (performanceOpen.value) await loadPerformance()
}
async function toggle(value: boolean) {
  settings.value.enabled = value
  await save()
}
async function run() {
  running.value = true
  try {
    await save()
    await quantApi.runTail(selectedDate.value)
    await refreshAll()
  } finally {
    running.value = false
  }
}
async function chooseDate(value: string) {
  if (!value || value === selectedDate.value) return
  selectedDate.value = value
  selectedTime.value = ''
  data.value = undefined
  await refresh()
}
let chartRequest = 0
async function loadChart() {
  const request = ++chartRequest
  points.value = []
  if (!chartExpanded.value || !selectedStock.value || !shown.value) return
  const response = await quantApi.tailMinutes(shown.value.date, shown.value.time, selectedStock.value)
  if (request === chartRequest) points.value = response.data
}
watch(chartExpanded, () => void loadChart())
watch(selectedTime, () => {
  if (!loading.value && selectedTime.value) void refresh()
})
watch(shown, () => {
  if (!stocks.value.some((r) => r.value === selectedStock.value))
    selectedStock.value = stocks.value[0]?.value ?? ''
  void loadChart()
})
let timer: ReturnType<typeof setInterval>,
  performanceTimer: ReturnType<typeof setInterval>
onMounted(async () => {
  settings.value = { ...defaultTailConfig, ...(await quantApi.tailSettings()).data }
  await refresh()
  timer = setInterval(() => {
    if (selectedDate.value === today()) void refresh()
  }, 30000)
  performanceTimer = setInterval(() => {
    if (!performanceOpen.value) return
    if (performanceReport.value?.status === 'running' || performanceReport.value?.status === 'waiting' || Date.now() - lastPerformanceRefresh >= 300000)
      void loadPerformance()
  }, 3000)
})
onUnmounted(() => {
  clearInterval(timer)
  clearInterval(performanceTimer)
})
</script>
<style scoped>
.tail-header {
  margin-bottom: 0;
}
.tail-intro {
  flex: 1 1 360px;
  min-width: 0;
}
.tail-intro p {
  margin: 5px 0 0;
}
.tail-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px 16px;
  flex-wrap: wrap;
  max-width: 100%;
}
.settings-actions {
  flex-wrap: nowrap;
  margin-inline-start: auto;
}
.performance-table-wrap {
  overflow-x: auto;
}
.performance-table-section {
  margin-top: 14px;
}
.performance-table-section h3 {
  font-size: 14px;
  margin: 0 0 8px;
}
.performance-table {
  width: 100%;
  min-width: 420px;
  table-layout: fixed;
  border-collapse: separate;
  border-spacing: 0;
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-control-radius);
  overflow: hidden;
  text-align: center;
  font-size: 13px;
  line-height: 1.4;
  font-variant-numeric: tabular-nums;
}
.performance-table th,
.performance-table td {
  padding: 4px 6px;
  font-size: inherit;
  vertical-align: middle;
}
.performance-table thead th {
  padding-block: 7px;
  background: var(--workspace-raised);
  font-weight: 650;
  color: var(--workspace-ink);
  border-bottom: 1px solid var(--workspace-line);
}
.performance-table thead th:first-child {
  width: 16%;
}
.performance-table thead th:nth-child(2) {
  width: 18%;
}
.performance-table tbody th[scope='row'] {
  color: var(--workspace-muted);
  font-weight: 550;
}
.performance-period {
  background: var(--workspace-canvas);
  color: var(--workspace-ink);
  font-weight: 600;
}
.performance-table tbody tr + tr > * {
  border-top: 1px solid var(--workspace-line);
}
.performance-table tbody + tbody tr:first-child > * {
  border-top: 2px solid var(--workspace-line);
}
.performance-table tr > * + *,
.performance-table tbody th[scope='row'] {
  border-inline-start: 1px solid var(--workspace-line);
}
.performance-win-rate td,
.performance-return td {
  font-weight: 600;
}
.performance-win-rate td {
  color: var(--workspace-ink);
}
.performance-samples td {
  color: var(--workspace-muted);
}
.performance-note {
  margin: 10px 0 0;
  line-height: 1.5;
}
.performance-coverage {
  margin: 6px 0;
  line-height: 1.5;
}
@media (max-width: 640px) {
  .performance-table {
    font-size: 12px;
  }
  .performance-table th,
  .performance-table td {
    padding: 4px;
  }
}
.tail-settings {
  display: grid;
  gap: 12px;
  margin-top: 13px;
}
.tail-settings > h3:not(:first-child) {
  margin-top: 4px;
}
.tail-metrics {
  gap: 8px;
  margin-bottom: 12px;
}
.tail-metrics .quant-metric {
  padding: 8px 10px;
}
.tail-metrics .quant-metric span {
  font-size: 12px;
  line-height: 1.4;
}
.tail-metrics .quant-metric strong {
  margin-top: 3px;
  font-size: 18px;
  line-height: 1.25;
}
.tail-metrics .quant-metric:first-child strong {
  display: inline-block;
  margin-inline-end: 6px;
}
.tail-metrics .quant-metric small {
  display: inline-block;
  font-size: 11px;
  line-height: 1.4;
}
.chart-toolbar {
  justify-content: space-between;
  margin-top: 8px;
}
</style>
