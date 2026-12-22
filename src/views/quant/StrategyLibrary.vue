<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <header>
        <div>
          <h2>{{ t('quant.strategyLibrary') }}</h2>
          <p class="quant-muted library-note">{{ t('quant.strategyLibraryNote') }}</p>
        </div>
        <a-button type="primary" @click="openEditor()">
          <PlusOutlined /> {{ t('quant.newStrategy') }}
        </a-button>
      </header>
      <a-table
        :columns="columns"
        :data-source="records"
        :loading="loading"
        :pagination="{ pageSize: 12, hideOnSinglePage: true }"
        :scroll="{ x: 880 }"
        row-key="id"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <a-button type="link" class="strategy-name" @click="openEditor(record)">
              {{ record.strategy.name }}
            </a-button>
          </template>
          <template v-else-if="column.key === 'description'">
            <span class="strategy-description">{{ record.strategy.description || '—' }}</span>
          </template>
          <template v-else-if="column.key === 'conditions'">
            {{ t('quant.conditionCount', { count: countConditions(record.strategy.conditions) }) }}
          </template>
          <template v-else-if="column.key === 'actions'">
            <div class="quant-actions">
              <a-button size="small" @click="openEditor(record)">{{ t('quant.edit') }}</a-button>
              <a-button size="small" @click="openEditor(record, true)">{{ t('quant.copy') }}</a-button>
              <a-button
                v-if="record.strategy.mode === 'daily'"
                size="small"
                @click="router.push({ path: '/quant/factor-filter', query: { strategy: record.id } })"
              >{{ t('quant.screen') }}</a-button>
              <a-button
                size="small"
                type="primary"
                @click="router.push({ path: '/quant/backtest', query: { strategy: record.id } })"
              >{{ t('quant.backtest') }}</a-button>
              <a-popconfirm :title="t('quant.deleteStrategyConfirm')" @confirm="remove(record.id)">
                <a-button size="small" danger type="text">{{ t('quant.delete') }}</a-button>
              </a-popconfirm>
            </div>
          </template>
        </template>
        <template #emptyText>
          <a-empty :description="t('quant.strategyLibraryEmpty')" />
        </template>
      </a-table>
    </section>

    <section class="quant-panel">
      <StrategyTemplateTabs :featured="presets" :research="research" @select="openTemplate" />
    </section>

    <a-modal
      v-model:open="editorOpen"
      :title="t(editId ? 'quant.editStrategy' : 'quant.newStrategy')"
      width="1000px"
      :ok-text="t('quant.save')"
      :cancel-text="t('quant.cancel')"
      :confirm-loading="saving"
      :ok-button-props="{ disabled: !formVisible || parsing }"
      :cancel-button-props="{ disabled: busy }"
      :closable="!busy"
      :keyboard="!busy"
      :mask-closable="false"
      @ok="save"
    >
      <div class="strategy-editor">
        <a-segmented v-if="!editId" v-model:value="entryMode" :options="entryModes" :disabled="busy" />
        <div v-if="entryMode === 'natural'" class="idea-input">
          <label class="quant-field">
            <span>{{ t('quant.naturalLanguage') }}</span>
            <a-textarea
              v-model:value="idea"
              :rows="parsed ? 2 : 4"
              :maxlength="4000"
              :disabled="busy"
              :placeholder="t('quant.strategyIdeaPlaceholder')"
              @change="resetPreview"
            />
          </label>
          <div class="quant-actions">
            <a-button type="primary" :loading="parsing" :disabled="!idea.trim() || saving" @click="parseIdea">
              {{ t('quant.parseStrategy') }}
            </a-button>
            <span class="quant-muted">{{ t('quant.parseStrategyNote') }}</span>
          </div>
          <a-alert v-if="parseError" type="error" show-icon :message="parseError" />
        </div>
        <a-form v-if="formVisible" layout="vertical" :disabled="busy">
          <a-alert v-if="entryMode === 'natural'" type="success" show-icon :message="t('quant.strategyParsed')" class="parsed-alert" />
          <a-form-item :label="t('quant.strategyName')" required>
            <a-input v-model:value="strategy.name" :maxlength="120" />
          </a-form-item>
          <a-form-item :label="t('quant.strategyDescription')" required>
            <a-textarea v-model:value="strategy.description" :maxlength="2000" :rows="2" />
          </a-form-item>
          <a-form-item :label="t('quant.custom')" required>
            <StrategyConditions :key="editorKey" :strategy="strategy" v-model:codes="codes" />
          </a-form-item>
        </a-form>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { PlusOutlined } from '@ant-design/icons-vue'
import { quantApi } from '../../api'
import { condition, defaultStrategy, countConditions, hasCompleteConditions, type StrategyDefinition } from '../../../shared/quant.ts'
import StrategyConditions from './StrategyConditions.vue'
import StrategyTemplateTabs from './StrategyTemplateTabs.vue'
import { stockCodes } from './format'

type SavedStrategy = { id: number; strategy: StrategyDefinition }
const { t } = useI18n()
const router = useRouter()
const records = ref<SavedStrategy[]>([])
const presets = ref<StrategyDefinition[]>([])
const research = ref<StrategyDefinition[]>([])
const loading = ref(false)
const editorOpen = ref(false)
const editId = ref<number>()
const editorKey = ref(0)
const strategy = ref(defaultStrategy())
const codes = ref('')
const entryMode = ref<'manual' | 'natural'>('manual')
const idea = ref('')
const parsed = ref(false)
const parseError = ref('')
const parsing = ref(false)
const saving = ref(false)
const busy = computed(() => parsing.value || saving.value)
const formVisible = computed(() => entryMode.value === 'manual' || parsed.value)
const entryModes = computed(() => [
  { value: 'manual', label: t('quant.custom') },
  { value: 'natural', label: t('quant.naturalLanguage') },
])
const columns = computed(() => [
  { title: t('quant.strategyName'), key: 'name', width: 180 },
  { title: t('quant.strategyDescription'), key: 'description' },
  { title: t('quant.custom'), key: 'conditions', width: 120 },
  { title: t('quant.operations'), key: 'actions', width: 340 },
])

function apply(value: StrategyDefinition) {
  strategy.value = { ...JSON.parse(JSON.stringify(value)), description: value.description ?? '' }
  codes.value = value.codes.join(',')
  editorKey.value++
}
function resetPreview() {
  parsed.value = false
  parseError.value = ''
}
function openEditor(record?: SavedStrategy, copy = false) {
  editId.value = copy ? undefined : record?.id
  entryMode.value = 'manual'
  idea.value = ''
  resetPreview()
  apply(record?.strategy ?? {
    ...defaultStrategy(),
    conditions: { logic: 'and', conditions: [condition('changePct', 'gte', 0)] },
  })
  if (copy) strategy.value.name += ' ' + t('quant.copy')
  editorOpen.value = true
}
function openTemplate(item: StrategyDefinition, researchTemplate: boolean) {
  openEditor()
  apply({
    ...item,
    name: t('quant.presetLabels.' + item.name),
    description: item.description ||
      t(researchTemplate ? 'quant.researchTemplateDescription' : 'quant.presetTemplateDescription'),
  })
}
async function load() {
  loading.value = true
  try {
    const response = (await quantApi.strategies()).data
    records.value = response.saved
    presets.value = response.builtIn
    research.value = [...(response.research ?? []), ...(response.analysis ?? [])]
  } finally {
    loading.value = false
  }
}
async function parseIdea() {
  parsing.value = true
  resetPreview()
  try {
    const response = await quantApi.parseStrategy(idea.value.trim())
    apply(response.data)
    parsed.value = true
  } catch (error) {
    const failure = error as { response?: { data?: { message?: string } } } | null
    parseError.value = failure?.response?.data?.message || t('common.requestFailed')
  } finally {
    parsing.value = false
  }
}
async function save() {
  if (busy.value || !formVisible.value) return
  if (!strategy.value.name.trim() || !strategy.value.description?.trim() || !hasCompleteConditions(strategy.value.conditions)) {
    message.warning(t('quant.strategyFieldsRequired'))
    return
  }
  saving.value = true
  try {
    strategy.value.codes = stockCodes(codes.value)
    await quantApi.saveStrategy(strategy.value, editId.value)
    editorOpen.value = false
    message.success(t('quant.saved'))
    await load()
  } finally {
    saving.value = false
  }
}
async function remove(id: number) {
  await quantApi.deleteStrategy(id)
  await load()
}
onMounted(load)
</script>

<style scoped>
.library-note {
  margin: 5px 0 0;
}
.strategy-name {
  height: auto;
  padding: 0;
  text-align: left;
  white-space: normal;
  overflow-wrap: anywhere;
}
.strategy-description {
  white-space: pre-wrap;
  overflow-wrap: anywhere;
}
.strategy-editor {
  display: grid;
  gap: 16px;
  max-height: 68vh;
  overflow-y: auto;
  padding: 2px 6px;
}
.strategy-editor > .ant-segmented {
  justify-self: start;
}
.idea-input {
  display: grid;
  gap: 10px;
}
.parsed-alert {
  margin-bottom: 16px;
}
</style>
