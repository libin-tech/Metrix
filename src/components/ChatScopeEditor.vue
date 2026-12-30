<template>
  <div class="scope">
    <button type="button" :title="summary" @click="edit">
      <EditOutlined /><strong>{{ t('chat.editScope') }}</strong
      ><span>{{ summary }}</span>
    </button>
    <a-modal
      v-model:open="open"
      :title="t('chat.editScope')"
      :ok-text="t('chat.runScope')"
      :ok-button-props="{ disabled: !valid }"
      @ok="run"
      destroy-on-close
    >
      <div class="fields">
        <strong>{{ t('chat.scopeStocks') }}</strong>
        <div class="picks">
          <a-tag
            v-for="(stock, i) in stocks"
            :key="stock.code"
            closable
            @close.prevent="stocks.splice(i, 1)"
            >{{ stock.name }}</a-tag
          >
        </div>
        <SpreadStockSelect v-if="stocks.length < 4" :key="stocks.length" @update:model-value="add" />
        <small v-if="error" role="alert">{{ t('chat.invalidStock') }}</small>
        <strong>{{ t('chat.dimensions') }}</strong>
        <a-checkbox-group v-model:value="tools" :options="options" />
        <small v-if="tools.includes('spread') && stocks.length < 2">{{ t('chat.pairRequired') }}</small>
        <strong>{{ t('marketWorkbench.range') }}</strong>
        <div class="period">
          <a-select
            v-model:value="unit"
            :aria-label="t('marketWorkbench.range')"
            :options="units"
            @change="count = unit === 'years' ? 3 : 60"
          />
          <a-input-number
            v-if="unit !== 'default'"
            v-model:value="count"
            :min="1"
            :max="limit"
            :precision="0"
            :aria-label="t('chat.rangeCount')"
          />
        </div>
        <template v-if="tools.includes('financial')">
          <strong>{{ t('chat.basis') }}</strong>
          <a-select v-model:value="mode" :aria-label="t('chat.basis')" :options="modes" />
        </template>
      </div>
    </a-modal>
  </div>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { EditOutlined } from '@ant-design/icons-vue'
import { researchTools, type ChatQuery, type ChatScope, type ChatStock } from '../../shared/chat'
import type { ResearchStock } from '../../shared/research'
import SpreadStockSelect from '../views/quant/SpreadStockSelect.vue'

const props = withDefaults(defineProps<{ scope: ChatScope }>(), {})
const emit = defineEmits<{ run: [query: ChatQuery, text: string] }>()
const { t } = useI18n()
const open = ref(false)
const stocks = ref<ChatStock[]>([])
const tools = ref<ChatQuery['tools']>([])
const unit = ref<'default' | 'years' | 'days'>('default')
const count = ref(1)
const mode = ref<ChatQuery['mode'] | 'annual'>('cumulative')
const error = ref(false)
const limit = computed(() => (unit.value === 'years' ? 5 : 1250))
const options = computed(() => researchTools.map((value) => ({ value, label: t('chat.panels.' + value) })))
const units = computed(() =>
  ['default', 'years', 'days'].map((value) => ({ value, label: t('chat.rangeUnits.' + value) })),
)
const modes = computed(() =>
  ['cumulative', 'quarter', 'ttm', 'annual'].map((value) => ({
    value,
    label: t(value === 'annual' ? 'chat.annual' : 'brief.' + value),
  })),
)
const valid = computed(
  () =>
    stocks.value.length &&
    tools.value.length &&
    (!tools.value.includes('spread') || stocks.value.length >= 2) &&
    (unit.value === 'default' ||
      (Number.isInteger(count.value) && count.value > 0 && count.value <= limit.value)),
)
function describe(selected: ChatStock[], scope: Pick<ChatScope, 'tools' | 'range' | 'mode' | 'annual'>) {
  const period = scope.range ? scope.range.count + ' ' + t('chat.rangeUnits.' + scope.range.unit) : ''
  const basis = scope.tools.includes('financial')
    ? t(scope.annual ? 'chat.annual' : 'brief.' + scope.mode)
    : ''
  return [
    selected.map((s) => s.name).join(' / '),
    period,
    ...scope.tools.map((tool) => t('chat.panels.' + tool)),
    basis,
  ]
    .filter(Boolean)
    .join(' · ')
}
const summary = computed(() => describe(props.scope.stocks, props.scope))
function edit() {
  const scope = props.scope
  stocks.value = [...scope.stocks]
  tools.value = researchTools.filter((tool) => scope.tools.includes(tool))
  unit.value = scope.range?.unit ?? 'default'
  count.value = scope.range?.count ?? 1
  mode.value = scope.annual ? 'annual' : scope.mode
  error.value = false
  open.value = true
}
function add(stock?: ResearchStock) {
  if (!stock) return
  error.value =
    !/^\d{6}\.S[HZ]$/.test(stock.stockCode) || stocks.value.some((s) => s.code === stock.stockCode)
  if (!error.value) stocks.value.push({ name: stock.stockName, code: stock.stockCode })
}
function run() {
  if (!valid.value) return
  const criteria: ChatQuery = {
    codes: stocks.value.map((s) => s.code),
    tools: [...tools.value],
    range: unit.value === 'default' ? undefined : { unit: unit.value, count: count.value },
    mode: mode.value === 'annual' ? 'cumulative' : mode.value,
    annual: mode.value === 'annual',
  }
  open.value = false
  emit('run', criteria, t('chat.scopeQuestion', { scope: describe(stocks.value, criteria) }))
}
</script>
<style scoped>
.scope {
  min-width: 0;
  margin-bottom: 4px;
}
.scope button {
  display: flex;
  align-items: center;
  gap: 6px;
  width: 100%;
  color: var(--workspace-accent);
  border: 0;
  background: none;
  cursor: pointer;
  font: inherit;
  font-size: 0.78rem;
  padding: 4px;
}
.scope strong {
  flex-shrink: 0;
}
.scope button span:last-child {
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: var(--workspace-muted);
}
.fields {
  display: grid;
  gap: 9px;
  margin: 14px 0 22px;
}
.fields strong {
  margin-top: 6px;
}
.picks,
.period {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.period :deep(.ant-select) {
  min-width: 10rem;
}
.fields :deep(.ant-checkbox-group) {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
.fields small {
  color: var(--theme-amber);
}
</style>
