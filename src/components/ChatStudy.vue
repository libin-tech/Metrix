<template>
  <section class="lab">
    <header>
      <strong>{{ t('study.title') }}</strong>
      <a-button size="small" :disabled="disabled || active" @click="prepare">{{
        t('study.prepare')
      }}</a-button>
    </header>
    <div v-for="job in owned" :key="job.id" class="job">
      <RouterLink :to="{ path: '/quant/backtest', query: { task: job.id } }"
        >#{{ job.id }} · {{ job.params.variant || job.params.strategy.name }}</RouterLink
      >
      <span>{{ t('quant.state.' + job.status) }} {{ job.error }}</span>
      <a-button v-if="running(job)" size="small" @click="cancel(job)">{{ t('quant.cancel') }}</a-button>
      <a-progress
        v-if="running(job)"
        :percent="job.total ? Math.floor(((job.progress || 0) * 100) / job.total) : 0"
        size="small"
      />
    </div>
    <div class="actions">
      <a-select
        mode="multiple"
        v-model:value="ids"
        :options="available"
        :placeholder="t('study.pick')"
        :aria-label="t('study.pick')"
        :max-tag-count="2"
        show-search
        option-filter-prop="label"
      />
      <a-button
        size="small"
        :loading="loading"
        :disabled="!ids.length || ids.length > 8"
        @click="read(ids)"
        >{{ t(ids.length > 1 ? 'quant.compare' : 'study.inspect') }}</a-button
      >
    </div>
    <template v-if="runs.length">
      <p v-if="mismatch">{{ t('study.mismatch') }}</p>
      <ResearchChart :options="chart" :label="t('quant.compare')" />
      <ResearchComparisonTable :headers="[t('study.metric'), ...runs.map(title)]" :label="t('quant.compare')">
        <tr>
          <th>{{ t('quant.backtestRange') }}</th>
          <td v-for="r in runs" :key="r.id">{{ r.result.coverage.start }} – {{ r.result.coverage.end }}</td>
        </tr>
        <tr>
          <th>{{ t('quant.benchmark') }}</th>
          <td v-for="r in runs" :key="r.id">{{ r.params.benchmark }}</td>
        </tr>
        <tr v-for="key in metricKeys" :key="key">
          <th>{{ t('quant.' + key) }}</th>
          <td v-for="r in runs" :key="r.id">{{ formatMetric(key, r.result.metrics[key]) }}</td>
        </tr>
        <tr>
          <th>{{ t('study.gaps') }}</th>
          <td v-for="r in runs" :key="r.id">{{ r.result.missingDates.length }}</td>
        </tr>
      </ResearchComparisonTable>
      <div v-if="detail" class="actions">
        <a-select
          v-model:value="current"
          :aria-label="t('study.inspect')"
          :options="runs.map((r) => ({ label: title(r), value: r.id }))"
        />
        <a-button
          v-if="runs.length > 1"
          size="small"
          :disabled="disabled"
          @click="emit('draft', comparisonDraft(runs, t))"
          >{{ t('study.explain') }}</a-button
        >
        <a-button size="small" :disabled="disabled" @click="emit('draft', resultDraft(detail, t))">{{
          t('chat.reviewResult')
        }}</a-button>
      </div>
      <BacktestDiagnosis v-if="detail" :key="detail.id" :detail="detail" />
    </template>
    <a-modal
      v-model:open="open"
      width="900px"
      :mask-closable="false"
      :title="t('study.prepare')"
      :confirm-loading="submitting"
      :ok-text="t('study.confirm', { count: preview.length })"
      :ok-button-props="{ disabled: !preview.length || disabled || active }"
      @ok="launch"
      destroy-on-close
    >
      <div class="settings">
        <a-select
          v-model:value="source"
          :options="sources"
          :aria-label="t('quant.strategyName')"
          :placeholder="t('quant.strategyName')"
          show-search
          option-filter-prop="label"
          @change="choose"
        />
        <a-select v-model:value="kind" :aria-label="t('study.variable')" :options="kinds" />
      </div>
      <template v-if="form">
        <p v-for="line in rules" :key="line">{{ line }}</p>
        <BacktestFields :form="form" />
        <div class="settings">
          <a-select
            v-if="kind === 'threshold'"
            v-model:value="index"
            :options="thresholdOptions"
            :aria-label="t('study.threshold')"
          />
          <label v-if="kind === 'split'"
            >{{ t('study.splitDate') }}<a-input v-model:value="split" type="date"
          /></label>
          <label v-else-if="kind !== 'review'"
            >{{ t('study.values') }}<a-input v-model:value="values" placeholder="5, 10, 20"
          /></label>
        </div>
        <p v-if="kind === 'split'">{{ t('study.splitNote') }}</p>
        <p v-if="!preview.length" role="alert">{{ t('study.invalid') }}</p>
        <ol>
          <li v-for="r in preview" :key="r.label">
            {{ r.label }} · {{ r.params.start }} – {{ r.params.end }} · {{ t('quant.holdingDays') }}
            {{ r.params.holdingDays }} · {{ t('quant.rebalanceDays') }} {{ r.params.rebalanceDays }}
          </li>
        </ol>
        <p>{{ t('study.confirmNote', { count: preview.length }) }}</p>
      </template>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ChatStudy } from '../../shared/chat'
import type { BacktestParams, StrategyDefinition } from '../../shared/quant'
import { quantApi } from '../api'
import { comparisonSeries, thresholds, variants, type CompletedRun } from '../composables/backtestStudy'
import {
  comparisonDraft,
  formatMetric,
  metricKeys,
  resultDraft,
  strategyFacts,
} from '../composables/chatQuant'
import { running, type ChatJob } from '../composables/useChatBacktests'
import type { ChatDraft } from '../composables/chatResearch'
import { defaultBacktest } from '../views/quant/format'
import BacktestFields from './BacktestFields.vue'
import BacktestDiagnosis from './BacktestDiagnosis.vue'
import ResearchChart from './ResearchChart.vue'
import ResearchComparisonTable from './ResearchComparisonTable.vue'
const props = withDefaults(
  defineProps<{ study: ChatStudy; revision: string; jobs: ChatJob[]; disabled?: boolean }>(),
  { disabled: false },
)
const emit = defineEmits<{ draft: [draft: ChatDraft]; reload: [] }>()
const { t, te } = useI18n()
const owned = computed(() =>
  props.jobs.filter((job) => job.params.chatRevision === props.revision).toSorted((a, b) => b.id - a.id),
)
const active = computed(() => owned.value.some(running))
const name = (s: string) => (te('quant.presetLabels.' + s) ? t('quant.presetLabels.' + s) : s)
const title = (r: { id: number; params: ChatJob['params'] }) =>
  '#' + r.id + ' · ' + name(r.params.strategy.name) + (r.params.variant ? ' · ' + r.params.variant : '')
const available = computed(() =>
  props.jobs
    .filter((j) => j.status === 'completed')
    .map((j) => ({ value: j.id, label: title(j) + ' · ' + j.params.start + ' – ' + j.params.end })),
)
const ids = ref<number[]>([]),
  current = ref<number>(),
  runs = ref<CompletedRun[]>([]),
  loading = ref(false)
const detail = computed(() => runs.value.find((r) => r.id === current.value))
const mismatch = computed(
  () =>
    new Set(
      runs.value.map((r) =>
        [r.result.coverage.start, r.result.coverage.end, r.params.benchmark, r.result.coverage.days].join(
          '/',
        ),
      ),
    ).size > 1,
)
const chart = computed(() => ({
  ...comparisonSeries(runs.value, title),
  tooltip: { trigger: 'axis', confine: true },
  legend: { type: 'scroll', top: 0 },
  grid: { top: 44, left: 12, right: 15, bottom: 12, containLabel: true },
}))
let version = 0
onBeforeUnmount(() => version++)
async function read(selected: number[]) {
  const id = ++version
  loading.value = true
  try {
    const results = await Promise.all(selected.map((key) => quantApi.task('backtest', key)))
    if (id !== version) return
    runs.value = results.map((r) => r.data).filter((r) => r.result)
    current.value = runs.value[0]?.id
  } finally {
    if (id === version) loading.value = false
  }
}
const auto = computed(() =>
  owned.value.length
    ? owned.value
        .filter((j) => j.status === 'completed' && j.params.batchId === owned.value[0].params.batchId)
        .map((j) => j.id)
        .reverse()
    : available.value
        .filter((o) => o.value === props.study.taskId || props.study.taskIds?.includes(o.value))
        .map((o) => o.value),
)
watch(
  () => [active.value, ...auto.value].join(','),
  () => {
    if (!active.value && auto.value.length) {
      ids.value = auto.value
      void read(ids.value)
    }
  },
  { immediate: true },
)
async function cancel(job: ChatJob) {
  await quantApi.taskAction('backtest', job.id, 'cancel')
  emit('reload')
}
const open = ref(false),
  submitting = ref(false),
  kind = ref(props.study.kind)
const source = ref<string>(),
  form = ref<BacktestParams>(),
  values = ref(''),
  index = ref<number>(),
  split = ref('')
const library = ref<StrategyDefinition[]>([])
const sources = computed(() => [
  ...(props.study.strategy ? [{ label: name(props.study.strategy.name), value: 'screen' }] : []),
  ...available.value.map((item) => ({ ...item, value: String(item.value) })),
  ...library.value.map((s, i) => ({ label: name(s.name), value: 'lib' + i })),
])
const rules = computed(() => (form.value ? strategyFacts(form.value.strategy, t).filter(Boolean) : []))
const kinds = computed(() =>
  ['review', 'holdingDays', 'rebalanceDays', 'threshold', 'split'].map((value) => ({
    value,
    label: t('study.' + value),
  })),
)
const thresholdOptions = computed(() =>
  form.value
    ? thresholds(form.value.strategy.conditions).map(({ rule, field, value }, i) => ({
        value: i,
        label:
          i +
          1 +
          '. ' +
          t('quant.factors.' + rule.factor) +
          ' ' +
          (rule.operator === 'between' ? t('study.' + field) : t('quant.op.' + rule.operator)) +
          ' ' +
          value,
      }))
    : [],
)
const preview = computed(() => {
  if (!form.value || !form.value.start || !form.value.end || form.value.start >= form.value.end) return []
  const label =
    kind.value === 'threshold' ? thresholdOptions.value[index.value ?? -1]?.label : t('study.' + kind.value)
  return variants(form.value, kind.value, values.value, index.value ?? -1, split.value).map((r) => ({
    ...r,
    label:
      kind.value === 'split'
        ? t('study.' + r.label)
        : kind.value === 'review'
          ? t('study.review')
          : label + ' → ' + r.label,
  }))
})
function choose() {
  const key = source.value
  const prior = props.jobs.find((j) => String(j.id) === key)?.params
  const strategy =
    key === 'screen'
      ? props.study.strategy
      : key?.startsWith('lib')
        ? library.value[Number(key.slice(3))]
        : prior?.strategy
  if (!strategy) {
    form.value = undefined
    return
  }
  const defaults = defaultBacktest(strategy, props.study.years)
  const base = JSON.parse(JSON.stringify(prior ?? defaults))
  if (props.study.years) Object.assign(base, { start: defaults.start, end: defaults.end })
  if (props.study.benchmark) base.benchmark = props.study.benchmark
  form.value = base
  const options = thresholds(strategy.conditions)
  const match = options.findIndex((x) => x.rule.factor === props.study.factor)
  index.value =
    match >= 0 && options.filter((x) => x.rule.factor === props.study.factor).length === 1
      ? match
      : options.length === 1 && !props.study.factor
        ? 0
        : undefined
  const from = Date.parse(base.start),
    to = Date.parse(base.end)
  split.value = new Date(from + (to - from) * 0.7).toISOString().slice(0, 10)
}
async function prepare() {
  kind.value = props.study.kind
  values.value = props.study.values?.join(', ') ?? (kind.value === 'threshold' ? '' : '5, 10, 20')
  source.value = current.value ? String(current.value) : props.study.strategy ? 'screen' : undefined
  choose()
  open.value = true
  const { data } = await quantApi.strategies()
  library.value = [
    ...data.saved.map((r) => r.strategy),
    ...data.builtIn,
    ...(data.research ?? []),
    ...(data.analysis ?? []),
  ]
}
async function launch() {
  if (!preview.value.length || submitting.value || props.disabled || active.value) return
  submitting.value = true
  try {
    await quantApi.backtestBatch(
      preview.value.map((r) => ({ ...r.params, chatRevision: props.revision, variant: r.label })),
    )
    open.value = false
    emit('reload')
  } finally {
    submitting.value = false
  }
}
</script>
<style src="../views/quant/quant.css"></style>
<style scoped>
.lab {
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  font-size: 0.86rem;
  margin: 12px 0;
  overflow-wrap: anywhere;
}
header,
.actions,
.job,
.settings {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin-bottom: 10px;
}
header {
  justify-content: space-between;
}
.actions :deep(.ant-select),
.settings :deep(.ant-select),
.settings label {
  min-width: 0;
  flex: 1 1 180px;
}
.lab :deep(.research-chart) {
  height: 250px;
}
.lab p,
[role='alert'] {
  color: var(--theme-amber);
}
.job {
  font-size: 0.8rem;
}
.settings {
  margin-block: 15px;
}
</style>
