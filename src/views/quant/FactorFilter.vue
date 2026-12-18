<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.presets') }}</h2>
        <span class="quant-muted">{{ t('quant.dataTime') }} {{ result?.date ?? '—' }}</span>
      </header>
      <div class="quant-actions">
        <a-button
          v-for="item in presets"
          :key="item.name"
          :type="activePreset === item.name ? 'primary' : 'default'"
          @click="usePreset(item)"
          >{{ t('quant.presetLabels.' + item.name) }}</a-button
        >
      </div>
      <a-divider class="saved-divider" />
      <div class="saved-summary">
        <h2>{{ t('quant.mine') }}</h2>
        <span class="saved-count">{{ saved.length }}</span>
        <a-button type="link" size="small" @click="managing = true">{{ t('quant.manage') }}</a-button>
      </div>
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
        <FactorEditor :key="editorKey" :group="strategy.conditions" :intraday="false" />
        <a-divider />
        <div class="quant-form">
          <label class="quant-field"
            ><span>{{ t('quant.sort') }}</span
            ><a-select
              v-model:value="strategy.sort.factor"
              :options="sortFactors"
              show-search
              option-filter-prop="label"
          /></label>
          <label class="quant-field"
            ><span>{{ t('quant.operations') }}</span
            ><a-segmented v-model:value="strategy.sort.direction" :options="directions"
          /></label>
          <label class="quant-field"
            ><span>{{ t('quant.limit') }}</span
            ><a-input-number v-model:value="strategy.limit" :min="1" :max="1000"
          /></label>
          <label class="quant-field"
            ><span>{{ t('quant.market') }}</span
            ><a-select v-model:value="strategy.markets" mode="multiple" :options="markets"
          /></label>
          <label class="quant-field"
            ><span>{{ t('quant.stockPool') }}</span
            ><a-input v-model:value="codes" :placeholder="t('quant.codeList')"
          /></label>
        </div>
        <a-divider />
        <header>
          <h3>{{ t('quant.weights') }}</h3>
          <a-button
            size="small"
            @click="strategy.weights.push({ factor: 'return20', weight: 10, direction: 'desc' })"
            >{{ t('quant.addWeight') }}</a-button
          >
        </header>
        <div v-for="(weight, index) in strategy.weights" :key="index" class="weight-row">
          <a-select
            v-model:value="weight.factor"
            :options="scoreFactors"
            show-search
            option-filter-prop="label"
          />
          <a-input-number v-model:value="weight.weight" :min="1" :max="100" />
          <a-select v-model:value="weight.direction" :options="directions" />
          <a-button danger type="text" @click="strategy.weights.splice(index, 1)">{{
            t('quant.delete')
          }}</a-button>
        </div>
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
      />
    </section>
    <a-modal v-model:open="managing" :title="t('quant.myStrategies')" :footer="null" width="640px">
      <a-empty v-if="!saved.length" :image="Empty.PRESENTED_IMAGE_SIMPLE" />
      <div v-else class="saved-list">
        <div v-for="record in saved" :key="record.id" class="saved-row">
          <a-button type="link" class="saved-name" @click="loadSaved(record)">{{
            record.strategy.name
          }}</a-button>
          <div class="quant-actions">
            <a-button size="small" @click="duplicate(record)">{{ t('quant.copy') }}</a-button>
            <a-button
              size="small"
              @click="router.push({ path: '/quant/backtest', query: { strategy: record.id } })"
              >{{ t('quant.backtest') }}</a-button
            >
            <a-popconfirm :title="t('quant.delete') + '？'" @confirm="remove(record.id)"
              ><a-button danger size="small">{{ t('quant.delete') }}</a-button></a-popconfirm
            >
          </div>
        </div>
      </div>
    </a-modal>
    <a-modal
      v-model:open="saving"
      :title="t('quant.strategyName')"
      :ok-text="t('quant.save')"
      :cancel-text="t('quant.cancel')"
      @ok="save"
    >
      <a-input v-model:value="strategy.name" :placeholder="t('quant.strategyName')" @press-enter="save" />
    </a-modal>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { Empty, message } from 'ant-design-vue'
import { quantApi } from '../../api'
import {
  defaultStrategy,
  builtInStrategies,
  factors,
  condition,
  type StrategyDefinition,
  type ConditionGroup,
} from '../../../shared/quant.ts'
import FactorEditor from './FactorEditor.vue'
import FactorTable from './FactorTable.vue'
import CollapseIndicator from './CollapseIndicator.vue'
import { stockCodes } from './format'
const { t } = useI18n(),
  router = useRouter()
const cloned = <T,>(r: T): T => JSON.parse(JSON.stringify(r))
const presets = ref(builtInStrategies.filter((item) => item.mode === 'daily')),
  saved = ref<{ id: number; strategy: StrategyDefinition }[]>([])
const strategy = ref<StrategyDefinition>(defaultStrategy()),
  customExpanded = ref(false),
  activePreset = ref(''),
  editId = ref<number>(),
  editorKey = ref(0),
  codes = ref('')
const result = ref<any>(),
  loading = ref(false),
  managing = ref(false),
  saving = ref(false),
  table = ref<InstanceType<typeof FactorTable>>()
const sortFactors = computed(() =>
  factors
    .filter((f) => f.category !== 'intraday')
    .map((f) => ({ value: f.key, label: t('quant.factors.' + f.key) })),
)
const scoreFactors = computed(() =>
  sortFactors.value.filter((option) => factors.find((f) => f.key === option.value)?.kind === 'number'),
)
const directions = computed(() => ['asc', 'desc'].map((value) => ({ value, label: t('quant.' + value) })))
const markets = ['SH', 'SZ', 'BJ'].map((value) => ({ value, label: value }))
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
  return [...keys]
})
async function load() {
  const res = await quantApi.strategies()
  presets.value = res.data.builtIn.filter((item: StrategyDefinition) => item.mode === 'daily')
  saved.value = res.data.saved.filter(
    (record: { strategy: StrategyDefinition }) => record.strategy.mode === 'daily',
  )
}
function apply(item: StrategyDefinition) {
  strategy.value = cloned(item)
  codes.value = item.codes.join(',')
  editorKey.value++
}
function usePreset(item: StrategyDefinition) {
  editId.value = undefined
  activePreset.value = item.name
  apply(item)
  strategy.value.name = t('quant.presetLabels.' + item.name)
  void run()
}
function loadSaved(record: { id: number; strategy: StrategyDefinition }) {
  managing.value = false
  customExpanded.value = true
  editId.value = record.id
  activePreset.value = ''
  apply(record.strategy)
}
function duplicate(record: { strategy: StrategyDefinition }) {
  managing.value = false
  editId.value = undefined
  activePreset.value = ''
  apply(record.strategy)
  strategy.value.name += ' ' + t('quant.copy')
  openSave()
}
function reset() {
  activePreset.value = ''
  editId.value = undefined
  apply({
    ...defaultStrategy(),
    conditions: { logic: 'and', conditions: [condition('changePct', 'gte', 0)] },
  })
  result.value = undefined
}
async function run() {
  loading.value = true
  try {
    strategy.value.codes = stockCodes(codes.value)
    result.value = (await quantApi.screen({ strategy: strategy.value })).data
  } finally {
    loading.value = false
  }
}
function openSave() {
  saving.value = true
}
async function save() {
  if (!strategy.value.name.trim()) {
    message.warning(t('quant.required'))
    return
  }
  strategy.value.codes = stockCodes(codes.value)
  const res = await quantApi.saveStrategy(strategy.value, editId.value)
  editId.value = res.data.id
  saving.value = false
  message.success(t('quant.saved'))
  await load()
}
async function remove(id: number) {
  await quantApi.deleteStrategy(id)
  if (editId.value === id) reset()
  await load()
}
onMounted(() => {
  reset()
  void load()
})
</script>
<style scoped>
.saved-divider {
  margin-block: 14px;
}
.custom-collapsed > header {
  margin-bottom: 0;
}
.saved-summary {
  display: flex;
  align-items: center;
  gap: 10px;
}
.saved-count {
  color: var(--workspace-muted);
  font-variant-numeric: tabular-nums;
}
.saved-list {
  display: grid;
  gap: 4px;
}
.saved-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
  padding: 4px;
  border-bottom: 1px solid var(--workspace-line);
}
.saved-name {
  max-width: 100%;
  height: auto;
  padding-inline: 0;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
}
.weight-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.weight-row > .ant-select:first-child {
  min-width: 200px;
}
.weight-row > .ant-select {
  min-width: 100px;
}
.bottom {
  margin-top: 16px;
}
</style>
