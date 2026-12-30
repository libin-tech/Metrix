<template>
  <div class="candles">
    <div class="controls">
      <span>{{ bars[start]?.date }} – {{ bars[start + count - 1]?.date }}</span>
      <div>
        <a-button size="small" :disabled="count <= minimum" :aria-label="t('chat.zoomIn')" @click="zoom(-1)"><PlusOutlined /></a-button>
        <a-button size="small" :disabled="count >= bars.length" :aria-label="t('chat.zoomOut')" @click="zoom(1)"><MinusOutlined /></a-button>
        <a-button size="small" type="text" @click="reset">{{ t('chat.reset') }}</a-button>
      </div>
    </div>
    <DailyCandlestickChart v-model:range-start="start" :bars="bars" :range-count="count" compact
      :periods="[5, 20, 60]" :label="t('marketWorkbench.chartKeyboardHint')" zoomable wheel-requires-focus @zoom="zoom" />
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { PlusOutlined, MinusOutlined } from '@ant-design/icons-vue'
import type { ChatDataset } from '../../shared/chat'
import { candleBars } from '../composables/chatCharts'
import DailyCandlestickChart from './DailyCandlestickChart.vue'

const props = withDefaults(defineProps<{ chart: ChatDataset }>(), {})
const { t } = useI18n()
const bars = computed(() => candleBars(props.chart))
const minimum = computed(() => Math.min(5, bars.value.length))
const start = ref(0)
const count = ref(0)
function reset() {
  start.value = Math.max(0, props.chart.dates.indexOf(props.chart.from ?? ''))
  count.value = bars.value.length - start.value
}
function zoom(direction: number) {
  const right = start.value + count.value
  count.value = Math.min(bars.value.length, Math.max(minimum.value, Math.round(count.value * (direction > 0 ? 1.5 : .67))))
  start.value = Math.max(0, right - count.value)
}
watch(bars, reset, { immediate: true })
</script>

<style scoped>
.candles { --index-chart-height: 220px; }
.controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 4px; color: var(--workspace-muted); font-size: .78rem; }
.controls > div { display: flex; gap: 4px; }
</style>
