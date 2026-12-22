<template>
  <div ref="root" class="research-chart" role="img" :aria-label="label"></div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from 'vue'
import { init, use, type EChartsCoreOption, type EChartsType } from 'echarts/core'
import { LineChart, BarChart, CandlestickChart, SankeyChart, PieChart, GaugeChart, RadarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, DataZoomComponent, MarkLineComponent, LegendComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'
import { useTheme } from '../composables/useTheme'

use([CanvasRenderer, LineChart, BarChart, CandlestickChart, SankeyChart, PieChart, GaugeChart, RadarChart, GridComponent, TooltipComponent, DataZoomComponent, MarkLineComponent, LegendComponent])
const props = withDefaults(defineProps<{ options?: EChartsCoreOption; label?: string }>(), { options: () => ({}), label: '' })
const root = ref<HTMLDivElement>()
const { isDark } = useTheme()
let chart: EChartsType | undefined
let resize: ResizeObserver | undefined

function render() {
  if (!chart) return
  const styles = getComputedStyle(document.documentElement)
  chart.setOption({
    animationDuration: 280,
    animation: !matchMedia('(prefers-reduced-motion: reduce)').matches,
    textStyle: { color: styles.getPropertyValue('--workspace-ink').trim(), fontFamily: styles.getPropertyValue('--workspace-font').trim() },
    ...props.options,
    tooltip: { renderMode: 'richText', ...props.options.tooltip },
  }, true)
}
function create() {
  if (!root.value) return
  chart?.dispose()
  chart = init(root.value, isDark.value ? 'dark' : undefined)
  render()
}
onMounted(() => {
  create()
  if (!root.value) return
  resize = new ResizeObserver(() => chart?.resize())
  resize.observe(root.value)
})
watch(isDark, create, { flush: 'post' })
watch(() => props.options, render, { flush: 'post' })
onUnmounted(() => { resize?.disconnect(); chart?.dispose() })
</script>

<style scoped>
.research-chart { height: clamp(260px, 36vw, 430px); min-width: 0; }
</style>
