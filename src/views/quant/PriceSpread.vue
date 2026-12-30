<template>
  <div class="quant-stack spread-page">
    <section class="quant-panel spread-controls">
      <header>
        <div>
          <h2>{{ t('quant.priceSpread') }}</h2>
          <p class="quant-muted">{{ s('description') }}</p>
        </div>
        <a-button type="link" @click="useExample">{{ s('example') }} · {{ s('examplePair') }}</a-button>
      </header>
      <div class="spread-pair">
        <label class="quant-field"
          ><span>{{ s('stockA') }}</span>
          <StockSearchSelect v-model="stockA" :label="s('stockA')" />
        </label>
        <a-button
          class="spread-swap"
          :aria-label="s('swap')"
          :title="s('swap')"
          :disabled="!stockA && !stockB"
          @click="swapStocks"
        >
          <SwapOutlined />
        </a-button>
        <label class="quant-field"
          ><span>{{ s('stockB') }}</span>
          <StockSearchSelect v-model="stockB" :label="s('stockB')" />
        </label>
      </div>
      <div class="spread-parameters">
        <div class="quant-field spread-period">
          <span>{{ s('period') }}</span>
          <div class="spread-period-options" role="group" :aria-label="s('period')">
            <a-button
              v-for="item in periods"
              :key="item"
              size="small"
              :type="period === item ? 'primary' : 'default'"
              :aria-pressed="period === item"
              @click="changePeriod(item)"
              >{{ s('periods.' + item) }}</a-button
            >
          </div>
          <div class="spread-dates">
            <a-input
              v-model:value="start"
              type="date"
              :aria-label="t('quant.start')"
              min="1990-01-01"
              :max="end || today()"
              @change="period = 'custom'"
            />
            <span aria-hidden="true">–</span>
            <a-input
              v-model:value="end"
              type="date"
              :aria-label="t('quant.end')"
              :min="start || '1990-01-01'"
              :max="today()"
              @change="period = 'custom'"
            />
          </div>
        </div>
        <label class="quant-field"
          ><span>{{ s('adjustment') }}</span>
          <a-select v-model:value="adjustment" :options="adjustmentOptions" />
        </label>
        <a-button
          class="spread-run"
          type="primary"
          :loading="loading"
          :disabled="!canCompare"
          @click="compare"
          >{{ s('compare') }}</a-button
        >
      </div>
      <a-alert v-if="sameStock" type="warning" show-icon :message="s('sameStock')" />
      <a-alert v-else-if="!validRange" type="warning" show-icon :message="s('invalidRange')" />
    </section>

    <section v-if="loading" class="quant-panel spread-state" role="status">
      <a-spin :tip="s('loading')" />
    </section>
    <a-alert v-else-if="failed" type="error" show-icon :message="s('failed')">
      <template #action
        ><a-button size="small" @click="compare">{{ t('quant.refresh') }}</a-button></template
      >
    </a-alert>
    <template v-else-if="result">
      <div class="spread-result-heading">
        <div>
          <h2>{{ stockLabel(0) }} <span> / </span> {{ stockLabel(1) }}</h2>
          <p class="quant-muted">
            {{ s('requested', { start: result.query.start, end: result.query.end }) }}
          </p>
        </div>
        <span class="spread-session-count">{{ s('sharedSessions', { count: result.points.length }) }}</span>
      </div>
      <a-alert v-if="incompleteCoverage" type="warning" show-icon :message="s('partialCoverage')" />
      <a-alert
        v-if="result.adjustmentBasis === 'provider' && result.points.length"
        type="warning"
        show-icon
        :message="s('providerAdjustment')"
      />
      <template v-if="result.points.length">
        <div class="quant-two spread-statistics">
          <section v-for="card in statCards" :key="card.key" class="quant-panel spread-stat-card">
            <header>
              <div>
                <h2>{{ s(card.key) }}</h2>
                <span class="quant-muted">{{ s(card.key + 'Formula') }}</span>
              </div>
              <a-tag :color="statusColors[card.status]">{{ s('statuses.' + card.status) }}</a-tag>
            </header>
            <div class="spread-current">
              <span>{{ s('latest') }}</span><strong>{{ fmt(card.stats.current, card.digits) }}</strong>
            </div>
            <dl class="spread-stat-details">
              <div>
                <dt>{{ s('mean') }}</dt>
                <dd>{{ fmt(card.stats.mean, card.digits) }}</dd>
              </div>
              <div>
                <dt>{{ s('standardDeviation') }}</dt>
                <dd>{{ fmt(card.stats.standardDeviation, card.digits) }}</dd>
              </div>
              <div>
                <dt>{{ s('zScore') }}</dt>
                <dd>{{ fmt(card.stats.zScore, 2) }}</dd>
              </div>
            </dl>
          </section>
        </div>
        <section class="quant-panel spread-chart-panel">
          <header>
            <div>
              <h2>{{ s('chart') }}</h2>
              <span class="quant-muted">{{ s('latestSession', { date: result.points.at(-1)?.date }) }}</span>
            </div>
            <a-button size="small" @click="exportRows"><DownloadOutlined /> {{ t('quant.export') }}</a-button>
          </header>
          <ResearchChart :options="chartOptions" :label="s('chart')" />
          <p class="quant-muted spread-note">{{ s('zNote') }}</p>
        </section>
      </template>
      <section v-else class="quant-panel spread-state">
        <a-empty :description="s('noSharedDays')" />
      </section>
      <section class="quant-panel spread-coverage">
        <header>
          <h2>{{ s('coverage') }}</h2>
          <RouterLink to="/settings/quant-data">{{ t('quant.dataManagement') }}</RouterLink>
        </header>
        <div class="quant-two">
          <div v-for="(item, index) in result.history" :key="item.code" class="spread-coverage-item">
            <strong>{{ stockLabel(index) }}</strong>
            <span class="quant-muted">{{
              item.firstDate && item.lastDate ? `${item.firstDate} – ${item.lastDate}` : '—'
            }}</span>
            <span>{{ s('sessions', { count: item.sessions }) }} · {{ s('source.' + item.source) }}</span>
            <span v-if="item.providers?.length" class="quant-muted">{{
              s('providerDetail', { providers: item.providers.join(' / ') })
            }}</span>
          </div>
        </div>
        <p class="quant-muted spread-note">
          {{
            s(
              result.adjustmentBasis === 'raw'
                ? 'rawNote'
                : result.adjustmentBasis === 'corporateActions'
                  ? 'forwardNote'
                  : 'providerNote',
            )
          }}
          {{ s('researchNote') }}
        </p>
      </section>
    </template>
    <section v-else class="quant-panel spread-state">
      <a-empty :description="s('emptyTitle')" />
      <p class="quant-muted">{{ s('emptyDescription') }}</p>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DownloadOutlined, SwapOutlined } from '@ant-design/icons-vue'
import type { ResearchStock } from '../../../shared/research'
import {
  spreadStatus,
  type PriceSpreadResult,
  type SpreadAdjustment,
  type SpreadStatus,
} from '../../../shared/priceSpread'
import { quantApi } from '../../api'
import ResearchChart from '../../components/ResearchChart.vue'
import { useTheme } from '../../composables/useTheme'
import { csv, fmt, today } from './format'
import StockSearchSelect from '../../components/StockSearchSelect.vue'

const { t } = useI18n()
const s = (key: string, values: Record<string, unknown> = {}) => t('quant.spreadAnalysis.' + key, values)
const { isDark } = useTheme()
const periodMonths = { '3m': 3, '6m': 6, '1y': 12, '3y': 36, '5y': 60 } as const
const periods = [...Object.keys(periodMonths), 'custom'] as (keyof typeof periodMonths | 'custom')[]
const period = ref<(typeof periods)[number]>('3y')
const end = ref(today())
const start = ref(monthsBefore(end.value, periodMonths['3y']))
const adjustment = ref<SpreadAdjustment>('forward')
const stockA = ref<ResearchStock>()
const stockB = ref<ResearchStock>()
const result = shallowRef<PriceSpreadResult>()
const loading = ref(false)
const failed = ref(false)
let request: AbortController | undefined

const sameStock = computed(() => !!stockA.value && stockA.value.stockCode === stockB.value?.stockCode)
const validRange = computed(
  () =>
    !!start.value &&
    !!end.value &&
    start.value >= '1990-01-01' &&
    start.value <= end.value &&
    end.value <= today(),
)
const canCompare = computed(() => !!stockA.value && !!stockB.value && !sameStock.value && validRange.value)
const adjustmentOptions = computed(() =>
  (['forward', 'none'] as const).map((value) => ({ value, label: s(value) })),
)
const statusColors: Record<SpreadStatus, string | undefined> = {
  unavailable: undefined,
  normal: 'green',
  high: 'orange',
  low: 'orange',
  extremeHigh: 'red',
  extremeLow: 'red',
}
const incompleteCoverage = computed(() =>
  result.value?.history.some(({ source }) => source === 'partial' || source === 'missing'),
)
const statCards = computed(() => {
  const data = result.value
  if (!data) return []
  return (['spread', 'ratio'] as const).map((key) => ({
    key,
    stats: data[key],
    digits: key === 'spread' ? 2 : 4,
    status: spreadStatus(data[key].zScore),
  }))
})

function monthsBefore(day: string, months: number) {
  const value = new Date(day)
  const dayOfMonth = value.getUTCDate()
  value.setUTCDate(1)
  value.setUTCMonth(value.getUTCMonth() - months)
  const lastDay = new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth() + 1, 0)).getUTCDate()
  value.setUTCDate(Math.min(dayOfMonth, lastDay))
  return value.toISOString().slice(0, 10)
}

function changePeriod(value: (typeof periods)[number]) {
  period.value = value
  if (value === 'custom') return
  end.value = today()
  start.value = monthsBefore(end.value, periodMonths[value])
}

function swapStocks() {
  const first = stockA.value
  stockA.value = stockB.value
  stockB.value = first
}

function useExample() {
  stockA.value = { stockCode: '600036.SH', stockName: s('exampleNameA'), market: 'SH' }
  stockB.value = { stockCode: '000001.SZ', stockName: s('exampleNameB'), market: 'SZ' }
}

function invalidate() {
  request?.abort()
  request = undefined
  loading.value = false
  failed.value = false
  result.value = undefined
}
watch([stockA, stockB, start, end, adjustment], invalidate, { flush: 'sync' })
onBeforeUnmount(invalidate)

async function compare() {
  if (!canCompare.value || !stockA.value || !stockB.value) return
  invalidate()
  const controller = new AbortController()
  request = controller
  loading.value = true
  try {
    const { data } = await quantApi.priceSpread(
      {
        codeA: stockA.value.stockCode,
        codeB: stockB.value.stockCode,
        start: start.value,
        end: end.value,
        adjustment: adjustment.value,
      },
      controller.signal,
    )
    if (!controller.signal.aborted) result.value = data
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}

function stockLabel(index: number) {
  const item = result.value?.history[index]
  if (!item) return '—'
  const name =
    item.name === item.code
      ? ((index === 0 ? stockA.value : stockB.value)?.stockName ?? item.code)
      : item.name
  return name === item.code ? item.code : `${name} · ${item.code}`
}

const chartOptions = computed(() => {
  const points = result.value?.points ?? []
  const colors = isDark.value ? ['#82b8ff', '#ff9eac'] : ['#236fd4', '#ad334a']
  const spreadName = s('spreadAxis'),
    ratioName = s('ratioAxis')
  return {
    backgroundColor: 'transparent',
    color: colors,
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      valueFormatter: (value: unknown) => fmt(value, 4),
    },
    legend: { top: 0, data: [spreadName, ratioName] },
    grid: { top: 56, bottom: 64, left: 12, right: 12, containLabel: true },
    xAxis: { type: 'category', boundaryGap: false, data: points.map((point) => point.date) },
    yAxis: [
      {
        type: 'value',
        name: spreadName,
        nameTextStyle: { align: 'left' },
        scale: true,
        axisLabel: { formatter: (value: number) => fmt(value, 2) },
      },
      {
        type: 'value',
        name: ratioName,
        nameTextStyle: { align: 'right' },
        scale: true,
        position: 'right',
        splitLine: { show: false },
        axisLabel: { formatter: (value: number) => fmt(value, 4) },
      },
    ],
    dataZoom: [
      { type: 'inside', filterMode: 'none' },
      { type: 'slider', bottom: 7, height: 22, filterMode: 'none' },
    ],
    series: [
      {
        name: spreadName,
        type: 'line',
        data: points.map((point) => point.spread),
        showSymbol: points.length === 1,
        lineStyle: { width: 2 },
      },
      {
        name: ratioName,
        type: 'line',
        yAxisIndex: 1,
        data: points.map((point) => point.ratio),
        showSymbol: points.length === 1,
        lineStyle: { width: 2 },
      },
    ],
  }
})

function exportRows() {
  const data = result.value
  if (!data?.points.length) return
  csv(
    `price-spread-${data.query.codeA}-${data.query.codeB}`,
    [
      t('quant.date'),
      `${stockLabel(0)} (${s('price')})`,
      `${stockLabel(1)} (${s('price')})`,
      s('spreadAxis'),
      s('ratioAxis'),
    ],
    data.points.map((point) => [point.date, point.priceA, point.priceB, point.spread, point.ratio]),
  )
}
</script>

<style scoped>
.spread-controls header p,
.spread-result-heading p {
  margin: 5px 0 0;
}
.spread-controls header .ant-btn {
  padding-inline: 0;
  height: auto;
  white-space: normal;
}
.spread-controls .ant-alert {
  margin-top: 12px;
}
.spread-pair {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
  gap: 8px;
  align-items: end;
}
.spread-swap {
  margin-bottom: 0;
}
.spread-parameters {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(135px, 180px) auto;
  gap: 14px;
  margin-top: 14px;
  align-items: end;
}
.spread-period-options {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}
.spread-dates {
  display: flex;
  gap: 8px;
  align-items: center;
}
.spread-dates .ant-input {
  min-width: 0;
  max-width: 180px;
}
.spread-dates > span {
  color: var(--workspace-muted);
}
.spread-state {
  display: grid;
  justify-items: center;
  align-content: center;
  min-height: 240px;
  padding: 24px;
  text-align: center;
}
.spread-state p {
  max-width: 55ch;
  margin: 0;
}
.spread-result-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  padding: 2px 4px;
}
.spread-result-heading h2 {
  font-size: 16px;
  font-weight: 650;
  margin: 0;
}
.spread-result-heading h2 span {
  color: var(--workspace-muted);
}
.spread-session-count {
  color: var(--workspace-muted);
  font-size: 13px;
}
.spread-stat-card header {
  align-items: flex-start;
}
.spread-stat-card header .ant-tag {
  margin-inline-end: 0;
}
.spread-current {
  display: grid;
  gap: 4px;
  margin: 4px 0 16px;
}
.spread-current span,
.spread-stat-details dt {
  color: var(--workspace-muted);
  font-size: 12px;
}
.spread-current strong {
  font-size: clamp(24px, 3vw, 34px);
  font-weight: 650;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.spread-stat-details {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 10px;
  margin: 0;
  padding-top: 12px;
  border-top: 1px solid var(--workspace-line);
}
.spread-stat-details > div {
  display: grid;
  grid-template-rows: 1fr auto;
  min-width: 0;
}
.spread-stat-details dd {
  font-weight: 650;
  font-size: 18px;
  font-variant-numeric: tabular-nums;
  margin: 4px 0 0;
  overflow-wrap: anywhere;
}
.spread-chart-panel :deep(.research-chart) {
  height: clamp(320px, 34vw, 450px);
}
.spread-note {
  margin: 12px 0 0;
  line-height: 1.6;
}
.spread-coverage-item {
  display: grid;
  gap: 5px;
  padding: 12px;
  border-radius: var(--workspace-control-radius);
  background: var(--workspace-raised);
  font-size: 13px;
}
.spread-coverage-item strong {
  font-size: 14px;
}
@media (max-width: 760px) {
  .spread-parameters {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .spread-period {
    grid-column: 1 / -1;
  }
  .spread-dates .ant-input {
    max-width: none;
  }
  .spread-stat-details dd {
    font-size: 16px;
  }
}
@media (max-width: 480px) {
  .spread-pair {
    grid-template-columns: minmax(0, 1fr);
  }
  .spread-swap {
    justify-self: center;
  }
}
</style>
