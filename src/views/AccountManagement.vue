<template>
  <ConfigPanel
    kind="accounts"
    :defaults="defaults"
    :prepare="prepareAccount"
    add-title="accountManagement.addAccount"
    edit-title="accountManagement.editAccount"
    empty-text="accountManagement.noData"
    delete-message="accountManagement.confirmDeleteCascade"
  >
    <template #name="{ record }">{{ record.brokerName }}</template>
    <template #detail="{ record }">
      <div v-if="record.accountNumber">{{ record.accountNumber }}</div>
      <div v-if="record.remark">{{ record.remark }}</div>
      <small
        >{{ $t('accountManagement.createTime') }} {{ record.createTime }} ·
        {{ $t('accountManagement.updateTime') }} {{ record.updateTime }}</small
      >
    </template>
    <template #default="{ form }">
      <a-form-item :label="$t('accountManagement.brokerName')" required>
        <a-input
          v-model:value="form.brokerName"
          :maxlength="10"
          :placeholder="$t('accountManagement.brokerNamePlaceholder')"
          show-count
        />
      </a-form-item>
      <a-form-item :label="$t('accountManagement.accountNumber')">
        <a-input
          v-model:value="form.accountNumber"
          :maxlength="30"
          :placeholder="$t('accountManagement.accountNumberPlaceholder')"
          show-count
        />
      </a-form-item>
      <div class="field-pair">
        <a-form-item name="totalPrincipal" :label="$t('accountManagement.totalPrincipal')">
          <a-input-number
            v-model:value="form.totalPrincipal"
            string-mode
            :min="0"
            :max="maxAccountAmount"
            :precision="2"
          />
        </a-form-item>
        <a-form-item name="realizedProfitLoss" :label="$t('accountManagement.realizedProfitLoss')">
          <a-input-number
            v-model:value="form.realizedProfitLoss"
            string-mode
            :min="-maxAccountAmount"
            :max="maxAccountAmount"
            :precision="2"
          />
        </a-form-item>
      </div>
      <a-form-item :label="$t('accountManagement.remark')">
        <a-input
          v-model:value="form.remark"
          :maxlength="50"
          :placeholder="$t('accountManagement.remarkPlaceholder')"
          show-count
        />
      </a-form-item>
    </template>
  </ConfigPanel>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import ConfigPanel from '../components/ConfigPanel.vue'

const { t } = useI18n()
const maxAccountAmount = 9_999_999_999_999.99
const defaults = {
  brokerName: '',
  accountNumber: '',
  totalPrincipal: '0',
  realizedProfitLoss: '0',
  remark: '',
}

function prepareAccount(form: typeof defaults) {
  if (!form.brokerName.trim()) {
    message.warning(t('accountManagement.brokerNameRequired'))
    return null
  }
  return {
    brokerName: form.brokerName.trim(),
    accountNumber: form.accountNumber.trim() || null,
    totalPrincipal: form.totalPrincipal || '0',
    realizedProfitLoss: form.realizedProfitLoss || '0',
    remark: form.remark.trim() || null,
  }
}
</script>
