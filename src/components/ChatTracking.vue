<template>
  <section class="tracking" :aria-label="t('chat.tracking')">
    <header>
      <strong>{{ t('chat.tracking') }}</strong>
      <a-button size="small" :loading="pending" @click="update(enabled ? 'stop' : 'start')">
        {{ t(enabled ? 'chat.pauseTracking' : 'chat.startTracking') }}
      </a-button>
      <a-button v-if="enabled" size="small" type="text" :disabled="pending" @click="update('refresh')">
        <ReloadOutlined />{{ t('chat.checkNow') }}
      </a-button>
    </header>
    <p>{{ t('chat.trackingInfo') }}</p>
    <p v-if="history[0]?.failed" role="alert">{{ history[0].checked }} · {{ t('chat.checkFailed') }}</p>
    <template v-if="current">
      <a-select
        v-if="checks.length > 1"
        v-model:value="selected"
        size="small"
        :aria-label="t('chat.checkHistory')"
        :options="checks.map((item, i) => ({ label: item.checked, value: i }))"
      />
      <span v-else>{{ current.checked }}</span>
      <ResearchComparisonTable
        v-if="current.metrics"
        :headers="[
          t('quant.stock'),
          t('chat.chartMetric'),
          t('chat.baseline'),
          t('chat.checkedValue'),
          t('quant.date'),
        ]"
        :label="t('chat.tracking')"
      >
        <tr v-for="(item, i) in current.metrics" :key="item.code + item.tool">
          <th scope="row">{{ item.name }}</th>
          <td>{{ metricName(item.key) }}</td>
          <td>{{ metricValue(item.tool, item.key, baseline.metrics?.[i]?.value) }}</td>
          <td>
            <strong>{{ metricValue(item.tool, item.key, item.value) }}</strong>
          </td>
          <td>{{ item.asOf }}</td>
        </tr>
      </ResearchComparisonTable>
      <div v-if="current.candidates">
        <p>
          {{
            t('chat.listChange', { from: baseline.asOf, to: current.asOf, count: current.candidates.length })
          }}
        </p>
        <p v-for="part in differences" :key="part.label">
          <strong>{{ part.label }} ({{ part.rows.length }})</strong>
          <RouterLink
            v-for="item in part.rows"
            :key="item.code"
            :to="{ name: 'MarketWorkbench', query: { stock: item.code } }"
            >{{ item.name }}</RouterLink
          >
        </p>
      </div>
    </template>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ReloadOutlined } from '@ant-design/icons-vue'
import type { ChatStock, ResearchCheck, ResearchTracking, TrackAction } from '../../shared/chat'
import { trackChatResearch } from '../api'
import { useChatMetrics } from '../composables/useChatMetrics'
import ResearchComparisonTable from './ResearchComparisonTable.vue'

const props = withDefaults(
  defineProps<{ id: number; baseline: ResearchCheck; tracking?: ResearchTracking }>(),
  {},
)
const emit = defineEmits<{ updated: [id: number, value: ResearchTracking] }>()
const { t, metricName, metricValue } = useChatMetrics()
const pending = ref(false)
const enabled = computed(() => props.tracking?.enabled)
const history = computed(() => props.tracking?.history ?? [])
const checks = computed(() => history.value.filter((item) => !item.failed))
const selected = ref(0)
const current = computed(() => checks.value[selected.value])
function difference(left: ChatStock[] = [], right: ChatStock[] = []) {
  const codes = new Set(right.map((row) => row.code))
  return left.filter((row) => !codes.has(row.code))
}
const differences = computed(() => [
  { label: t('chat.entered'), rows: difference(current.value?.candidates, props.baseline.candidates) },
  { label: t('chat.exited'), rows: difference(props.baseline.candidates, current.value?.candidates) },
])
async function update(action: TrackAction) {
  const id = props.id
  pending.value = true
  try {
    const { data } = await trackChatResearch(id, action)
    selected.value = 0
    emit('updated', id, data)
  } finally {
    pending.value = false
  }
}
</script>
<style scoped>
.tracking {
  margin-block: 10px;
  padding: 12px;
  border: 1px solid var(--workspace-line);
  background: var(--workspace-raised);
  border-radius: var(--workspace-radius);
  font-size: 0.83rem;
}
header {
  display: flex;
  align-items: center;
  gap: 6px;
  flex-wrap: wrap;
}
header strong {
  margin-right: auto;
}
p {
  margin-block: 7px;
  color: var(--workspace-muted);
  line-height: 1.65;
}
p[role='alert'] {
  color: var(--theme-amber);
}
a {
  margin-inline-start: 9px;
  color: var(--workspace-accent);
  display: inline-block;
}
</style>
