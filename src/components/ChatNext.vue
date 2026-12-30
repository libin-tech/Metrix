<template>
  <section v-if="stocks.length || suggestions.length || attachment" class="next" :aria-label="t('chat.continue')">
    <div v-if="stocks.length || attachment" class="links">
      <a-select v-if="stocks.length > 1" v-model:value="selected" size="small" :aria-label="t('quant.stock')"
        :options="stocks.map(stock => ({ label: stock.name, value: stock.code }))" />
      <strong v-else-if="stocks.length">{{ stocks[0].name }}</strong>
      <template v-if="stock">
        <RouterLink :to="{ name: 'MarketWorkbench', query: { stock } }">{{ t('chat.viewMarket') }}</RouterLink>
        <RouterLink :to="{ name: 'DeepResearch', query: { stock, section } }">{{ t('menu.deepResearch') }}</RouterLink>
      </template>
      <RouterLink v-if="attachment?.tool === 'screen' && attachment.strategy" :to="{ path: '/quant/backtest', query: { strategy: attachment.strategy } }">
        {{ t('quant.backtest') }}
      </RouterLink>
      <RouterLink v-if="attachment?.tool === 'backtest'" :to="{ path: '/quant/backtest', query: { task: attachment.taskId } }">
        {{ t('chat.viewBacktest') }}
      </RouterLink>
      <RouterLink v-if="attachment?.tool === 'portfolio'" to="/portfolio">{{ t('menu.portfolio') }}</RouterLink>
    </div>
    <div v-if="suggestions.length" class="suggestions">
      <button v-for="item in suggestions" :key="item.key" type="button" :disabled="disabled"
        @click="emit('draft', { question: item.question, attachment: item.attachment })">
        <ArrowUpOutlined aria-hidden="true" />{{ item.question }}
      </button>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { ArrowUpOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { ChatAttachment, ChatSource } from '../../shared/chat'
import { followUps, researchStocks, type ChatDraft } from '../composables/chatResearch'

const props = withDefaults(defineProps<{ question?: string; sources?: ChatSource[]; attachment?: ChatAttachment; disabled?: boolean }>(),
  { question: '', sources: () => [], disabled: false })
const emit = defineEmits<{ draft: [value: ChatDraft] }>()
const { t } = useI18n()
const stocks = computed(() => researchStocks(props.sources))
const selected = ref(stocks.value[0]?.code)
const stock = computed(() => selected.value ?? stocks.value[0]?.code)
const sections: Record<string, string> = { financial: 'dashboard', valuation: 'valuation' }
const section = computed(() => sections[props.sources.find(s => s.stock?.code === stock.value)?.tool ?? ''])
const suggestions = computed(() => followUps(props.sources, props.attachment).map(item => ({
  ...item, question: t('chat.follow.' + item.key, { stock: item.subject }),
})).filter(item => item.question !== props.question).slice(0, 3))
</script>
<style scoped>
.next { margin-block-start: 10px; font-size: .83rem; }
.links, .suggestions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; }
.links { margin-bottom: 9px; color: var(--workspace-muted); }
.links a { color: var(--workspace-accent); }
.links a:hover { text-decoration: underline; }
.links :deep(.ant-select) { min-width: 110px; }
.suggestions { gap: 7px; }
button { display: flex; align-items: baseline; gap: 6px; padding: 7px 10px; color: var(--workspace-ink); background: var(--workspace-raised); border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); cursor: pointer; font: inherit; line-height: 1.5; text-align: start; }
button:hover { background: var(--workspace-soft-accent); }
button .anticon { color: var(--workspace-accent); }
</style>
