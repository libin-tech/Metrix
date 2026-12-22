<template>
  <div>
    <div class="quant-actions st-filter">
      <a-checkbox :checked="strategy.excludeSt !== false" :title="t('quant.excludeStNote')"
        @change="strategy.excludeSt = $event.target.checked">{{ t('quant.excludeSt') }}</a-checkbox>
    </div>
    <FactorEditor :group="strategy.conditions" :intraday="strategy.mode === 'tail'" />
    <a-divider />
    <div class="quant-form">
      <label class="quant-field"
        ><span>{{ t('quant.sort') }}</span
        ><a-select
          v-model:value="strategy.sort.factor"
          :options="sortFactors"
          show-search
          option-filter-prop="label"
      /></label>
      <label class="quant-field"
        ><span>{{ t('quant.operations') }}</span
        ><a-segmented v-model:value="strategy.sort.direction" :options="directions"
      /></label>
      <label class="quant-field"
        ><span>{{ t('quant.limit') }}</span
        ><a-input-number v-model:value="strategy.limit" :min="1" :max="strategy.mode === 'tail' ? 5 : 1000"
      /></label>
      <label class="quant-field"
        ><span>{{ t('quant.market') }}</span
        ><a-select v-model:value="strategy.markets" mode="multiple" :options="markets"
      /></label>
      <label class="quant-field"
        ><span>{{ t('quant.stockPool') }}</span
        ><a-input v-model:value="codes" :placeholder="t('quant.codeList')"
      /></label>
    </div>
    <a-divider />
    <header class="weight-header">
      <h3>{{ t('quant.weights') }}</h3>
      <a-checkbox v-if="strategy.weights.length" v-model:checked="strategy.sizeNeutral" :title="t('quant.sizeNeutralNote')">{{ t('quant.sizeNeutral') }}</a-checkbox>
      <a-button
        size="small"
        @click="strategy.weights.push({ factor: 'return20', weight: 10, direction: 'desc' })"
        >{{ t('quant.addWeight') }}</a-button
      >
    </header>
    <div v-for="(weight, index) in strategy.weights" :key="index" class="weight-row">
      <a-select
        v-model:value="weight.factor"
        :options="scoreFactors"
        show-search
        option-filter-prop="label"
      />
      <a-input-number v-model:value="weight.weight" :min="1" :max="100" />
      <a-select v-model:value="weight.direction" :options="directions" />
      <a-button danger type="text" @click="strategy.weights.splice(index, 1)">{{
        t('quant.delete')
      }}</a-button>
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { factors, type StrategyDefinition } from '../../../shared/quant.ts'
import FactorEditor from './FactorEditor.vue'

const props = defineProps<{ strategy: StrategyDefinition }>()
const codes = defineModel<string>('codes', { default: '' })
const { t } = useI18n()
const sortFactors = computed(() =>
  factors
    .filter((factor) => props.strategy.mode === 'tail' || factor.category !== 'intraday')
    .map((factor) => ({ value: factor.key, label: t('quant.factors.' + factor.key) })),
)
const scoreFactors = computed(() =>
  sortFactors.value.filter((option) => factors.find((factor) => factor.key === option.value)?.kind === 'number'),
)
const directions = computed(() => ['asc', 'desc'].map((value) => ({ value, label: t('quant.' + value) })))
const markets = ['SH', 'SZ', 'BJ'].map((value) => ({ value, label: value }))
</script>
<style scoped>
.st-filter { margin-bottom: 12px; }
.weight-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 10px;
}
.weight-header h3 {
  font-size: 15px;
  margin: 0;
}
.weight-row {
  display: flex;
  gap: 8px;
  margin-bottom: 8px;
  flex-wrap: wrap;
}
.weight-row > .ant-select:first-child {
  min-width: 200px;
}
.weight-row > .ant-select {
  min-width: 100px;
}
</style>
