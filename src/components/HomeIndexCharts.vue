<template>
  <aside class="index-charts" :aria-label="t('homeDesk.indexDailyCharts')" :aria-busy="loading">
    <article v-for="(chart, index) in charts" :key="chart.symbol" class="index-chart-card">
      <header class="index-chart-heading">
        <h2>{{ chart.name }}</h2>
        <small v-if="chart.latest">{{ chart.latest.date }}</small>
      </header>
      <DailyCandlestickChart
        v-if="chart.bars.length"
        class="index-chart-plot"
        v-model:range-start="rangeStarts[chart.symbol]"
        :bars="chart.bars"
        :range-count="visibleSessions"
        :periods="periods"
        :label="t('homeDesk.indexChartKeyboardHint', {name: chart.name})"
        compact
      />
      <div v-else class="index-chart-plot index-chart-placeholder">
        <a-skeleton v-if="loading" active :title="false" :paragraph="{rows: 3}" />
        <p v-else>{{ t('homeDesk.noIndexHistory') }}</p>
        <a-button v-if="index === 0 && !loading && !hasHistory" size="small" @click="loadHistory">
          {{ t('homeDesk.retryIndexHistory') }}
        </a-button>
      </div>
    </article>
  </aside>
</template>

<script setup lang="ts">
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {getMarketIndexHistory} from '../api'
import {loadIndexHistory} from '../composables/homeCache'
import {withDailyChanges} from '../composables/dailyCandles'
import DailyCandlestickChart from './DailyCandlestickChart.vue'

const indexNames = {
  sh000001: 'shanghaiIndex',
  sz399001: 'shenzhenIndex',
  sz399006: 'chinextIndex',
  sh000688: 'star50Index',
  sh000300: 'csi300Index'
}
const periods = [5, 20, 60]
const props = defineProps({
  visibleSessions: {type: Number, default: 63},
  closeDay: {type: String, default: ''}
})
const {t} = useI18n()
const history = ref({})
const rangeStarts = ref({})
const loading = ref(true)
const request = new AbortController()
const charts = computed(() => Object.entries(indexNames).map(([symbol, name]) => {
  const bars = history.value[symbol] ?? []
  return {symbol, name: t(`homeDesk.${name}`), bars, latest: bars.at(-1)}
}))
const hasHistory = computed(() => charts.value.some(chart => chart.bars.length))

watch([history, () => props.visibleSessions], ([histories, sessions]) => {
  rangeStarts.value = Object.fromEntries(
    Object.entries(histories).map(([symbol, rows]) => [symbol, Math.max(0, rows.length - sessions)])
  )
}, {flush: 'sync'})

async function loadHistory() {
  loading.value = true
  try {
    const data = await loadIndexHistory(props.closeDay, Object.keys(indexNames), async () => {
      const response = await getMarketIndexHistory(request.signal)
      request.signal.throwIfAborted()
      return response.data ?? {}
    })
    const entries = Object.entries(data)
      .filter(([symbol, rows]) => Object.hasOwn(indexNames, symbol) && Array.isArray(rows))
      .map(([symbol, rows]) => [symbol, withDailyChanges(rows)])
    history.value = Object.fromEntries(entries)
  } catch {
    history.value = {}
  } finally {
    loading.value = false
  }
}

onMounted(() => {
  if (props.closeDay !== null) loadHistory()
})
onBeforeUnmount(() => request.abort())
</script>

<style scoped>
.index-charts {
  --index-chart-height: clamp(176px, 13vw, 258px);
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 19rem), 1fr));
  gap: var(--workspace-gap);
}
.index-chart-card {
  min-width: 0;
  padding: var(--workspace-panel-padding);
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  box-shadow: var(--workspace-shadow);
}
.index-chart-heading { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; padding-bottom: 6px; border-bottom: 1px solid var(--workspace-line); }
.index-chart-heading h2 { margin: 0; font-size: .875rem; font-weight: 670; }
.index-chart-heading small { color: var(--workspace-muted); font-size: .72rem; white-space: nowrap; }
.index-chart-placeholder { display: grid; align-content: center; gap: 6px; min-height: var(--index-chart-height); margin-top: 7px; }
.index-chart-placeholder p { margin: 0; color: var(--workspace-muted); font-size: .75rem; }
.index-chart-placeholder > .ant-btn { justify-self: start; }

@container home (min-width: 76rem) {
  .index-charts {
    --index-chart-height: auto;
    contain: size;
    min-block-size: 44rem;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: repeat(5, minmax(0, 1fr));
  }
  .index-chart-card { display: flex; flex-direction: column; min-block-size: 0; }
  .index-chart-plot { flex: 1; min-block-size: 0; }
}
</style>
