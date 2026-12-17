<template>
  <ConfigPanel kind="notification" :defaults="defaults">
    <template #name="{ record }">{{ record.channelType }}</template>
    <template #detail="{ record }">{{ $t('notification.webhookUrl') }} · {{ record.webhookUrl }}</template>
    <template #default="{ form, original }">
      <a-form-item :label="$t('notification.channelType')">
        <a-input :value="form.channelType" disabled />
      </a-form-item>
      <a-form-item :label="$t('notification.webhookUrl')" required>
        <SecretInput
          v-model:value="form.webhookUrl"
          kind="notification"
          :record-id="original?.id"
          field="webhookUrl"
          :label="$t('notification.webhookUrl')"
        />
      </a-form-item>
      <a-form-item :label="$t('notification.secret')">
        <SecretInput
          v-model:value="form.secret"
          kind="notification"
          :record-id="original?.id"
          field="secret"
          :label="$t('notification.secret')"
        />
      </a-form-item>
    </template>
  </ConfigPanel>
</template>

<script setup lang="ts">
import SecretInput from '../components/SecretInput.vue'
import ConfigPanel from '../components/ConfigPanel.vue'

const defaults = { channelType: 'FEISHU', webhookUrl: '', secret: '', isActive: true }
</script>
