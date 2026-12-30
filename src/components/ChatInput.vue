<template>
  <div class="input-wrap">
    <div v-if="stocks.length" id="chat-stocks" class="suggest" role="listbox" :aria-label="t('chat.stockHints')">
      <button v-for="(stock, i) in stocks" :id="'chat-stock-' + i" :key="stock.stockCode"
        role="option" type="button" :aria-selected="i === active" tabindex="-1"
        @mousedown.prevent @click="choose(i)">
        <strong>{{ stock.stockName }}</strong><span>{{ stock.stockCode }}</span>
      </button>
    </div>
    <a-textarea ref="field" v-model:value="text" :auto-size="{ minRows: 2, maxRows: 6 }" :maxlength="2000"
      :placeholder="placeholder" :aria-label="placeholder" aria-autocomplete="list"
      :aria-controls="stocks.length ? 'chat-stocks' : undefined"
      :aria-activedescendant="active >= 0 ? 'chat-stock-' + active : undefined"
      @input="suggest" @compositionend="suggest" @blur="clear" @click="clear" @keydown="handle" />
  </div>
</template>
<script setup lang="ts">
import { ref, nextTick, onBeforeUnmount, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { searchStocks } from '../api'
import { stockCompletion } from '../composables/chatReading'
const props = withDefaults(defineProps<{ placeholder: string; busy?: boolean }>(), { busy: false })
const emit = defineEmits<{ send: [] }>()
const text = defineModel<string>({ required: true })
const { t } = useI18n()
const field = ref()
const stocks = ref<{ stockName: string; stockCode: string }[]>([])
const active = ref(-1)
let timer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | undefined
let selection: ReturnType<typeof stockCompletion>
let input: HTMLTextAreaElement | undefined
function clear() {
  clearTimeout(timer)
  request?.abort()
  stocks.value = []
  active.value = -1
}
function suggest(event: InputEvent | CompositionEvent) {
  clear()
  if (props.busy || ('isComposing' in event && event.isComposing)) return
  input = event.target as HTMLTextAreaElement
  const current = input.value
  const part = stockCompletion(current, input.selectionStart)
  if (!part) return
  selection = part
  timer = setTimeout(async () => {
    request = new AbortController()
    const { signal } = request
    const result = await searchStocks(part.term, signal).catch(() => null)
    if (!result || signal.aborted || current !== text.value) return
    stocks.value = result.data.filter((stock: {stockCode: string}) => /\.S[HZ]$/.test(stock.stockCode)).slice(0, 5)
  }, 180)
}
function choose(index: number) {
  const stock = stocks.value[index]
  if (!input || !selection || !stock || input.selectionStart !== selection.end) return clear()
  const prefix = text.value.slice(0, selection.start) + stock.stockName + ' (' + stock.stockCode + ') '
  const next = prefix + text.value.slice(selection.end)
  clear()
  if (next.length > 2000) return
  text.value = next
  nextTick(() => {
    input?.focus()
    input?.setSelectionRange(prefix.length, prefix.length)
  })
}
function handle(event: KeyboardEvent) {
  if (event.isComposing || event.keyCode === 229) return
  if (stocks.value.length && ['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault()
    const n = stocks.value.length
    active.value = event.key === 'ArrowUp' ? (active.value <= 0 ? n - 1 : active.value - 1) : (active.value + 1) % n
    return
  }
  if (event.key === 'Escape' || event.key === 'ArrowLeft' || event.key === 'ArrowRight') return clear()
  if (event.key !== 'Enter' || event.shiftKey) return
  event.preventDefault()
  if (active.value >= 0) return choose(active.value)
  clear()
  if (!props.busy) emit('send')
}
watch(() => props.busy, clear)
onBeforeUnmount(clear)
defineExpose({ focus: () => field.value?.focus() })
</script>
<style scoped>
.input-wrap { position: relative; }
.suggest {
  display: grid;
  position: absolute;
  bottom: calc(100% + 12px);
  z-index: 5;
  width: min(100%, 20rem);
  border: 1px solid var(--workspace-line);
  box-shadow: var(--workspace-shadow);
  border-radius: var(--workspace-radius);
  padding: 5px;
  background: var(--workspace-surface);
}
button { border: 0; border-radius: var(--workspace-control-radius); font: inherit; font-size: .85rem; background: transparent; color: inherit; cursor: pointer; padding: 8px; display: flex; justify-content: space-between; }
button[aria-selected=true], button:hover { background: var(--workspace-soft-accent); color: var(--workspace-accent); }
span { color: var(--workspace-muted); font-variant-numeric: tabular-nums; }
</style>
