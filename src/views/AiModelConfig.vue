<template>
  <div class="config-container">
    <div class="config-header">
      <h3>{{ $t('aiModel.title') }}</h3>
      <a-button type="primary" @click="openForm()">{{ $t('config.add') }}</a-button>
    </div>

    <a-table :dataSource="configs" :columns="columns" row-key="id" bordered>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'modelType'">{{ protocolName(record.modelType) }}</template>
        <template v-if="column.key === 'generation'">
          {{
            record.modelType === 'ANTHROPIC'
              ? $t('aiModel.tokenLimit', { count: record.maxTokens || defaultMaxTokens })
              : $t('aiModel.temperature') + ' ' + record.temperature
          }}
        </template>
        <template v-if="column.key === 'isActive'">
          <a-tag :color="record.isActive ? 'green' : 'red'">
            {{ record.isActive ? $t('config.active') : $t('config.inactive') }}
          </a-tag>
        </template>
        <template v-if="column.key === 'action'">
          <a-space>
            <a-button size="small" @click="openForm(record)">{{ $t('config.edit') }}</a-button>
            <a-button size="small" danger @click="deleteConfig(record.id)">{{
              $t('config.delete')
            }}</a-button>
          </a-space>
        </template>
      </template>
    </a-table>

    <a-modal
      :title="editing ? $t('config.editTitle') : $t('config.addTitle')"
      v-model:open="showAddModal"
      @ok="saveConfig"
      @cancel="closeForm"
      :confirm-loading="saving"
    >
      <a-form :model="form" layout="vertical">
        <a-form-item :label="$t('aiModel.modelType')">
          <a-select :value="form.modelType" @change="switchProtocol">
            <a-select-option v-for="key in protocols" :key="key" :value="key">{{
              protocolName(key)
            }}</a-select-option>
          </a-select>
        </a-form-item>

        <a-form-item :label="$t('aiModel.apiBaseUrl')">
          <a-input v-model:value="form.apiBaseUrl" :placeholder="modelDefaults[form.modelType].baseUrl" />
          <span class="help-text">{{
            $t('aiModel.endpointHelp', { path: modelDefaults[form.modelType].endpoint })
          }}</span>
        </a-form-item>
        <a-form-item :label="$t('aiModel.apiKey')">
          <a-input-password v-model:value="form.apiKey" />
          <span class="help-text">{{
            $t(form.modelType === 'ANTHROPIC' ? 'aiModel.anthropicKeyHelp' : 'aiModel.apiKeyHelp')
          }}</span>
        </a-form-item>
        <a-form-item v-if="form.modelType === 'ANTHROPIC'" :label="$t('aiModel.maxTokens')">
          <a-input-number v-model:value="form.maxTokens" :min="1" :max="1000000" :precision="0" />
        </a-form-item>
        <a-form-item v-else :label="$t('aiModel.temperature')">
          <a-input-number v-model:value="form.temperature" :step="0.1" :min="0" :max="2" />
          <span class="help-text">{{ $t('aiModel.temperatureHelp') }}</span>
        </a-form-item>
        <a-form-item :label="$t('aiModel.modelName')">
          <a-input v-model:value="form.modelName" />
          <a-space style="margin-top: 8px">
            <a-button :loading="testing" @click="handleTestConnection">{{
              $t('aiModel.testConnection')
            }}</a-button>
          </a-space>
        </a-form-item>
        <a-form-item :label="$t('aiModel.timeout')">
          <a-input-number v-model:value="form.timeout" :min="10" :max="600" :step="10" />
          <span class="help-text">{{ $t('aiModel.timeoutHelp') }}</span>
        </a-form-item>
        <a-form-item :label="$t('config.enable')">
          <a-switch v-model:checked="form.isActive" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import {
  createAiModelConfig,
  deleteAiModelConfig,
  getAiModelConfigs,
  testAiModelConfig,
  updateAiModelConfig,
} from '../api'
import { message, Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'

import {
  defaultMaxTokens,
  protocols,
  modelDefaults,
  modelEndpoint,
  type ModelProtocol,
} from '../../shared/models.ts'
const { t } = useI18n()
const protocolName = (type: ModelProtocol) => modelDefaults[type].label

const columns = computed(() => [
  { title: t('config.id'), dataIndex: 'id', key: 'id', width: 80 },
  { title: t('aiModel.modelType'), dataIndex: 'modelType', key: 'modelType' },
  { title: t('aiModel.modelName'), dataIndex: 'modelName', key: 'modelName' },
  { title: t('aiModel.apiBaseUrl'), dataIndex: 'apiBaseUrl', key: 'apiBaseUrl' },
  { title: t('aiModel.timeoutShort'), dataIndex: 'timeout', key: 'timeout', width: 100 },
  { title: t('aiModel.generation'), key: 'generation', width: 156 },
  { title: t('config.status'), key: 'isActive', width: 80 },
  { title: t('config.action'), key: 'action', width: 200 },
])

const defaults = () => ({
  modelType: 'OPENAI' as ModelProtocol,
  modelName: '',
  apiBaseUrl: modelDefaults.OPENAI.baseUrl as string,
  apiKey: '',
  temperature: 0.7,
  maxTokens: defaultMaxTokens,
  timeout: 120,
  isActive: true,
})
type ModelRow = ReturnType<typeof defaults> & { id: number }
const configs = ref<ModelRow[]>([])
const showAddModal = ref(false)
const editingId = ref<number | null>(null)
const editing = computed(() => editingId.value != null)
const form = reactive(defaults())
const saving = ref(false)
const testing = ref(false)

function closeForm() {
  showAddModal.value = false
  editingId.value = null
  Object.assign(form, defaults())
}
function openForm(config?: ModelRow) {
  editingId.value = config?.id ?? null
  const initial = defaults()
  const fields = (Object.keys(initial) as (keyof typeof initial)[]).map((key) => [
    key,
    config?.[key] ?? initial[key],
  ])
  Object.assign(form, Object.fromEntries(fields))
  showAddModal.value = true
}
function switchProtocol(type: ModelProtocol) {
  if (type === form.modelType) return
  Object.assign(form, { modelType: type, apiBaseUrl: modelDefaults[type].baseUrl, apiKey: '', modelName: '' })
}

function valid() {
  if (!form.modelName.trim() || !modelEndpoint(form.modelType, form.apiBaseUrl)) {
    message.warning(t('aiModel.fillRequired'))
    return false
  }
  const original = configs.value.find((c) => c.id === editingId.value)
  const changed =
    original && (original.apiBaseUrl !== form.apiBaseUrl.trim() || original.modelType !== form.modelType)
  if ((form.modelType === 'ANTHROPIC' && !form.apiKey.trim()) || (changed && form.apiKey === '********')) {
    message.warning(t('aiModel.keyRequired'))
    return false
  }
  return true
}

const loadConfigs = async () => {
  try {
    const response = await getAiModelConfigs()
    configs.value = response.data
  } catch (error) {
    message.error(t('config.loadFailed'))
  }
}

const saveConfig = () => {
  if (!valid() || saving.value) return
  const conflict = configs.value.find((c) => c.isActive && c.id !== editingId.value)
  if (form.isActive && conflict) {
    Modal.confirm({
      title: t('aiModel.confirmAction'),
      content: t('aiModel.conflictMessage', {
        name: conflict.modelName,
        type: protocolName(conflict.modelType),
      }),
      onOk: doSave,
    })
    return
  }
  return doSave()
}

const doSave = async () => {
  saving.value = true
  try {
    if (editingId.value != null) {
      await updateAiModelConfig(editingId.value, form)
    } else {
      await createAiModelConfig(form)
    }
    closeForm()
    await loadConfigs()
    message.success(t('config.saveSuccess'))
  } finally {
    saving.value = false
  }
}

const deleteConfig = (id: number) => {
  Modal.confirm({
    title: t('config.confirmDelete'),
    content: t('config.confirmDeleteContent'),
    onOk: async () => {
      try {
        await deleteAiModelConfig(id)
        loadConfigs()
        message.success(t('config.deleteSuccess'))
      } catch (error) {
        message.error(t('config.deleteFailed'))
      }
    },
  })
}

const handleTestConnection = async () => {
  if (!valid() || testing.value) return
  testing.value = true
  try {
    await testAiModelConfig({ ...form, id: editingId.value })
    message.success(t('aiModel.testSuccess'))
  } finally {
    testing.value = false
  }
}
onMounted(loadConfigs)
</script>

<style scoped>
.help-text {
  display: block;
  font-size: 12px;
  color: var(--theme-muted, #999);
  margin-top: 4px;
  line-height: 1.4;
}
</style>
