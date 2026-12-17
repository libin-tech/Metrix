<template>
  <ConfigPanel kind="newsSource" :defaults="defaults">
    <template #name="{ record }">{{ record.sourceName }}</template>
    <template #detail="{ record }">
      {{ record.apiUrl }} · {{ $t('config.interval', { seconds: record.requestInterval }) }} ·
      {{ $t('config.timeout', { seconds: record.timeout }) }}
      <div v-if="record.remark">{{ record.remark }}</div>
    </template>
    <template #default="{ form, original }">
      <SourceFields
        :record-id="original?.id"
        kind="newsSource"
        :form="form"
        docs="https://open.bochaai.com"
      />
    </template>
  </ConfigPanel>
</template>

<script setup lang="ts">
import ConfigPanel from '../components/ConfigPanel.vue'
import SourceFields from '../components/SourceFields.vue'

const defaults = {
  sourceName: 'BOCHA',
  apiUrl: 'https://api.bochaai.com',
  apiKey: '',
  requestInterval: 60,
  timeout: 60,
  remark: '',
  isActive: true,
}
</script>
