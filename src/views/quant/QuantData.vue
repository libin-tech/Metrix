<template>
  <div class="quant-stack">
    <header class="workspace-page-header">
      <h1 class="workspace-title">{{ t('quant.dataManagement') }}</h1>
      <a-button @click="refresh()">{{ t('quant.refresh') }}</a-button>
    </header>
    <a-alert
      v-if="status"
      :message="t(status?.configured ? 'quant.configured' : 'quant.unconfigured')"
      :type="status?.configured ? 'success' : 'warning'"
      show-icon
    />
    <section v-if="dailySync" class="quant-panel">
      <a-descriptions size="small" layout="vertical" :column="{ xs: 1, sm: 2 }">
        <a-descriptions-item :label="t('quant.nextAutoSync')">
          {{
            dailySync.nextAt
              ? t(dailySync.estimated ? 'quant.autoSyncEstimatedTime' : 'quant.autoSyncTime', { time: dailySync.nextAt })
              : '—'
          }}
        </a-descriptions-item>
        <a-descriptions-item :label="t('quant.autoSyncStatus')">
          {{ t('quant.autoSyncState.' + dailySync.state) }}
        </a-descriptions-item>
      </a-descriptions>
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.coverage') }}</h2>
      </header>
      <a-table
        :data-source="datasets"
        :columns="columns"
        row-key="kind"
        :pagination="false"
        size="small"
        :loading="loading"
      />
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.sync') }}</h2>
      </header>
      <p class="quant-muted">{{ t('quant.syncNote') }}</p>
      <div class="quant-form">
        <label class="quant-field"
          ><span>{{ t('quant.start') }}</span
          ><a-input v-model:value="form.start" type="date"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.end') }}</span
          ><a-input v-model:value="form.end" type="date"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.stockPool') }}</span
          ><a-input v-model:value="codes" :placeholder="t('quant.codeList')"
        /></label>
      </div>
      <a-checkbox-group v-model:value="form.kinds" :options="kindOptions" style="margin: 14px 0" />
      <div class="quant-actions">
        <a-button type="primary" :loading="submitting" :disabled="!form.kinds.length" @click="submit">{{
          t('quant.sync')
        }}</a-button>
      </div>
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.history') }}</h2>
      </header>
      <a-table
        :data-source="status?.tasks ?? []"
        :columns="taskColumns"
        row-key="id"
        size="small"
        :pagination="{ pageSize: 10 }"
        :scroll="{ x: 650 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'range'"
            >{{ record.params?.start }} – {{ record.params?.end }}</template
          >
          <template v-if="column.key === 'status'"
            ><a-tag
              :color="
                record.status === 'completed'
                  ? 'green'
                  : record.status === 'failed'
                    ? 'red'
                    : record.status === 'running'
                      ? 'blue'
                      : undefined
              "
              >{{ t('quant.state.' + record.status) }}</a-tag
            ><small v-if="record.stage && record.status === 'running'" class="quant-muted">{{
              t('quant.' + (record.stage === 'holders' ? 'ownerData' : record.stage))
            }}</small><div v-if="record.retryAt" class="quant-muted"><small>{{ t('quant.nextSourceRetry') }} {{ retryTime(record.retryAt) }}</small></div></template
          >
          <a-progress
            v-if="column.key === 'progress'"
            :percent="record.total ? Math.round((record.progress / record.total) * 100) : 0"
            size="small"
          />
          <div v-if="column.key === 'actions'" class="quant-actions">
            <a-button size="small" @click="details(record.id)">{{ t('quant.detail') }}</a-button>
            <a-button v-if="active(record) || record.retryAt" size="small" @click="action(record.id, 'cancel')">{{
              t('quant.cancel')
            }}</a-button>
            <template v-else
              ><a-button size="small" @click="action(record.id, 'retry')">{{ t('quant.retry') }}</a-button
              ><a-popconfirm :title="t('quant.delete') + '?'" @confirm="action(record.id, 'delete')"
                ><a-button danger size="small">{{ t('quant.delete') }}</a-button></a-popconfirm
              ></template
            >
          </div>
        </template>
      </a-table>
    </section>
    <a-modal v-model:open="detailOpen" :title="t('quant.detail')" :footer="null" width="760px">
      <a-descriptions v-if="taskDetail" size="small" bordered :column="2">
        <a-descriptions-item :label="t('quant.task')">{{ taskDetail.id }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.status')">{{
          t('quant.state.' + taskDetail.status)
        }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.dataKind')" :span="2">{{
          taskKinds(taskDetail.params?.kinds)
        }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.start')">{{ taskDetail.params?.start }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.end')">{{ taskDetail.params?.end }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.stockPool')" :span="2">{{
          taskDetail.params?.codes?.join('、') || t('quant.allMarket')
        }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.progress')"
          >{{ taskDetail.progress ?? 0 }} / {{ taskDetail.total ?? 0 }}</a-descriptions-item
        >
        <a-descriptions-item :label="t('quant.stocks')">{{
          taskDetail.result?.stocks ?? '—'
        }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.createdAt')">{{ taskDetail.createTime }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.updatedAt')">{{ taskDetail.updateTime }}</a-descriptions-item>
        <a-descriptions-item v-if="taskDetail.retryAt" :label="t('quant.nextSourceRetry')">{{ retryTime(taskDetail.retryAt) }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.errorCount')">{{
          taskDetail.result?.errors?.length ?? 0
        }}</a-descriptions-item>
        <a-descriptions-item :label="t('quant.stage')">{{
          taskDetail.stage ? taskKinds([taskDetail.stage]) : '—'
        }}</a-descriptions-item>
      </a-descriptions>
      <a-alert
        v-if="taskDetail?.error"
        type="error"
        :message="taskDetail.error"
        show-icon
        style="margin-top: 12px"
      />
      <a-alert
        v-else-if="taskDetail?.status === 'completed' && !taskDetail.result?.errors?.length"
        type="success"
        :message="t('quant.syncCompleted')"
        show-icon
        style="margin-top: 12px"
      />
      <a-table
        v-if="taskDetail?.result?.errors?.length"
        :data-source="taskDetail?.result?.errors ?? []"
        :columns="errorColumns"
        :row-key="(row) => [row.code, row.kind, row.message].join(':')"
        size="small"
        style="margin-top: 12px"
      />
    </a-modal>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DailySyncStatus } from '../../../shared/quant'
import { quantApi } from '../../api'
import { today, yearsAgo, stockCodes } from './format'
const { t } = useI18n()
const status = ref<any>(),
  loading = ref(false),
  submitting = ref(false),
  codes = ref(''),
  detailOpen = ref(false),
  taskDetail = ref<any>()
const dailySync = computed<DailySyncStatus | undefined>(() => status.value?.dailySync)
const form = reactive({
  start: yearsAgo(5),
  end: today(),
  kinds: ['daily', 'financial', 'holders', 'metadata'],
})
const labels = {
  daily: 'daily',
  minutes: 'minutes',
  historical_minutes: 'historicalMinutesData',
  fundamentals: 'financial',
  cashflows: 'cashflowData',
  capital_history: 'capitalHistoryData',
  owners: 'ownerData',
  owner_counts: 'holderCountData',
  classifications: 'metadata',
  historical_industries: 'csrcIndustry',
  stock_name_intervals: 'nameHistoryData',
  valuations: 'valuationData',
  corporate_actions: 'corporateActionData',
  benchmarks: 'benchmark',
}
const datasets = computed(() =>
  Object.entries(status.value?.data ?? {}).map(([kind, data]) => ({
    kind: t('quant.' + labels[kind]),
    ...(data as object),
  })),
)
const kindOptions = computed(() =>
  ['daily', 'financial', 'holders', 'minutes', 'metadata'].map((value) => ({
    value,
    label: t('quant.' + (value === 'holders' ? 'ownerData' : value)),
  })),
)
const columns = computed(() => [
  { title: t('quant.dataKind'), dataIndex: 'kind' },
  { title: t('quant.records'), dataIndex: 'count' },
  { title: t('quant.stocks'), dataIndex: 'stocks' },
  { title: t('quant.from'), dataIndex: 'start' },
  { title: t('quant.to'), dataIndex: 'finish' },
])
const taskColumns = computed(() => [
  { title: t('quant.date'), dataIndex: 'createTime' },
  { title: t('quant.params'), key: 'range' },
  { title: t('quant.status'), key: 'status' },
  { title: t('quant.progress'), key: 'progress', width: 130 },
  { title: t('quant.operations'), key: 'actions' },
])
const errorColumns = computed(() => [
  { title: t('quant.code'), dataIndex: 'code' },
  { title: t('quant.dataKind'), dataIndex: 'kind' },
  { title: t('quant.error'), dataIndex: 'message' },
])
const taskKinds = (kinds: string[] = []) =>
  kinds
    .map((kind) => {
      const label = 'quant.' + (kind === 'holders' ? 'ownerData' : kind)
      return t(label) === label ? kind : t(label)
    })
    .join('、')
const active = (row: any) => ['running', 'queued'].includes(row.status)
const retryTime = (ms: number) => t('quant.autoSyncTime', {
  time: new Date(ms + 8 * 3600000).toISOString().slice(0, 19).replace('T', ' '),
})
let lastRefresh = 0
async function refresh(silent = false) {
  if (loading.value) return
  loading.value = true
  lastRefresh = Date.now()
  try {
    status.value = (await quantApi.status(silent)).data
  } finally {
    loading.value = false
  }
}
async function submit() {
  submitting.value = true
  try {
    await quantApi.sync({ ...form, codes: stockCodes(codes.value) })
    await refresh()
  } finally {
    submitting.value = false
  }
}
async function action(id: number, operation: 'retry' | 'cancel' | 'delete') {
  await quantApi.taskAction('sync', id, operation)
  await refresh()
}
async function details(id: number) {
  taskDetail.value = (await quantApi.task('sync', id)).data
  detailOpen.value = true
}
let timer: ReturnType<typeof setInterval>
onMounted(() => {
  void refresh().catch(() => undefined)
  timer = setInterval(() => {
    if (status.value?.tasks?.some(active) || Date.now() - lastRefresh >= 15_000)
      void refresh(true).catch(() => undefined)
  }, 2500)
})
onUnmounted(() => clearInterval(timer))
</script>
<style src="./quant.css"></style>
