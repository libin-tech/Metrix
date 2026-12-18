<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <header>
        <div>
          <h2>{{ t('quant.tailTitle') }}</h2>
          <p class="quant-muted" style="margin: 5px 0 0">{{ t('quant.tailNote') }}</p>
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
      </header>
      <div v-show="settingsExpanded" id="tail-settings" class="tail-settings">
        <h3>{{ t('quant.params') }}</h3>
        <div class="quant-form">
          <label v-for="key in settingKeys" :key="key" class="quant-field"
            ><span>{{ t('quant.' + key) }}</span
            ><a-input-number
              v-model:value="settings[key]"
              :step="['volumeMin', 'volumeMax'].includes(key) ? 0.1 : 1"
              :min="key === 'limit' ? 1 : undefined"
              :max="key === 'limit' ? 5 : undefined"
          /></label>
        </div>
        <h3>{{ t('quant.weights') }}</h3>
        <div class="quant-form">
          <label v-for="key in weightKeys" :key="key" class="quant-field"
            ><span>{{ t('quant.' + key) }}</span
            ><a-input-number v-model:value="settings.weights[key]" :min="0" :max="100"
          /></label>
        </div>
      </div>
      <div class="quant-actions" style="margin-top: 14px">
        <a-button type="primary" @click="save">{{ t('quant.save') }}</a-button>
        <a-button :loading="running" @click="run">{{ t('quant.run') }}</a-button>
        <a-button @click="refresh">{{ t('quant.refresh') }}</a-button>
        <RouterLink :to="{ path: '/quant/backtest', query: { strategy: 'preset:tail' } }">{{
          t('quant.backtest')
        }}</RouterLink>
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
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { quantApi } from '../../api'
import { defaultTailConfig, type TailConfig, type TailResult, type MinuteBar } from '../../../shared/quant.ts'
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
const settingKeys = [
    'floatMin',
    'floatMax',
    'changeMin',
    'changeMax',
    'openMax',
    'volumeMin',
    'volumeMax',
    'limit',
  ] as const,
  weightKeys = ['volumePrice', 'trend', 'intraday', 'volume'] as const
const displayFields = [
  'industry',
  'close',
  'changePct',
  'openPct',
  'floatCap',
  'intradayRatio',
  'intradayTrend',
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
let refreshRequest = 0
async function save() {
  settings.value = (await quantApi.saveTailSettings(settings.value)).data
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
    await refresh()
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
let timer: ReturnType<typeof setInterval>
onMounted(async () => {
  settings.value = (await quantApi.tailSettings()).data
  await refresh()
  timer = setInterval(() => {
    if (selectedDate.value === today()) void refresh()
  }, 30000)
})
onUnmounted(() => clearInterval(timer))
</script>
<style scoped>
.settings-actions {
  flex-wrap: nowrap;
}
.tail-settings {
  display: grid;
  gap: 12px;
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
