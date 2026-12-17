<template>
  <ConfigPanel
    kind="aiModel"
    add-title="aiModel.add"
    edit-title="aiModel.edit"
    :defaults="defaults"
    :prepare="prepareModel"
  >
    <template #name="{ record }">{{ record.modelName }}</template>
    <template #detail="{ record }">
      <div>{{ modelDefaults[record.modelType].label }} · {{ record.apiBaseUrl }}</div>
      <span>{{ generation(record) }} · {{ $t('config.timeout', { seconds: record.timeout }) }}</span>
    </template>
    <template #default="{ form, original }">
      <a-form-item :label="$t('aiModel.modelType')">
        <a-segmented
          block
          :value="form.modelType"
          :options="protocolOptions"
          @change="switchProtocol(form, $event)"
        />
      </a-form-item>
      <a-form-item :label="$t('aiModel.modelName')" required>
        <a-input v-model:value="form.modelName" :aria-label="$t('aiModel.modelName')" />
      </a-form-item>
      <a-form-item
        :label="$t('aiModel.apiBaseUrl')"
        :extra="$t('aiModel.endpointHelp', { path: modelDefaults[form.modelType].endpoint })"
      >
        <a-input v-model:value="form.apiBaseUrl" :placeholder="modelDefaults[form.modelType].baseUrl" />
      </a-form-item>
      <a-form-item
        :label="$t('aiModel.apiKey')"
        :required="form.modelType === 'ANTHROPIC'"
        :extra="$t(form.modelType === 'ANTHROPIC' ? 'aiModel.anthropicKeyHelp' : 'aiModel.apiKeyHelp')"
      >
        <div class="test-row">
          <SecretInput
            v-model:value="form.apiKey"
            kind="aiModel"
            :record-id="original?.id"
            :key="form.apiBaseUrl"
            :label="$t('aiModel.apiKey')"
          />
          <a-button :loading="testing" @click="testConnection(form, original)">{{
            $t('aiModel.testConnection')
          }}</a-button>
        </div>
      </a-form-item>
      <div class="field-pair">
        <a-form-item v-if="form.modelType === 'ANTHROPIC'" :label="$t('aiModel.maxTokens')">
          <a-input-number v-model:value="form.maxTokens" :min="1" :max="1000000" :precision="0" />
        </a-form-item>
        <a-form-item v-else :label="$t('aiModel.temperature')" :tooltip="$t('aiModel.temperatureHelp')">
          <a-input-number v-model:value="form.temperature" :step="0.1" :min="0" :max="2" />
        </a-form-item>
        <a-form-item :label="$t('aiModel.timeout')" :tooltip="$t('aiModel.timeoutHelp')">
          <a-input-number v-model:value="form.timeout" :min="10" :max="600" :step="10" />
        </a-form-item>
      </div>
    </template>
  </ConfigPanel>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { message, Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { secretMask } from '../../shared/configSecrets.ts'
import SecretInput from '../components/SecretInput.vue'
import ConfigPanel from '../components/ConfigPanel.vue'
import { getActiveAiModels, testAiModelConfig } from '../api'
import {
  defaultMaxTokens,
  protocols,
  modelDefaults,
  modelEndpoint,
  type ModelProtocol,
} from '../../shared/models.ts'

const { t } = useI18n()
const testing = ref(false)
const protocolOptions = protocols.map((value) => ({ value, label: modelDefaults[value].label }))
const defaults = {
  modelType: 'OPENAI' as ModelProtocol,
  modelName: '',
  apiBaseUrl: modelDefaults.OPENAI.baseUrl as string,
  apiKey: '',
  temperature: 0.7,
  maxTokens: defaultMaxTokens,
  timeout: 120,
  isActive: true,
}
type Model = typeof defaults
type ModelRow = Model & { id: number }

const generation = (row: Model) =>
  row.modelType === 'ANTHROPIC'
    ? t('aiModel.tokenLimit', { count: row.maxTokens || defaultMaxTokens })
    : t('aiModel.temperature') + ' ' + row.temperature

function switchProtocol(form: Model, type: ModelProtocol) {
  if (type === form.modelType) return
  Object.assign(form, { modelType: type, apiBaseUrl: modelDefaults[type].baseUrl, apiKey: '', modelName: '' })
}

function valid(form: Model, original: ModelRow | null) {
  if (!form.modelName.trim() || !modelEndpoint(form.modelType, form.apiBaseUrl)) {
    message.warning(t('aiModel.fillRequired'))
    return false
  }
  const changed =
    original && (original.apiBaseUrl !== form.apiBaseUrl.trim() || original.modelType !== form.modelType)
  if ((form.modelType === 'ANTHROPIC' && !form.apiKey.trim()) || (changed && form.apiKey === secretMask)) {
    message.warning(t('aiModel.keyRequired'))
    return false
  }
  return true
}

function confirmSwitch(active: ModelRow, name: string) {
  return new Promise<boolean>((resolve) => {
    Modal.confirm({
      centered: true,
      title: t('aiModel.confirmAction'),
      content: t('aiModel.conflictMessage', {
        name: active.modelName,
        type: modelDefaults[active.modelType].label,
        next: name,
      }),
      okText: t('aiModel.continueSave'),
      cancelText: t('common.cancel'),
      onOk: () => resolve(true),
      onCancel: () => resolve(false),
    })
  })
}

async function prepareModel(form: Model, original: ModelRow | null) {
  if (!valid(form, original)) return null
  if (!form.isActive) return form
  const { data } = await getActiveAiModels()
  const active: ModelRow | undefined = data[0]
  if (active && active.id !== original?.id && !(await confirmSwitch(active, form.modelName.trim())))
    return null
  return { ...form, expectedActiveId: active?.id ?? null }
}

async function testConnection(form: Model, original: ModelRow | null) {
  if (testing.value || !valid(form, original)) return
  testing.value = true
  try {
    await testAiModelConfig({ ...form, id: original?.id })
    message.success(t('aiModel.testSuccess'))
  } finally {
    testing.value = false
  }
}
</script>

<style scoped>
.test-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.test-row .ant-input-affix-wrapper {
  min-width: 0;
}
</style>
