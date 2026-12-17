<template>
  <section class="log-panel" :aria-label="t('settingsHub.entries.logs.title')">
    <header class="log-header">
      <h2>{{ t('settingsHub.entries.logs.title') }}</h2>
      <a-button :loading="loading" @click="refresh">
        <template #icon><ReloadOutlined aria-hidden="true" /></template>{{ t('logs.refresh') }}
      </a-button>
    </header>

    <div class="toolbar">
      <a-segmented v-model:value="view" :options="viewOptions" />
      <div class="filters">
        <a-select v-model:value="period" :aria-label="t('logs.period')" :options="periodOptions" />
        <a-select v-model:value="level" :aria-label="t('logs.level')" :options="levelOptions" />
        <a-button type="link" @click="reset">{{ t('logs.reset') }}</a-button>
      </div>
    </div>
    <div v-if="period === 'custom'" class="custom-time">
      <label>{{ t('logs.start') }}<input v-model.lazy="start" type="datetime-local" /></label>
      <label>{{ t('logs.end') }}<input v-model.lazy="end" type="datetime-local" /></label>
    </div>

    <a-alert v-if="invalidTime" type="warning" show-icon :message="t('logs.invalidTime')" />
    <a-alert v-else-if="failed" type="error" show-icon :message="t('logs.failed')">
      <template #action
        ><a-button size="small" @click="refresh">{{ t('config.retry') }}</a-button></template
      >
    </a-alert>
    <template v-else>
      <p v-if="period === 'afterClose'" class="close-note">{{ t('logs.closeHint') }}</p>
      <a-spin :spinning="loading">
        <details v-if="view === 'external' && result.endpoints?.length" class="endpoints">
          <summary>
            {{ t('logs.breakdown', { count: result.total, endpoints: result.endpoints.length }) }}
          </summary>
          <div v-for="entry in result.endpoints" :key="entry.method + entry.path">
            <code>{{ entry.method }} {{ entry.path }}</code>
            <strong>{{ t('logs.calls', { count: entry.count }) }}</strong>
          </div>
        </details>
        <div class="log-list" :aria-busy="loading">
          <div class="log-line headings" aria-hidden="true">
            <span v-for="key in headings" :key="key">{{ t('logs.' + key) }}</span>
          </div>
          <article v-for="item in result.records" :key="item.id" class="log-line">
            <time :datetime="new Date(item.timestamp).toISOString()">
              <span>{{ formatTime(item.timestamp) }}</span>
              <small>{{ formatDate(item.timestamp) }}</small>
            </time>
            <span class="level" :class="item.level">{{ t('logs.' + item.level) }}</span>
            <div class="target">
              <strong v-if="item.task">{{ t('logs.tasks.' + item.task) }}</strong>
              <code v-else
                ><b>{{ item.method }}</b> {{ item.path === '/api/*' ? t('logs.unknown') : item.path }}</code
              >
              <p v-if="item.source">{{ t('logs.trigger', { source: triggerName(item.source) }) }}</p>
              <p v-if="item.message">{{ item.message }}</p>
            </div>
            <span class="status" :aria-label="t('logs.status')">{{ item.status ?? '—' }}</span>
            <span class="duration">{{
              item.durationMs == null ? '—' : t('logs.ms', { value: item.durationMs })
            }}</span>
          </article>
          <p v-if="!result.records.length" class="empty">
            {{ loading ? t('common.listLoading') : t('logs.noData') }}
          </p>
        </div>
      </a-spin>
      <footer>
        <span>{{ t('logs.total', { count: result.total }) }}</span>
        <a-pagination
          size="small"
          :current="page"
          :page-size="pageSize"
          :total="result.total"
          :show-size-changer="false"
          hide-on-single-page
          @change="load"
        />
      </footer>
    </template>
    <p class="note">{{ t('logs.retention', { count: logLimit.toLocaleString(locale) }) }}</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { ReloadOutlined } from '@ant-design/icons-vue'
import { getLogs } from '../api'
import {
  logLevels,
  logLimit,
  logViews,
  type LogLevel,
  type LogPage,
  type LogQuery,
  type LogView,
} from '../../shared/logs.ts'

const { t, locale } = useI18n()
const headings = ['time', 'level', 'target', 'status', 'duration']
type Period = 'hour' | 'day' | 'week' | 'afterClose' | 'allTime' | 'custom'
const { query } = useRoute()
const pageSize = 20
const page = ref(1)
const view = ref<LogView>(query.view === 'external' ? 'external' : 'requests')
const level = ref<LogLevel | 'allLevels'>('allLevels')
const period = ref<Period>(query.period === 'afterClose' ? 'afterClose' : 'allTime')
const start = ref('')
const end = ref('')
const loading = ref(false)
const failed = ref(false)
const result = ref<LogPage>({ records: [], total: 0, beforeId: 0 })
const triggerName = (source: string) => (source.startsWith('/') ? source : t('logs.tasks.' + source))
const option = (value: string) => ({ value, label: t('logs.' + value) })
const viewOptions = computed(() => logViews.map(option))
const levelOptions = computed(() =>
  ['allLevels', ...logLevels.filter((item) => view.value !== 'errors' || item !== 'info')].map(option),
)
const invalidTime = computed(
  () => period.value === 'custom' && !!start.value && !!end.value && start.value > end.value,
)

const dateFormat = new Intl.DateTimeFormat('sv-SE')
const timeFormat = new Intl.DateTimeFormat('en-GB', {
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
})
const formatDate = (ms: number) => dateFormat.format(ms)
const formatTime = (ms: number) => timeFormat.format(ms)
let pending: AbortController | undefined
let range: Pick<LogQuery, 'start' | 'end'> = {}

const shanghaiDate = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' })
const recent = (count: number) => () => ({ start: Date.now() - count * 3600000 })
const ranges: Record<Period, () => typeof range> = {
  allTime: () => ({}),
  afterClose: () => ({ start: Date.parse(shanghaiDate.format(Date.now()) + 'T15:00:00+08:00') }),
  hour: recent(1),
  day: recent(24),
  week: recent(168),
  custom: () => ({
    start: start.value ? Date.parse(start.value) : undefined,
    end: end.value ? Date.parse(end.value) + 59999 : undefined,
  }),
}

const periodOptions = computed(() => Object.keys(ranges).map(option))

async function load(nextPage: number) {
  pending?.abort()
  if (invalidTime.value) {
    loading.value = false
    return
  }
  const request = new AbortController()
  pending = request
  failed.value = false
  loading.value = true
  const query = {
    ...range,
    view: view.value,
    level: level.value === 'allLevels' ? undefined : level.value,
    page: nextPage,
    size: pageSize,
    beforeId: result.value.beforeId || undefined,
  }
  try {
    const response = await getLogs(query, request.signal)
    if (request.signal.aborted) return
    result.value = response.data
    page.value = nextPage
  } catch {
    if (!request.signal.aborted) failed.value = true
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}

function refresh() {
  range = ranges[period.value]()
  result.value.beforeId = 0
  void load(1)
}

function reset() {
  if (level.value === 'allLevels' && period.value === 'allTime' && !start.value && !end.value)
    return refresh()
  level.value = 'allLevels'
  period.value = 'allTime'
  start.value = ''
  end.value = ''
}

watch(view, () => {
  if (view.value === 'errors' && level.value === 'info') level.value = 'allLevels'
})
watch([view, level, period, start, end], refresh, { immediate: true })
onBeforeUnmount(() => pending?.abort())
</script>

<style scoped>
.log-panel {
  max-width: 64rem;
  margin-inline: auto;
  container-type: inline-size;
  color: var(--workspace-ink);
}

.log-header,
.toolbar,
footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}

h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 650;
}

.filters,
.custom-time {
  display: grid;
  gap: 8px;
  grid-template-columns: 9rem 8rem auto;
}

.filters .ant-btn {
  padding-inline: 4px;
}
.custom-time {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  margin-bottom: 16px;
}
.custom-time label {
  display: grid;
  gap: 5px;
}
.custom-time input {
  width: 100%;
  min-width: 0;
  font: inherit;
  color: var(--workspace-ink);
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-control-radius);
  padding: 6px 10px;
}

.close-note {
  color: var(--workspace-muted);
  font-size: 12px;
  margin: -6px 0 12px;
}
.endpoints {
  margin-bottom: 12px;
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  font-size: 13px;
}
.endpoints summary {
  padding: 10px 14px;
  cursor: pointer;
  color: var(--workspace-accent);
  font-weight: 550;
}
.endpoints div {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  border-top: 1px solid var(--workspace-line);
  padding: 8px 14px;
  font-variant-numeric: tabular-nums;
}
.endpoints code {
  overflow-wrap: anywhere;
  font-size: 12px;
}
.endpoints strong {
  white-space: nowrap;
}
.log-list {
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  background: var(--workspace-surface);
  overflow: hidden;
  font-size: 13px;
  font-variant-numeric: tabular-nums;
}
.log-line {
  display: grid;
  align-items: center;
  grid-template-columns: 6.1rem 3.6rem minmax(0, 1fr) 3.2rem 4.8rem;
  gap: 10px;
  padding: 11px 14px;
}
article {
  border-top: 1px solid var(--workspace-line);
}
.headings,
small,
.duration,
.target p,
footer,
.note,
.empty,
.custom-time label {
  color: var(--workspace-muted);
  font-size: 12px;
}
.headings {
  background: var(--workspace-raised);
  padding-block: 9px;
}
.headings span:nth-last-child(-n + 2),
.status,
.duration {
  text-align: right;
}
small {
  display: block;
}
.level {
  justify-self: start;
  padding: 2px 7px;
  border-radius: 6px;
  font-size: 12px;
  font-weight: 550;
}
.info {
  background: var(--theme-blue-surface);
  color: var(--theme-blue);
}
.warn {
  background: var(--theme-amber-surface);
  color: var(--theme-amber);
}
.error {
  background: var(--theme-red-surface);
  color: var(--theme-red);
}
.target {
  overflow-wrap: anywhere;
}
.target code {
  font-size: 12px;
}
.target b {
  color: var(--workspace-accent);
}
.target p {
  margin: 4px 0 0;
}
.empty {
  text-align: center;
  padding: 48px 12px;
  margin: 0;
}
footer {
  margin-top: 12px;
}
.note {
  margin: 0;
}

@container (max-width: 38rem) {
  .filters {
    grid-template-columns: 1fr 1fr auto;
    width: 100%;
  }
  .headings {
    display: none;
  }
  article:first-of-type {
    border-top: none;
  }
  .log-line:not(.headings) {
    grid-template-columns: 1fr auto auto auto;
    gap: 8px;
    padding: 12px;
  }
  .target {
    grid-column: 1 / -1;
    grid-row: 2;
  }
  .duration {
    min-width: 3rem;
  }
}
</style>
