<template>
  <section class="intraday-panel" :aria-label="t('marketWorkbench.intraday')" :aria-busy="loading">
    <div class="intraday-meta">
      <span>{{ snapshot?.date }} · {{ t('marketWorkbench.intradaySource') }}</span>
      <a-button size="small" :loading="loading" @click="loadData">{{ t('marketWorkbench.refresh') }}</a-button>
    </div>
    <p v-if="error" class="intraday-state" role="alert">{{ t('marketWorkbench.intradayFailed') }}</p>
    <p v-else-if="loading && !snapshot" class="intraday-state">{{ t('marketWorkbench.intradayLoading') }}</p>
    <p v-else-if="!snapshot?.points?.length" class="intraday-state">{{ t('marketWorkbench.intradayEmpty') }}</p>
    <div v-show="snapshot?.points?.length && !error" ref="chartRoot" class="intraday-chart" />
    <small>{{ t('marketWorkbench.intradayHint') }}<template v-if="snapshot?.dataTime"> · {{ t('marketWorkbench.updatedAt') }} {{ snapshot.dataTime }}</template></small>
  </section>
</template>

<script setup lang="ts">
import {nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import * as echarts from 'echarts/core'
import type {CustomSeriesRenderItem} from 'echarts'
import {CustomChart, BarChart, LineChart} from 'echarts/charts'
import {GridComponent, TooltipComponent, AxisPointerComponent, MarkLineComponent} from 'echarts/components'
import {CanvasRenderer} from 'echarts/renderers'
import {getMarketWorkbenchIntraday} from '../api'
import {buildIntradaySeries, intradayPriceScale, intradayPriceSegments} from '../composables/intradayChart'
import {changeClass, formatPercent, formatPrice, priceChangePct, signedPercent} from '../composables/dailyCandles'
import {calculationTooltipContent, hoveredChartPoint, type ResearchTooltipFormatter} from '../composables/researchCharts'
import {useTheme} from '../composables/useTheme'

echarts.use([CustomChart, BarChart, LineChart, GridComponent, TooltipComponent, AxisPointerComponent, MarkLineComponent, CanvasRenderer])

const props = defineProps({thscode: {type: String, default: ''}})
const {t, locale} = useI18n()
const {isDark} = useTheme()
const chartRoot = ref(null)
const snapshot = ref(null)
const loading = ref(false)
const error = ref(false)
let chart
let observer
let timer
let requestId = 0

const renderChart = async () => {
  await nextTick()
  if (!chartRoot.value || !snapshot.value?.points?.length || error.value) return
  chart ||= echarts.init(chartRoot.value)
  const prevClose = snapshot.value.prevClose
  const rows = buildIntradaySeries(snapshot.value.points, prevClose)
  const priceScale = intradayPriceScale(rows.flatMap(row => [row.price, row.averagePrice]), prevClose)
  const right = priceScale ? 72 : 20
  const styles = getComputedStyle(chartRoot.value)
  const color = (key, fallback) => styles.getPropertyValue(key).trim() || fallback
  const changeColors = {positive: color('--theme-red', '#c64652'), negative: color('--theme-green', '#087043'), '': '#8591a3'}
  const averageColor = isDark.value ? '#f5c84c' : '#b88700'
  const averageLabel = t(snapshot.value.averagePriceBasis === 'estimated' ? 'marketWorkbench.estimatedAveragePrice' : 'marketWorkbench.averagePrice')
  const text = color('--theme-muted', '#7b8aa0')
  const line = color('--theme-line', '#e1e7f0')
  const axisChange = (price: number) => Number(priceChangePct(price, prevClose)?.toFixed(2) ?? 0)
  const changeLabel = (price: number) => {
    const change = axisChange(price)
    return change === 0 ? formatPercent(0) : signedPercent(change)
  }
  const changeAxis = priceScale ? [{
    ...priceScale, type: 'value', scale: true, gridIndex: 0, position: 'right',
    name: t('marketWorkbench.change'), nameTextStyle: {color: text},
    axisLabel: {formatter: changeLabel, color: (price: number) => {
      const direction = changeClass(axisChange(price))
      return direction ? changeColors[direction] : text
    }},
    axisPointer: {label: {formatter: ({value}: {value: number}) => changeLabel(value)}},
    splitLine: {show: false},
  }] : []
  const renderPrice: CustomSeriesRenderItem = ({dataIndex}, api) => {
    const previous = rows[dataIndex - 1]
    const current = rows[dataIndex]
    if (previous?.price == null || current?.price == null) return
    const from = api.coord([dataIndex - 1, previous.price])
    const to = api.coord([dataIndex, current.price])
    const x = (fraction: number) => from[0] + (to[0] - from[0]) * fraction
    const y = (fraction: number) => from[1] + (to[1] - from[1]) * fraction
    return {
      type: 'group',
      $mergeChildren: false,
      children: intradayPriceSegments(previous.changePct, current.changePct).map(segment => ({
        type: 'line' as const,
        shape: {x1: x(segment.start), y1: y(segment.start), x2: x(segment.end), y2: y(segment.end)},
        style: {stroke: changeColors[segment.direction], lineWidth: 2, lineCap: 'round' as const},
      })),
    }
  }
  const volumeFormat = new Intl.NumberFormat(locale.value, {maximumFractionDigits: 4})
  const tooltip: ResearchTooltipFormatter = params => {
    const row = hoveredChartPoint(rows, params)
    if (!row) return ''
    const change = row.changePct === 0 ? formatPercent(0) : signedPercent(row.changePct)
    return calculationTooltipContent(row.time, [
      [t('marketWorkbench.latestPrice'), formatPrice(row.price)],
      [t('marketWorkbench.change'), change, changeClass(row.changePct ?? 0)],
      [averageLabel, formatPrice(row.averagePrice)],
      [t('marketWorkbench.minuteVolume'), row.volume == null ? '—' : volumeFormat.format(row.volume / 10000)],
    ])
  }
  const axis = gridIndex => ({type: 'category', gridIndex, data: rows.map(row => row.time), boundaryGap: true,
    axisLabel: {color: text, interval: index => [0, 60, 120, 121, 181, 241].includes(index), hideOverlap: true},
    axisLine: {lineStyle: {color: line}}, axisTick: {show: false}})
  chart.setOption({
    animation: false,
    tooltip: {
      trigger: 'axis', axisPointer: {type: 'cross'}, confine: true,
      renderMode: 'html', className: 'intraday-tooltip', formatter: tooltip,
      backgroundColor: color('--workspace-surface'), borderColor: line,
      textStyle: {color: color('--workspace-ink')}
    },
    axisPointer: {link: [{xAxisIndex: 'all'}]},
    grid: [{left: 68, right, top: 30, height: '54%'}, {left: 68, right, top: '73%', bottom: 28}],
    xAxis: [axis(0), axis(1)],
    yAxis: [
      {type: 'value', scale: true, ...priceScale, name: t('marketWorkbench.latestPrice'), axisLabel: {color: text, formatter: formatPrice}, nameTextStyle: {color: text}, splitLine: {lineStyle: {color: line}}},
      {type: 'value', gridIndex: 1, name: t('marketWorkbench.minuteVolume'), axisLabel: {color: text}, nameTextStyle: {color: text}, splitLine: {show: false}},
      ...changeAxis,
    ],
    series: [
      {name: t('marketWorkbench.latestPrice'), type: 'custom', coordinateSystem: 'cartesian2d', clip: true,
        encode: {x: 0, y: 1, tooltip: 1}, renderItem: renderPrice,
        markLine: priceScale ? {
          silent: true, symbol: 'none', precision: -1,
          lineStyle: {color: changeColors[''], type: 'dashed', width: 1},
          label: {color: text, position: 'insideEndTop', formatter: t('marketWorkbench.prevClose') + ' ' + formatPrice(prevClose)},
          data: [{yAxis: prevClose}],
        } : undefined,
        data: rows.map((row, index) => ({value: [index, row.price], itemStyle: {color: changeColors[changeClass(row.changePct ?? 0)]}}))},
      {name: t('marketWorkbench.minuteVolume'), type: 'bar', xAxisIndex: 1, yAxisIndex: 1, barMaxWidth: 5,
        data: rows.map(row => ({value: row.volume == null ? null : row.volume / 10000,
          itemStyle: {color: changeColors[changeClass(row.volumeChangePct ?? 0)]}}))},
      {name: averageLabel, type: 'line', xAxisIndex: 0, yAxisIndex: 0,
        data: rows.map(row => row.averagePrice), showSymbol: false, connectNulls: false,
        itemStyle: {color: averageColor}, lineStyle: {color: averageColor, width: 1.5}}
    ]
  }, true)
  chart.resize()
}

const loadData = async () => {
  const current = ++requestId
  if (!props.thscode) return
  loading.value = true
  error.value = false
  try {
    const response = await getMarketWorkbenchIntraday(props.thscode)
    if (current !== requestId) return
    snapshot.value = response.data
    await renderChart()
  } catch {
    if (current !== requestId) return
    error.value = true
  } finally {
    if (current === requestId) loading.value = false
  }
}

watch(() => props.thscode, () => { snapshot.value = null; loadData() }, {immediate: true})
watch([locale, isDark], renderChart)
onMounted(() => {
  observer = new ResizeObserver(() => chart?.resize())
  observer.observe(chartRoot.value)
  timer = setInterval(() => {
    if (!document.hidden && !loading.value) loadData()
  }, 60000)
})
onBeforeUnmount(() => { requestId++; clearInterval(timer); observer?.disconnect(); chart?.dispose() })
</script>

<style scoped>
.intraday-panel { margin-top: 12px; }
.intraday-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.intraday-meta span, small { color: var(--theme-muted, #7b8aa0); font-size: 11px; }
.intraday-chart { height: 350px; width: 100%; }
.intraday-state { display: grid; place-items: center; height: 310px; color: var(--theme-muted, #7b8aa0); }
:global(.intraday-tooltip .positive) { color: var(--theme-red); }
:global(.intraday-tooltip .negative) { color: var(--theme-green); }
@media (max-width: 680px) { .intraday-chart { height: 310px; } }
</style>
