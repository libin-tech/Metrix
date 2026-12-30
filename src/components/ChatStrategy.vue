<template>
  <section class="screen" :aria-label="t('quant.filter')">
    <header>
      <strong>{{ screen.strategy.name }}</strong>
      <span>{{ screen.date || t('quant.dataUnavailable') }}</span>
    </header>
    <p>{{ screen.strategy.description }}</p>
    <details>
      <summary>
        {{ t('quant.custom') }} ·
        {{ t('quant.conditionCount', { count: countConditions(screen.strategy.conditions) }) }}
      </summary>
      <p v-for="(line, i) in rules" :key="i">{{ line }}</p>
      <p v-if="screen.strategy.codes.length">
        {{ t('quant.stockPool') }} · {{ screen.strategy.codes.join(', ') }}
      </p>
    </details>
    <div class="quant-actions">
      <a-button size="small" :disabled="disabled" @click="edit">{{ t('chat.editScreen') }}</a-button>
      <a-button size="small" :loading="saving" :disabled="saved || saving" @click="save">{{
        t(saved ? 'chat.saved' : 'chat.saveStrategy')
      }}</a-button>
      <a-button size="small" :disabled="disabled" @click="emit('draft',{question:t('study.prompt')})">{{ t('study.title') }}</a-button>
      <a-button size="small" type="primary" :disabled="running(job)" @click="review">{{
        t('quant.backtest')
      }}</a-button>
    </div>
    <p v-if="screen.universe" class="quant-muted">
      {{ t('quant.total', { total: screen.total, universe: screen.universe }) }} · {{ t('quant.evaluated') }}
      {{ screen.evaluated }}
    </p>
    <RouterLink v-if="!screen.universe || !screen.evaluated" to="/settings/quant-data">{{
      t('quant.dataManagement')
    }}</RouterLink>
    <FactorTable
      v-if="screen.rows.length"
      :rows="screen.rows"
      :fields="screen.fields"
      :page-size="5"
      inline-score
    >
      <template #rowAction="{ row }">
        <a-button size="small" type="link" :disabled="disabled" @click="askRow(row)">{{
          t('chat.explainPick')
        }}</a-button>
      </template>
    </FactorTable>
    <div v-if="job" class="task">
      <header>
        <strong>{{ t('quant.backtest') }} · {{ t('quant.state.' + job.status) }}</strong>
        <span>{{ job.params.start }} – {{ job.params.end }}</span>
      </header>
      <a-progress
        v-if="running(job)"
        :percent="job.total ? Math.floor((100 * (job.progress ?? 0)) / job.total) : 0"
        size="small"
      />
      <p v-if="job.error" role="alert">{{ job.error }}</p>
      <p v-if="job.coverage" class="quant-muted">{{ t('chat.coverage', job.coverage) }}</p>
      <p v-if="job.incompleteDays" class="coverage-warning">
        {{ t('chat.incompleteCoverage', { count: job.incompleteDays }) }}
      </p>
      <ResearchMetrics v-if="job.metrics" :items="results" />
      <div class="quant-actions">
        <a-button v-if="running(job)" size="small" @click="cancel">{{ t('quant.cancel') }}</a-button>
        <a-button
          v-if="job.status === 'completed'"
          size="small"
          :loading="reading"
          :disabled="disabled"
          @click="askResult"
          >{{ t('chat.reviewResult') }}</a-button
        >
        <RouterLink :to="{ path: '/quant/backtest', query: { task: job.id } }">{{
          t('chat.viewBacktest')
        }}</RouterLink>
      </div>
    </div>
    <a-modal
      v-model:open="editing"
      :title="t('chat.editScreen')"
      width="960px"
      :mask-closable="false"
      :ok-text="t('quant.screen')"
      :ok-button-props="{ disabled }"
      @ok="rerun"
      destroy-on-close
    >
      <a-form layout="vertical">
        <StrategyFields :strategy="draft" v-model:codes="codes" />
      </a-form>
    </a-modal>
    <a-modal
      v-model:open="reviewing"
      :title="t('quant.params') + ' · ' + screen.strategy.name"
      width="900px"
      :confirm-loading="submitting"
      :ok-text="t('quant.launch')"
      :mask-closable="false"
      @ok="launch"
    >
      <BacktestFields :form="params" />
    </a-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import {
  countConditions,
  hasStrategyFields,
  type FactorRow,
  type StrategyDefinition,
} from '../../shared/quant'
import type { ChatScreen } from '../../shared/chat'
import { quantApi } from '../api'
import { resultDraft, formatMetric, screeningDraft, strategyFacts } from '../composables/chatQuant'
import type { ChatDraft } from '../composables/chatResearch'
import { running, type ChatJob } from '../composables/useChatBacktests'
import { stockCodes, defaultBacktest } from '../views/quant/format'
import FactorTable from '../views/quant/FactorTable.vue'
import ResearchMetrics from './ResearchMetrics.vue'
import StrategyFields from './StrategyFields.vue'
import BacktestFields from './BacktestFields.vue'

const props = withDefaults(
  defineProps<{ screen: ChatScreen; revision: string; job?: ChatJob; disabled?: boolean }>(),
  { disabled: false },
)
const emit = defineEmits<{ draft: [value: ChatDraft]; rerun: [strategy: StrategyDefinition]; reload: [] }>()
const { t } = useI18n()
const copy = (): StrategyDefinition => JSON.parse(JSON.stringify(props.screen.strategy))
const rules = computed(() => strategyFacts(props.screen.strategy, t).filter(Boolean))
const editing = ref(false),
  saving = ref(false),
  saved = ref(false)
const codes = ref(''),
  draft = ref(copy())
const params = ref(defaultBacktest(copy()))
const reviewing = ref(false),
  submitting = ref(false),
  reading = ref(false)
const results = computed(() =>
  (['totalReturn', 'excessReturn', 'maxDrawdown'] as const).map((key) => ({
    label: t('quant.' + key),
    value: formatMetric(key, props.job?.metrics?.[key]),
  })),
)

function edit() {
  draft.value = copy()
  codes.value = draft.value.codes.join(',')
  editing.value = true
}
function rerun() {
  const value = draft.value
  if (!hasStrategyFields(value)) {
    message.warning(t('quant.strategyFieldsRequired'))
    return
  }
  value.codes = stockCodes(codes.value)
  if (
    value.description === props.screen.strategy.description &&
    JSON.stringify(value) !== JSON.stringify(props.screen.strategy)
  )
    value.description = strategyFacts(value, t).filter(Boolean).join(' · ').slice(0, 2000)
  editing.value = false
  emit('rerun', value)
}
async function save() {
  saving.value = true
  try {
    await quantApi.saveStrategy(props.screen.strategy)
    saved.value = true
    message.success(t('quant.saved'))
  } finally {
    saving.value = false
  }
}
function review() {
  params.value = defaultBacktest(copy(), props.screen.backtestYears)
  reviewing.value = true
}
async function launch() {
  if (submitting.value || running(props.job)) return
  submitting.value = true
  try {
    await quantApi.backtest({ ...params.value, chatRevision: props.revision })
    reviewing.value = false
    emit('reload')
  } finally {
    submitting.value = false
  }
}
async function cancel() {
  if (!props.job) return
  await quantApi.taskAction('backtest', props.job.id, 'cancel')
  emit('reload')
}
function askRow(row: FactorRow) {
  emit('draft', screeningDraft(row, props.screen.strategy, t))
}
async function askResult() {
  if (!props.job) return
  reading.value = true
  try {
    const { data } = await quantApi.task('backtest', props.job.id)
    if (!data.result) return
    emit('draft', resultDraft(data, t))
  } finally {
    reading.value = false
  }
}
</script>
<style src="../views/quant/quant.css"></style>
<style scoped>
.screen {
  min-width: 0;
  margin-block: 12px;
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  padding: 14px;
  font-size: 0.88rem;
  overflow-wrap: anywhere;
}
header {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
}
header strong {
  font-size: 1rem;
}
header span,
details {
  color: var(--workspace-muted);
  font-size: 0.81rem;
}
summary {
  cursor: pointer;
}
p {
  margin-block: 8px;
}
.quant-actions {
  margin-block: 12px;
}
.task {
  padding-top: 12px;
  border-top: 1px solid var(--workspace-line);
}
.coverage-warning {
  color: var(--theme-amber);
}
.task header {
  margin-bottom: 10px;
}
</style>
