<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.wyckoffTitle') }}</h2>
      </header>
      <p class="quant-muted">{{ t('quant.wyckoff.description') }}</p>
      <div class="quant-form">
        <label class="quant-field"
          ><span>{{ t('quant.stock') }}</span
          ><StockSearchSelect v-model="stock"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.start') }}</span
          ><a-input type="date" v-model:value="start"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.end') }}</span
          ><a-input type="date" v-model:value="end"
        /></label>
      </div>
      <div class="quant-actions" style="margin-top: 12px">
        <a-button type="primary" :loading="loading" :disabled="!validRange" @click="load">{{
          t('quant.wyckoff.analyze')
        }}</a-button>
      </div>
    </section>
    <a-alert v-if="failed" type="error" :message="t('quant.wyckoff.failed')" show-icon />
    <template v-if="result">
      <section class="quant-panel">
        <header>
          <div>
            <h2>{{ result.coverage.name }} · {{ result.coverage.code }}</h2>
            <span class="quant-muted"
              >{{ result.coverage.firstDate ?? '—' }} – {{ result.coverage.lastDate ?? '—' }} ·
              {{ t('quant.spreadAnalysis.sessions', { count: result.coverage.sessions }) }}</span
            >
          </div>
          <a-tag color="blue">{{ t('quant.wyckoff.stages.' + result.stage) }}</a-tag>
        </header>
        <a-alert
          v-if="result.stage === 'insufficient'"
          type="warning"
          :message="t('quant.wyckoff.insufficient')"
          show-icon
        />
        <a-alert
          v-if="result.coverage.source === 'partial' || result.coverage.source === 'missing'"
          type="warning"
          :message="t('quant.spreadAnalysis.partialCoverage')"
          show-icon
        />
        <div class="quant-metrics">
          <div v-for="item in metrics" :key="item.key" class="quant-metric">
            <span>{{ t('quant.wyckoff.' + item.key) }}</span>
            <strong>{{ fmt(item.value) }}</strong>
          </div>
        </div>
        <p class="quant-muted">{{ t('quant.wyckoff.method') }}</p>
        <p class="quant-muted">
          {{
            t(
              result.adjustmentBasis === 'provider'
                ? 'quant.wyckoff.providerNote'
                : 'quant.wyckoff.forwardNote',
            )
          }}
          {{
            result.coverage.providers?.length
              ? t('quant.spreadAnalysis.providerDetail', { providers: result.coverage.providers.join(' / ') })
              : ''
          }}
        </p>
      </section>
      <section class="quant-panel">
        <header>
          <h2>{{ t('quant.wyckoff.chart') }}</h2>
        </header>
        <ResearchChart v-if="result.points.length" :options="options" :label="t('quant.wyckoff.chart')" />
        <a-empty v-else :description="t('quant.noData')" />
      </section>
      <section class="quant-panel">
        <header>
          <h2>{{ t('quant.wyckoff.eventsTitle') }}</h2>
          <a-button :disabled="!result.signals.length" @click="exportSignals">{{
            t('quant.export')
          }}</a-button>
        </header>
        <a-table
          :columns="columns"
          :data-source="[...result.signals].reverse()"
          row-key="date"
          size="small"
          :scroll="{ x: 'max-content' }"
          :pagination="{ pageSize: 12 }"
        >
          <template #bodyCell="{ column, record }">
            <span v-if="column.key === 'event'">{{ t('quant.wyckoff.events.' + record.event) }}</span>
            <span v-else-if="column.key !== 'date'">{{ fmt(record[column.key]) }}</span>
          </template>
        </a-table>
      </section>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { WyckoffResult } from '../../../shared/wyckoff'
import type { ResearchStock } from '../../../shared/research'
import { quantApi } from '../../api'
import ResearchChart from '../../components/ResearchChart.vue'
import { changeClass, formatPercent, formatPrice, signedPercent, withDailyChanges } from '../../composables/dailyCandles'
import { calculationTooltipContent, hoveredChartPoint, type ResearchTooltipFormatter } from '../../composables/researchCharts'
import StockSearchSelect from '../../components/StockSearchSelect.vue'
import { csv, fmt, today, yearsAgo } from './format'
const { t, locale } = useI18n()
const stock = ref<ResearchStock>(),
  start = ref(yearsAgo(1)),
  end = ref(today())
const result = ref<WyckoffResult>(),
  loading = ref(false),
  failed = ref(false)
let request: AbortController | undefined
const validRange = computed(
  () => stock.value && start.value && end.value && start.value <= end.value && end.value <= today(),
)
const metrics = computed(() => [
  { key: 'support', value: result.value?.support },
  { key: 'resistance', value: result.value?.resistance },
  { key: 'position', value: result.value?.position == null ? null : result.value.position * 100 },
  { key: 'priorReturn', value: result.value?.priorReturn },
  { key: 'rangeWidth', value: result.value?.rangeWidth },
  { key: 'volumeBalance', value: result.value?.volumeBalance },
  { key: 'volumeRatio', value: result.value?.volumeRatio },
])
const fields = ['date', 'event', 'price', 'volumeRatio', 'support', 'resistance'] as const
const columns = computed(() =>
  fields.map((key) => ({
    key,
    dataIndex: key,
    title: t('quant.wyckoff.' + (key === 'volumeRatio' ? 'eventVolumeRatio' : key)),
  })),
)
const upColor = '#bf374b'
const downColor = '#16836d'
const neutralColor = '#8591a3'
const changeColors = { positive: upColor, negative: downColor, '': neutralColor }
const options = computed(() => {
  const points = withDailyChanges(result.value?.points ?? []).map((point) => ({
    ...point,
    color: changeColors[changeClass(point.changePct ?? 0)],
  }))
  const dates = points.map((row) => row.date)
  const support = result.value?.support,
    resistance = result.value?.resistance
  const volumeFormat = new Intl.NumberFormat(locale.value)
  const tooltip: ResearchTooltipFormatter = (params) => {
    const point = hoveredChartPoint(points, params)
    if (!point) return ''
    const change = point.changePct === 0 ? formatPercent(0) : signedPercent(point.changePct)
    return calculationTooltipContent(point.date, [
      [t('marketWorkbench.open'), formatPrice(point.open)],
      [t('marketWorkbench.high'), formatPrice(point.high)],
      [t('marketWorkbench.low'), formatPrice(point.low)],
      [t('marketWorkbench.close'), formatPrice(point.close)],
      [t('marketWorkbench.change'), change, changeClass(point.changePct ?? 0)],
      [t('quant.wyckoff.volume'), volumeFormat.format(point.volume)],
    ])
  }
  return {
    legend: { top: 0 },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'cross' },
      renderMode: 'html',
      confine: true,
      className: 'wyckoff-tooltip',
      formatter: tooltip,
    },
    grid: [
      { top: 42, left: 15, right: 18, height: '62%', containLabel: true },
      { top: '76%', left: 15, right: 18, height: '15%', containLabel: true },
    ],
    xAxis: [
      { type: 'category', data: dates, axisLabel: { show: false } },
      { type: 'category', data: dates, gridIndex: 1, axisLabel: { show: false } },
    ],
    yAxis: [
      { type: 'value', scale: true },
      { type: 'value', gridIndex: 1 },
    ],
    dataZoom: [
      { type: 'inside', xAxisIndex: [0, 1] },
      { type: 'slider', xAxisIndex: [0, 1], height: 20 },
    ],
    series: [
      {
        name: t('quant.wyckoff.price'),
        type: 'candlestick',
        // ECharts large rendering mode ignores individual candlestick styles.
        large: false,
        itemStyle: { color: neutralColor },
        data: points.map((p) => ({
          value: [p.open, p.close, p.low, p.high],
          itemStyle: {
            color: p.color,
            color0: p.color,
            borderColor: p.color,
            borderColor0: p.color,
            borderColorDoji: p.color,
          },
        })),
        markLine: {
          symbol: 'none',
          data: [
            ...(support != null ? [{ name: t('quant.wyckoff.support'), yAxis: support }] : []),
            ...(resistance != null ? [{ name: t('quant.wyckoff.resistance'), yAxis: resistance }] : []),
          ],
        },
      },
      {
        name: t('quant.wyckoff.volume'),
        type: 'bar',
        xAxisIndex: 1,
        yAxisIndex: 1,
        itemStyle: { color: neutralColor },
        data: points.map((p) => ({
          value: p.volume,
          itemStyle: { color: p.color },
        })),
      },
    ],
  }
})
async function load() {
  if (!validRange.value || !stock.value) return
  request?.abort()
  const controller = new AbortController()
  request = controller
  loading.value = true
  failed.value = false
  try {
    const { data } = await quantApi.wyckoff(
      { code: stock.value.stockCode, start: start.value, end: end.value },
      controller.signal,
    )
    if (!controller.signal.aborted) result.value = data
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}
function exportSignals() {
  csv(
    'wyckoff-events',
    fields.map((key) => t('quant.wyckoff.' + (key === 'volumeRatio' ? 'eventVolumeRatio' : key))),
    (result.value?.signals ?? []).map((row) =>
      fields.map((key) => (key === 'event' ? t('quant.wyckoff.events.' + row.event) : row[key])),
    ),
  )
}
onBeforeUnmount(() => request?.abort())
</script>

<style scoped>
:global(.wyckoff-tooltip .positive) { color: var(--theme-red); }
:global(.wyckoff-tooltip .negative) { color: var(--theme-green); }
</style>
