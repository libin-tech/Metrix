<template>
  <a-form-item :label="t('quant.strategyName')" required>
    <a-input v-model:value="strategy.name" :maxlength="120" />
  </a-form-item>
  <a-form-item :label="t('quant.strategyDescription')" required>
    <a-textarea v-model:value="strategy.description" :maxlength="2000" :rows="2" />
  </a-form-item>
  <a-form-item :label="t('quant.custom')" required>
    <StrategyConditions :strategy="strategy" v-model:codes="codes" />
  </a-form-item>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { StrategyDefinition } from '../../shared/quant'
import StrategyConditions from '../views/quant/StrategyConditions.vue'
withDefaults(defineProps<{ strategy: StrategyDefinition }>(), {})
const codes = defineModel<string>('codes', { default: '' })
const { t } = useI18n()
</script>
