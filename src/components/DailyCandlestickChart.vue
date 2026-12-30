<template>
  <div
    ref="chartRoot"
    class="kline-chart"
    :class="{'compact-chart': compact}"
    tabindex="0"
    role="application"
    :aria-label="label"
    @pointerdown="startPan"
    @pointermove="moveChart"
    @pointerup="endPan"
    @pointercancel="clearPointer"
    @pointerleave="leaveChart"
    @wheel="handleWheel"
    @keydown="handleKey"
  >
    <svg v-if="candles.length" viewBox="0 0 1000 500" preserveAspectRatio="none" aria-hidden="true">
      <g class="chart-grid">
        <line v-for="line in gridLines" :key="line" :x1="plotLeft" :y1="line" :x2="plotRight" :y2="line" />
      </g>
      <g v-for="line in chartModel.lines" :key="line.period" :class="`ma-line ma${line.period}`">
        <polyline :points="line.points" />
      </g>
      <g v-for="candle in candles" :key="candle.date" class="candle" :class="candle.direction">
        <line :x1="candle.x" :x2="candle.x" :y1="candle.highY" :y2="candle.lowY" />
        <rect :x="candle.x - candle.width / 2" :y="candle.bodyY" :width="candle.width" :height="candle.bodyHeight" />
      </g>
      <g class="volume-bars">
        <rect v-for="candle in candles" :key="candle.date" :class="[candle.direction, {'volume-active': candle === activeCandle}]"
              :x="candle.x - candle.width / 2" :y="470 - candle.volumeHeight" :width="candle.width" :height="candle.volumeHeight" />
      </g>
      <g v-if="activeCandle" class="crosshair">
        <line :x1="activeCandle.x" :x2="activeCandle.x" y1="24" y2="470" />
        <line :x1="plotLeft" :y1="activeCandle.closeY" :x2="plotRight" :y2="activeCandle.closeY" />
      </g>
    </svg>
    <div v-if="activeCandle" class="chart-tooltip" :class="{'tooltip-left': activeCandle.x > 500}"
         :style="{'--candle-position': `${activeCandle.x / 10}%`}">
      <strong>{{ activeCandle.date }}</strong>
      <span v-for="field in priceFields" :key="field">{{ t(`marketWorkbench.${field}`) }} {{ formatPrice(activeCandle[field]) }}</span>
      <span>{{ t('marketWorkbench.change') }} <strong :class="activeCandle.direction">{{ activeCandle.changePct === 0 ? formatPercent(0) : signedPercent(activeCandle.changePct) }}</strong></span>
      <span v-if="compact">{{ t('marketWorkbench.volume') }} {{ formatVolume(activeCandle.volume, volumeFormatter) }}</span>
      <span v-if="!compact">{{ t('marketWorkbench.amount') }} {{ formatQuoteAmount(activeCandle.amount, t('marketWorkbench.hundredMillion')) }}</span>
    </div>
    <div class="chart-legend">
      <span v-for="line in averages" :key="line.period" :class="`ma${line.period}`">
        MA{{ line.period }} {{ formatPrice(latestAverages ? latestAverages[`ma${line.period}`] : line.values.at(-1)) }}
      </span>
      <span v-if="compact" class="volume-legend" :title="formatVolume(legendVolume, volumeFormatter)">
        {{ t('marketWorkbench.volume') }} {{ formatVolume(legendVolume, compactVolumeFormatter) }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {changeClass, formatPercent, formatPrice, formatQuoteAmount, movingAverageSeries, signedPercent} from '../composables/dailyCandles'

const props = defineProps({
  bars: {type: Array, default: () => []},
  rangeStart: {type: Number, default: 0},
  rangeCount: {type: Number, default: 63},
  periods: {type: Array, default: () => [5, 20, 30, 60]},
  latestAverages: {type: Object, default: null},
  label: {type: String, default: ''},
  compact: {type: Boolean, default: false},
  zoomable: {type: Boolean, default: false},
  wheelRequiresFocus: {type: Boolean, default: false}
})
const emit = defineEmits(['update:rangeStart', 'zoom'])
const {t, locale} = useI18n()
const volumeFormatter = computed(() => new Intl.NumberFormat(locale.value))
const compactVolumeFormatter = computed(() => new Intl.NumberFormat(locale.value, {notation: 'compact', maximumFractionDigits: 2}))
const chartRoot = ref(null)
const activeIndex = ref(null)
let pan = null

const plotLeft = 52
const plotRight = 986
const plotWidth = plotRight - plotLeft
const gridLines = [25, 106, 187, 268, 350, 470]
const priceFields = ['open', 'high', 'low', 'close']
const averages = computed(() => props.periods.map(period => ({period, values: movingAverageSeries(props.bars, period)})))
const chartModel = computed(() => {
  const rows = props.bars.slice(props.rangeStart, props.rangeStart + props.rangeCount)
    .map((bar, index) => ({...bar, sourceIndex: props.rangeStart + index}))
    .filter(bar => priceFields.every(field => bar[field] != null && Number.isFinite(Number(bar[field]))))
  if (!rows.length) return {candles: [], lines: []}

  const visibleAverages = averages.value.flatMap(line => rows.map(row => line.values[row.sourceIndex])).filter(value => value != null)
  const min = Math.min(...rows.map(row => Number(row.low)), ...visibleAverages)
  const max = Math.max(...rows.map(row => Number(row.high)), ...visibleAverages)
  const priceSpan = max - min || Math.max(max * .02, 1)
  const y = price => 25 + (max - Number(price)) / priceSpan * 325
  const step = plotWidth / rows.length
  const x = index => plotLeft + step * (index + .5)
  const width = Math.max(1.4, Math.min(props.compact ? 12 : 8, step * .62))
  const volumeMax = Math.max(...rows.map(row => Number(row.volume) || 0), 1)

  const candles = rows.map((bar, index) => {
    const openY = y(bar.open)
    const closeY = y(bar.close)
    return {
      ...bar, x: x(index), width, closeY,
      highY: y(bar.high), lowY: y(bar.low),
      bodyY: Math.min(openY, closeY), bodyHeight: Math.max(1.4, Math.abs(closeY - openY)),
      direction: changeClass(bar.changePct ?? 0), volumeHeight: (Number(bar.volume) || 0) / volumeMax * 82
    }
  })
  const lines = averages.value.map(({period, values}) => ({
    period,
    points: rows.map((bar, index) => {
      const value = values[bar.sourceIndex]
      return value == null ? null : `${x(index)},${y(value)}`
    }).filter(Boolean).join(' ')
  }))
  return {candles, lines}
})
const candles = computed(() => chartModel.value.candles)
const activeCandle = computed(() => candles.value[activeIndex.value] ?? null)
const legendVolume = computed(() => (activeCandle.value ?? candles.value.at(-1))?.volume)

watch([() => props.bars, () => props.rangeCount], clearPointer)

function formatVolume(value, formatter) {
  return value == null ? '—' : formatter.format(value)
}

function highlightCandle(clientX, rect) {
  const plotX = ((clientX - rect.left) / rect.width * 1000 - plotLeft) / plotWidth
  activeIndex.value = Math.max(0, Math.min(candles.value.length - 1, Math.floor(plotX * candles.value.length)))
}

function startPan(event) {
  if (event.button !== 0 || !candles.value.length) return
  event.currentTarget.setPointerCapture?.(event.pointerId)
  pan = {x: event.clientX, start: props.rangeStart}
  highlightCandle(event.clientX, event.currentTarget.getBoundingClientRect())
}

function moveChart(event) {
  if (!candles.value.length) return
  const rect = chartRoot.value.getBoundingClientRect()
  highlightCandle(event.clientX, rect)
  if (!pan) return
  const moved = Math.round((pan.x - event.clientX) / rect.width * props.rangeCount)
  moveRange(pan.start + moved)
}

function endPan() {
  pan = null
}

function clearPointer() {
  endPan()
  activeIndex.value = null
}

function leaveChart(event) {
  if (event.pointerType !== 'touch') clearPointer()
}

function moveRange(start) {
  const maxStart = Math.max(0, props.bars.length - props.rangeCount)
  emit('update:rangeStart', Math.max(0, Math.min(start, maxStart)))
}

function handleWheel(event) {
  if (!props.zoomable || (props.wheelRequiresFocus && document.activeElement !== chartRoot.value)) return
  event.preventDefault()
  emit('zoom', Math.sign(event.deltaY))
}

function handleKey(event) {
  switch (event.key) {
    case 'ArrowLeft': moveRange(props.rangeStart - 5); break
    case 'ArrowRight': moveRange(props.rangeStart + 5); break
    case '+':
    case '=': if (!props.zoomable) return; emit('zoom', -1); break
    case '-': if (!props.zoomable) return; emit('zoom', 1); break
    default: return
  }
  event.preventDefault()
}
</script>

<style scoped>
.kline-chart { position: relative; height: clamp(204px, 26vw, 334px); margin-top: 7px; overflow: hidden; touch-action: pan-y; user-select: none; }
.compact-chart { display: grid; grid-template-rows: minmax(0, 1fr) auto; height: var(--index-chart-height, 190px); }
.kline-chart svg { display: block; width: 100%; height: 100%; }
.chart-grid line { stroke: var(--workspace-line); stroke-width: 1; vector-effect: non-scaling-stroke; }
.candle, .volume-bars rect { fill: #8591a3; stroke: #8591a3; }
.candle.positive, .volume-bars .positive { fill: var(--theme-red); stroke: var(--theme-red); }
.candle.negative, .volume-bars .negative { fill: var(--theme-green); stroke: var(--theme-green); }
.volume-bars rect { opacity: .38; }
.compact-chart .volume-bars rect { opacity: .52; }
.volume-bars .volume-active, .compact-chart .volume-bars .volume-active { opacity: .9; }
.ma-line polyline { fill: none; stroke: currentColor; stroke-width: 1.65; vector-effect: non-scaling-stroke; }
.ma5 { color: var(--theme-blue); }
.ma20 { color: var(--theme-amber); }
.ma30 { color: var(--theme-purple); }
.ma60 { color: var(--theme-green); }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }
.crosshair line { stroke: var(--workspace-muted); stroke-width: 1; stroke-dasharray: 3 4; opacity: .75; }
.chart-tooltip { position: absolute; top: 6px; left: var(--candle-position); z-index: 1; display: grid; gap: 2px; min-width: 106px; padding: 6px 8px; color: var(--workspace-ink); font-size: 11px; pointer-events: none; background: var(--workspace-surface); border: 1px solid var(--workspace-line); border-radius: 7px; box-shadow: var(--workspace-shadow); }
.tooltip-left { transform: translateX(-100%); }
.compact-chart .chart-tooltip { right: 6px; left: auto; transform: none; grid-template-columns: repeat(2, max-content); column-gap: 8px; }
.compact-chart .chart-tooltip.tooltip-left { right: auto; left: 6px; }
.compact-chart .chart-tooltip > strong { grid-column: 1 / -1; }
.chart-legend { position: absolute; inset: auto 0 0; display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 11px; font-variant-numeric: tabular-nums; }
.compact-chart .chart-legend { position: static; gap: 0 8px; }
.volume-legend { color: var(--workspace-muted); }
</style>
