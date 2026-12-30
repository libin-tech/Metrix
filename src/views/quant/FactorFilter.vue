<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <StrategyTemplateTabs :featured="presets" :research="research" :active-preset="activePreset" @select="usePreset">
        <template #rightExtra>
          <span class="quant-muted">{{ t('quant.dataTime') }} {{ result?.date ?? '—' }}</span>
        </template>
      </StrategyTemplateTabs>
    </section>
    <section class="quant-panel" :class="{ 'custom-collapsed': !customExpanded }">
      <header>
        <h2>{{ t('quant.custom') }}</h2>
        <div class="quant-actions">
          <span v-if="editId" class="quant-muted">{{ strategy.name }}</span>
          <a-button
            type="text"
            :aria-expanded="customExpanded"
            :aria-label="t(customExpanded ? 'quant.collapse' : 'quant.expand')"
            :title="t(customExpanded ? 'quant.collapse' : 'quant.expand')"
            @click="customExpanded = !customExpanded"
          >
            <CollapseIndicator :expanded="customExpanded" />
          </a-button>
        </div>
      </header>
      <div v-show="customExpanded">
        <StrategyConditions :key="editorKey" :strategy="strategy" v-model:codes="codes" />
        <div class="quant-actions bottom">
          <a-button type="primary" :loading="loading" @click="run">{{ t('quant.screen') }}</a-button>
          <a-button @click="reset">{{ t('quant.reset') }}</a-button>
          <a-button @click="openSave">{{ t(editId ? 'quant.save' : 'quant.saveAs') }}</a-button>
          <a-button
            v-if="editId"
            @click="router.push({ path: '/quant/backtest', query: { strategy: editId } })"
            >{{ t('quant.backtest') }}</a-button
          >
        </div>
      </div>
    </section>
    <section class="quant-panel">
      <header>
        <div>
          <h2>{{ t('quant.result') }}</h2>
          <span class="quant-muted"
            >{{ t('quant.total', { total: result?.total ?? 0, universe: result?.universe ?? 0 }) }} ·
            {{ t('quant.evaluated') }} {{ result?.evaluated ?? '—' }}</span
          >
        </div>
        <a-button :disabled="!result?.rows?.length" @click="table?.exportRows('factor-results')">{{
          t('quant.export')
        }}</a-button>
      </header>
      <a-alert
        v-if="!loading && !result?.universe"
        :message="t('quant.dataUnavailable')"
        show-icon
        type="info"
      />
      <FactorTable
        ref="table"
        :rows="result?.rows ?? []"
        :loading="loading"
        :fields="displayFields"
        inline-score
      >
        <template #rowAction="{ row }">
          <WatchlistAdd :watched="watchedCodes.has(row.code)" @saved="markWatched" :stock-code="row.code" :stock-name="row.name" />
          <AskChatButton v-if="!loading && /\.(SH|SZ)$/.test(row.code)" compact :draft="() => screeningDraft(row, result.strategy, t, result.key)" />
        </template>
      </FactorTable>
    </section>
    <a-modal
      v-model:open="saving"
      :title="t(editId ? 'quant.editStrategy' : 'quant.saveAs')"
      :ok-text="t('quant.save')"
      :cancel-text="t('quant.cancel')"
      :confirm-loading="savePending"
      @ok="save"
    >
      <a-form layout="vertical">
        <a-form-item :label="t('quant.strategyName')" required>
          <a-input v-model:value="strategy.name" :maxlength="120" />
        </a-form-item>
        <a-form-item :label="t('quant.strategyDescription')" required>
          <a-textarea v-model:value="strategy.description" :maxlength="2000" :rows="3" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>
<script setup lang="ts">
import AskChatButton from '../../components/AskChatButton.vue'
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { quantApi } from '../../api'
import {
  defaultStrategy,
  builtInStrategies,
  condition,
  hasStrategyFields,
  type StrategyDefinition,
  type ConditionGroup,
} from '../../../shared/quant.ts'
import StrategyConditions from './StrategyConditions.vue'
import StrategyTemplateTabs from './StrategyTemplateTabs.vue'
import { useWatchedStocks } from '../../composables/useWatchedStocks'
import WatchlistAdd from '../../components/WatchlistAdd.vue'
import FactorTable from './FactorTable.vue'
import CollapseIndicator from './CollapseIndicator.vue'
import { screeningDraft } from '../../composables/chatQuant'
import { stockCodes } from './format'
const { watchedCodes, markWatched } = useWatchedStocks()
const { t } = useI18n(),
  router = useRouter(),
  route = useRoute()
const cloned = <T,>(r: T): T => JSON.parse(JSON.stringify(r))
const presets = ref(builtInStrategies.filter((item) => item.mode === 'daily'))
const research = ref<StrategyDefinition[]>([])
const strategy = ref<StrategyDefinition>(defaultStrategy()),
  customExpanded = ref(false),
  activePreset = ref(''),
  editId = ref<number>(),
  editorKey = ref(0),
  codes = ref('')
const result = ref<any>(),
  loading = ref(false),
  saving = ref(false),
  savePending = ref(false),
  table = ref<InstanceType<typeof FactorTable>>()
const displayFields = computed(() => {
  const keys = new Set(['industry', 'close', 'changePct', 'pe', 'pb', 'floatCap', 'volumeRatio'])
  const visit = (group: ConditionGroup) =>
    group.conditions.forEach((c) => {
      if ('logic' in c) {
        visit(c)
        return
      }
      if (!(
        c.factor === 'isSt' &&
        c.operator === 'eq' &&
        c.operand.type === 'value' &&
        c.operand.value === false
      ))
        keys.add(c.factor)
      if (c.operand.type === 'factor') keys.add(c.operand.factor)
    })
  visit(strategy.value.conditions)
  strategy.value.weights.forEach((w) => keys.add(w.factor))
  if (strategy.value.sizeNeutral && strategy.value.weights.length) keys.add('marketCap')
  return [...keys]
})
async function load() {
  const res = await quantApi.strategies()
  research.value = [...(res.data.research ?? []), ...(res.data.analysis ?? [])]
  presets.value = res.data.builtIn.filter((item: StrategyDefinition) => item.mode === 'daily')
  const record = res.data.saved.find((record: { id: number; strategy: StrategyDefinition }) =>
    String(record.id) === route.query.strategy && record.strategy.mode === 'daily',
  )
  if (record) loadSaved(record)
}
let initialStrategy = ''
function apply(item: StrategyDefinition) {
  strategy.value = cloned(item)
  codes.value = item.codes.join(',')
  editorKey.value++
}
function usePreset(item: StrategyDefinition, researchTemplate: boolean) {
  editId.value = undefined
  activePreset.value = item.name
  apply(item)
  strategy.value.name = t('quant.presetLabels.' + item.name)
  if (researchTemplate) strategy.value.description = t('quant.researchTemplateDescription')
  runOriginal()
}
function loadSaved(record: { id: number; strategy: StrategyDefinition }) {
  customExpanded.value = false
  editId.value = record.id
  activePreset.value = ''
  apply(record.strategy)
  runOriginal()
}
function runOriginal() {
  initialStrategy = JSON.stringify(strategy.value)
  void run()
}
let runVersion = 0
function reset() {
  runVersion++
  loading.value = false
  activePreset.value = ''
  editId.value = undefined
  apply({
    ...defaultStrategy(),
    conditions: { logic: 'and', conditions: [condition('changePct', 'gte', 0)] },
  })
  result.value = undefined
}
async function run() {
  const version = ++runVersion
  customExpanded.value = false
  loading.value = true
  try {
    strategy.value.codes = stockCodes(codes.value)
    const snapshot = cloned(strategy.value)
    const origin = editId.value ? String(editId.value) : activePreset.value && 'preset:' + activePreset.value
    const key = origin && JSON.stringify(snapshot) === initialStrategy ? origin : undefined
    const { data } = await quantApi.screen({ strategy: snapshot })
    if (version === runVersion) result.value = { ...data, strategy: snapshot, key }
  } finally {
    if (version === runVersion) loading.value = false
  }
}
function openSave() {
  saving.value = true
}
async function save() {
  if (savePending.value) return
  if (!hasStrategyFields(strategy.value)) {
    message.warning(t('quant.strategyFieldsRequired'))
    return
  }
  savePending.value = true
  try {
    strategy.value.codes = stockCodes(codes.value)
    const res = await quantApi.saveStrategy(strategy.value, editId.value)
    editId.value = res.data.id
    initialStrategy = JSON.stringify(strategy.value)
    saving.value = false
    message.success(t('quant.saved'))
  } finally {
    savePending.value = false
  }
}
onMounted(() => {
  reset()
  void load()
})
</script>
<style scoped>
.custom-collapsed > header {
  margin-bottom: 0;
}
.bottom {
  margin-top: 16px;
}
</style>
