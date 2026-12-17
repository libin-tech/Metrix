<template>
  <ConfigPanel kind="marketData" :defaults="defaults" :prepare="validate" @changed="clearHomeCache">
    <template #name>{{ $t('marketData.fuyaoName') }}</template>
    <template #detail="{ record }">
      <div>{{ record.dataType }} · {{ record.apiUrl }}</div>
      {{ $t('marketData.timing', { gap: record.requestGapMs, seconds: record.requestInterval }) }} ·
      {{ $t('config.timeout', { seconds: record.timeout }) }}
      <div v-if="record.remark">{{ record.remark }}</div>
    </template>
    <template #default="{ form, original }">
      <SourceFields
        :record-id="original?.id"
        kind="marketData"
        :form="form"
        docs="https://fuyao.aicubes.cn/docs/"
      >
        <div class="field-pair">
          <a-form-item :label="$t('marketData.dataType')">
            <a-select v-model:value="form.dataType" :options="dataTypes" />
          </a-form-item>
          <a-form-item :label="$t('marketData.gap')" :tooltip="$t('marketData.gapHint')">
            <a-input-number
              v-model:value="form.requestGapMs"
              :min="0"
              :max="maxRequestGapMs"
              :precision="0"
              :step="100"
            />
          </a-form-item>
        </div>
      </SourceFields>
    </template>
  </ConfigPanel>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import ConfigPanel from '../components/ConfigPanel.vue'
import SourceFields from '../components/SourceFields.vue'
import { clearHomeCache } from '../composables/homeCache'
import { fuyaoDefaults, maxRequestGapMs } from '../../shared/fuyao.ts'

const { t } = useI18n()
const dataTypes = ['STOCK_QUOTE', 'INDEX', 'FUTURE'].map((value) => ({ value }))
const defaults = {
  ...fuyaoDefaults,
  sourceName: 'FUYAO',
  apiKey: '',
  dataType: 'STOCK_QUOTE',
  remark: '',
  isActive: true,
}

function validate(form: typeof defaults) {
  if (!form.apiKey.trim()) {
    message.warning(t('marketData.keyRequired'))
    return null
  }
  if (![form.requestGapMs, form.requestInterval, form.timeout].every(Number.isInteger)) {
    message.warning(t('marketData.timingRequired'))
    return null
  }
  return form
}
</script>
