<template>
  <div class="source-info">
    <span>{{ form.apiUrl }}</span>
    <a :href="docs" target="_blank" rel="noopener noreferrer"
      >{{ $t('common.getApiKey') }} <ExportOutlined
    /></a>
  </div>
  <a-form-item :label="$t(`${kind}.apiKey`)" required>
    <SecretInput
      v-model:value="form.apiKey"
      :kind="kind"
      :record-id="recordId"
      :label="$t(`${kind}.apiKey`)"
    />
  </a-form-item>
  <slot />
  <div class="field-pair">
    <a-form-item :label="$t(`${kind}.interval`)">
      <a-input-number v-model:value="form.requestInterval" :min="1" :max="3600" :precision="0" />
    </a-form-item>
    <a-form-item :label="$t(`${kind}.timeout`)">
      <a-input-number v-model:value="form.timeout" :min="1" :max="1800" :precision="0" />
    </a-form-item>
  </div>
  <a-form-item :label="$t(`${kind}.remark`)">
    <a-textarea v-model:value="form.remark" :maxlength="100" :rows="2" show-count />
  </a-form-item>
</template>

<script setup lang="ts">
import { ExportOutlined } from '@ant-design/icons-vue'
import SecretInput from './SecretInput.vue'
withDefaults(
  defineProps<{
    kind: 'newsSource' | 'marketData'
    recordId?: number
    form: Record<string, any>
    docs: string
  }>(),
  { recordId: undefined },
)
</script>

<style scoped>
.source-info {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 6px;
  margin-bottom: 14px;
  font-size: 0.82rem;
  color: var(--workspace-muted);
}
</style>
