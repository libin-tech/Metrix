<template>
  <div class="condition-group">
    <div class="group-tools">
      <strong>{{ t('quant.group') }}</strong>
      <a-segmented v-model:value="group.logic" size="small" :options="logicOptions" />
      <a-button v-if="depth > 0" size="small" type="text" danger @click="emit('remove')">{{
        t('quant.delete')
      }}</a-button>
    </div>
    <template v-for="(item, index) in group.conditions" :key="index">
      <FactorEditor
        v-if="'logic' in item"
        :group="item"
        :depth="depth + 1"
        :intraday="intraday"
        @remove="group.conditions.splice(index, 1)"
      />
      <div v-else class="condition-row">
        <a-select
          :value="item.factor"
          show-search
          option-filter-prop="label"
          :options="factorOptions"
          @change="choose(item, $event)"
        />
        <a-select
          :value="item.operator"
          :options="operatorOptions(item)"
          @change="changeOperator(item, $event)"
        />
        <a-select
          v-if="item.operator !== 'between'"
          :value="item.operand.type"
          :options="operandOptions"
          @change="changeOperand(item, $event)"
        />
        <a-select
          v-if="item.operand.type === 'factor'"
          v-model:value="item.operand.factor"
          show-search
          option-filter-prop="label"
          :options="sameKind(item.factor)"
        />
        <a-select
          v-else-if="kind(item.factor) === 'boolean'"
          v-model:value="item.operand.value"
          :options="boolOptions"
        />
        <a-input
          v-else-if="kind(item.factor) === 'text'"
          v-model:value="item.operand.value"
          :placeholder="t('quant.value')"
        />
        <a-input-number v-else v-model:value="item.operand.value" :placeholder="t('quant.value')" />
        <a-input-number v-if="item.operator === 'between'" v-model:value="item.upper" />
        <a-button
          type="text"
          danger
          @click="group.conditions.splice(index, 1)"
          :aria-label="t('quant.delete')"
          ><DeleteOutlined
        /></a-button>
      </div>
    </template>
    <div class="quant-actions">
      <a-button size="small" @click="group.conditions.push(condition('changePct', 'gte', 0))"
        ><PlusOutlined /> {{ t('quant.addCondition') }}</a-button
      >
      <a-button
        v-if="depth < 4"
        size="small"
        @click="group.conditions.push({ logic: 'and', conditions: [condition('changePct', 'gte', 0)] })"
        >{{ t('quant.addGroup') }}</a-button
      >
    </div>
  </div>
</template>
<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons-vue'
import {
  condition,
  factorByKey,
  factors,
  type FactorCondition,
  type ConditionGroup,
  type Operator,
} from '../../../shared/quant.ts'
const props = withDefaults(defineProps<{ group: ConditionGroup; depth?: number; intraday?: boolean }>(), {
  depth: 0,
  intraday: false,
})
const emit = defineEmits<{ remove: [] }>()
const { t } = useI18n(),
  group = props.group
const kind = (key: string) => factorByKey.get(key)?.kind ?? 'number'
const available = computed(() => factors.filter((f) => props.intraday || f.category !== 'intraday'))
const factorOptions = computed(() =>
  available.value.map((f) => ({
    label: t('quant.categories.' + f.category) + ' · ' + t('quant.factors.' + f.key),
    value: f.key,
  })),
)
const sameKind = (key: string) => factorOptions.value.filter((item) => kind(item.value) === kind(key))
const logicOptions = computed(() => ['and', 'or'].map((value) => ({ label: t('quant.' + value), value })))
const operandOptions = computed(() => [
  { label: t('quant.value'), value: 'value' },
  { label: t('quant.otherFactor'), value: 'factor' },
])
const boolOptions = computed(() => [true, false].map((value) => ({ label: t('quant.' + value), value })))
const operatorOptions = (item: FactorCondition) =>
  (kind(item.factor) === 'number'
    ? ['gte', 'lte', 'gt', 'lt', 'eq', 'ne', 'between']
    : kind(item.factor) === 'text'
      ? ['eq', 'ne', 'contains']
      : ['eq', 'ne']
  ).map((value) => ({ value, label: t('quant.op.' + value) }))
function choose(item: FactorCondition, key: string) {
  const type = kind(key)
  Object.assign(
    item,
    condition(key, type === 'number' ? 'gte' : 'eq', type === 'number' ? 0 : type === 'boolean' ? true : ''),
  )
}
function changeOperator(item: FactorCondition, operator: Operator) {
  item.operator = operator
  if (operator === 'between') {
    item.operand = { type: 'value', value: 0 }
    item.upper = 100
  }
}
function changeOperand(item: FactorCondition, type: 'value' | 'factor') {
  item.operand =
    type === 'factor'
      ? { type: 'factor', factor: sameKind(item.factor)[0].value }
      : {
          type: 'value',
          value: kind(item.factor) === 'number' ? 0 : kind(item.factor) === 'boolean' ? true : '',
        }
}
</script>
<style scoped>
.condition-group {
  border: 1px solid var(--workspace-line);
  border-radius: 8px;
  padding: 12px;
  display: grid;
  gap: 10px;
  min-width: 0;
  background: var(--workspace-surface);
}
.group-tools {
  display: flex;
  align-items: center;
  gap: 10px;
  flex-wrap: wrap;
}
.group-tools strong {
  font-size: 12px;
  color: var(--workspace-muted);
}
.condition-row {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
}
.condition-row > .ant-select:first-child {
  flex: 1;
  min-width: 180px;
}
.condition-row > .ant-select,
.condition-row > .ant-input,
.condition-row > .ant-input-number {
  min-width: 100px;
  flex: 0 1 130px;
}
</style>
