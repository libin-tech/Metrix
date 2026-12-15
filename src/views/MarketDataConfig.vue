<template>
  <div class="config-container">
    <div class="config-header">
      <h3>{{ $t('marketData.title') }}</h3>
      <a-button type="primary" @click="openForm()">{{ $t('config.add') }}</a-button>
    </div>

    <a-table
      :dataSource="configs"
      :columns="columns"
      :scroll="scroll"
      table-layout="fixed"
      row-key="id"
      bordered
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'sourceName'">
          <a-tag color="blue">{{
            record.sourceName === 'FUYAO' ? $t('marketData.fuyaoName') : record.sourceName
          }}</a-tag>
        </template>
        <template v-if="column.key === 'apiKey'">{{ record.apiKey || '—' }}</template>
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
      :title="editingId != null ? $t('config.editTitle') : $t('config.addTitle')"
      v-model:open="showAddModal"
      @ok="saveConfig"
      :confirm-loading="saving"
      @cancel="closeForm"
    >
      <a-form :model="form" layout="vertical">
        <a-alert type="info" show-icon style="margin-bottom: 16px">
          <template #message>
            {{ $t('marketData.fuyaoOnly') }}
            <a href="https://fuyao.aicubes.cn/docs/" target="_blank" rel="noopener noreferrer"
              >fuyao.aicubes.cn</a
            >
            {{ $t('common.getApiKey') }}
          </template>
        </a-alert>
        <a-form-item :label="$t('marketData.sourceType')">
          <a-input :value="$t('marketData.fuyaoName')" disabled />
        </a-form-item>
        <a-form-item :label="$t('marketData.apiUrl')">
          <a-input v-model:value="form.apiUrl" disabled />
        </a-form-item>
        <a-form-item :label="$t('marketData.apiKey')" required>
          <a-input-password v-model:value="form.apiKey" />
        </a-form-item>
        <a-form-item :label="$t('marketData.dataType')">
          <a-select v-model:value="form.dataType">
            <a-select-option value="STOCK_QUOTE">STOCK_QUOTE</a-select-option>
            <a-select-option value="INDEX">INDEX</a-select-option>
            <a-select-option value="FUTURE">FUTURE</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item :label="$t('marketData.gap')" :extra="$t('marketData.gapHint')">
          <a-input-number
            v-model:value="form.requestGapMs"
            :min="0"
            :max="maxRequestGapMs"
            :precision="0"
            :step="100"
          />
        </a-form-item>
        <a-form-item :label="$t('marketData.interval')">
          <a-input-number v-model:value="form.requestInterval" :min="1" :max="3600" :precision="0" />
        </a-form-item>
        <a-form-item :label="$t('marketData.timeout')">
          <a-input-number v-model:value="form.timeout" :min="1" :max="1800" :precision="0" />
        </a-form-item>
        <a-form-item :label="$t('marketData.remark')">
          <a-textarea v-model:value="form.remark" :maxlength="100" :rows="2" show-count />
        </a-form-item>
        <a-form-item :label="$t('config.enable')">
          <a-switch v-model:checked="form.isActive" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import { onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  createMarketDataConfig,
  deleteMarketDataConfig,
  getMarketDataConfigs,
  updateMarketDataConfig,
} from '../api'
import { message, Modal } from 'ant-design-vue'
import { useDataSourceTable } from '../composables/useDataSourceTable'
import { fuyaoDefaults, maxRequestGapMs } from '../../shared/fuyao.ts'

const { t } = useI18n()
const { columns, scroll } = useDataSourceTable(t, 'marketData')
const defaults = () => ({
  ...fuyaoDefaults,
  sourceName: 'FUYAO',
  apiKey: '',
  dataType: 'STOCK_QUOTE',
  remark: '',
  isActive: true,
})
type MarketSettings = ReturnType<typeof defaults>
type MarketRow = MarketSettings & { id: number }
const configs = ref<MarketRow[]>([])
const showAddModal = ref(false)
const editingId = ref<number | null>(null)
const saving = ref(false)
const form = reactive(defaults())

const loadConfigs = async () => {
  try {
    const response = await getMarketDataConfigs()
    configs.value = response.data.map((row: MarketRow) => ({ ...defaults(), ...row }))
  } catch (error) {
    message.error(t('config.loadFailed'))
  }
}

function openForm(row?: MarketRow) {
  const initial = defaults()
  const fields = (Object.keys(initial) as (keyof MarketSettings)[]).map((key) => [
    key,
    row?.[key] ?? initial[key],
  ])
  Object.assign(form, Object.fromEntries(fields))
  editingId.value = row?.id ?? null
  showAddModal.value = true
}

function closeForm() {
  showAddModal.value = false
  editingId.value = null
  Object.assign(form, defaults())
}

async function saveConfig() {
  if (saving.value) return
  if (!form.apiKey.trim()) return message.warning(t('marketData.keyRequired'))
  const numbers = [form.requestGapMs, form.requestInterval, form.timeout]
  if (!numbers.every(Number.isInteger)) return message.warning(t('marketData.timingRequired'))
  saving.value = true
  try {
    if (editingId.value != null) {
      await updateMarketDataConfig(editingId.value, form)
    } else {
      await createMarketDataConfig(form)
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
        await deleteMarketDataConfig(id)
        loadConfigs()
        message.success(t('config.deleteSuccess'))
      } catch (error) {
        message.error(t('config.deleteFailed'))
      }
    },
  })
}

onMounted(loadConfigs)
</script>
