<template>
  <div>
    <div class="quant-form">
      <slot />
      <label class="quant-field">
        <span>{{ t('quant.universeFilter') }}</span>
        <a-checkbox
          :checked="form.strategy.excludeSt !== false"
          :title="t('quant.excludeStNote')"
          @change="form.strategy.excludeSt = $event.target.checked"
          >{{ t('quant.excludeSt') }}</a-checkbox
        >
      </label>
      <label class="quant-field"
        ><span>{{ t('quant.start') }}</span
        ><a-input type="date" v-model:value="form.start"
      /></label>
      <label class="quant-field"
        ><span>{{ t('quant.end') }}</span
        ><a-input type="date" v-model:value="form.end"
      /></label>
      <label class="quant-field"
        ><span>{{ t('quant.benchmark') }}</span
        ><a-select v-model:value="form.benchmark" :options="benchmarkOptions"
      /></label>
      <label v-for="item in parameters" :key="item.key" class="quant-field"
        ><span>{{ t('quant.' + item.key) }}</span
        ><a-input-number
          v-model:value="form[item.key]"
          :min="item.min"
          :max="item.max"
          :step="item.step ?? 1"
      /></label>
      <label class="quant-field"
        ><span>{{ t('quant.allocation') }}</span
        ><a-select v-model:value="form.allocation" :options="allocationOptions"
      /></label>
    </div>
    <p class="quant-muted">{{ t('quant.benchmarkMissing') }}</p>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { BacktestParams } from '../../shared/quant'
withDefaults(defineProps<{ form: BacktestParams }>(), {})
const { t } = useI18n()
const parameters = [
  { key: 'initialCash', min: 1000, max: 1e10, step: 10000 },
  { key: 'holdingDays', min: 1, max: 252 },
  { key: 'rebalanceDays', min: 1, max: 252 },
  { key: 'maxPositions', min: 1, max: 100 },
  { key: 'maxWeight', min: 0.1, max: 100 },
  { key: 'commission', min: 0, max: 10, step: 0.01 },
  { key: 'stampDuty', min: 0, max: 10, step: 0.01 },
  { key: 'slippage', min: 0, max: 10, step: 0.01 },
  { key: 'stopLoss', min: 0, max: 100 },
  { key: 'takeProfit', min: 0, max: 100 },
] as const
const benchmarkOptions = [
  { value: '000300.SH', label: 'CSI 300' },
  { value: '000905.SH', label: 'CSI 500' },
  { value: '000852.SH', label: 'CSI 1000' },
]
const allocationOptions = computed(() => [
  { value: 'equal', label: t('quant.equal') },
  { value: 'score', label: t('quant.scoreWeight') },
])
</script>
