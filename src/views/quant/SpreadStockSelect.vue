<template>
  <a-select
    :value="stock?.stockCode"
    :options="options"
    :placeholder="t('quant.spreadAnalysis.stockSearch')"
    :aria-label="label"
    :filter-option="false"
    show-search
    allow-clear
    :loading="loading"
    @search="search"
    @change="selectStock"
  >
    <template #notFoundContent>
      <a-spin v-if="loading" size="small" />
      <span v-else>{{ t(notFound) }}</span>
    </template>
  </a-select>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ResearchStock } from '../../../shared/research'
import { quantApi } from '../../api'

const props = withDefaults(defineProps<{ label?: string }>(), { label: '' })
const stock = defineModel<ResearchStock>()
const { t } = useI18n()
const candidates = ref<ResearchStock[]>([])
const loading = ref(false)
const notFound = ref('quant.spreadAnalysis.searchHint')
let timer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | undefined

const available = computed(
  () =>
    new Map(
      [...(stock.value ? [stock.value] : []), ...candidates.value].map((item) => [item.stockCode, item]),
    ),
)
const options = computed(() =>
  [...available.value.values()].map((item) => ({
    value: item.stockCode,
    label: item.stockName === item.stockCode ? item.stockCode : `${item.stockName} · ${item.stockCode}`,
  })),
)
const label = computed(() => props.label || t('quant.spreadAnalysis.stockSearch'))

function cancel() {
  clearTimeout(timer)
  request?.abort()
  request = undefined
  loading.value = false
}

function search(input: string) {
  cancel()
  const term = input
    .trim()
    .toUpperCase()
    .replace(/^(SH|SZ|BJ)(\d{6})$/, '$2.$1')
  const explicit = /^(?:6\d{5}\.SH|[03]\d{5}\.SZ|\d{6}\.BJ)$/.test(term)
    ? [{ stockCode: term, stockName: term, market: term.slice(-2) }]
    : []
  candidates.value = explicit
  notFound.value = 'quant.spreadAnalysis.searchHint'
  if (!term) return
  loading.value = true
  const controller = new AbortController()
  request = controller
  timer = setTimeout(async () => {
    try {
      const { data } = await quantApi.priceSpreadStocks(term, controller.signal)
      if (controller.signal.aborted) return
      candidates.value = data.length ? data : explicit
      notFound.value = 'quant.spreadAnalysis.noMatches'
    } catch {
      if (!controller.signal.aborted) notFound.value = 'quant.spreadAnalysis.searchFailed'
    } finally {
      if (!controller.signal.aborted) loading.value = false
    }
  }, 200)
}

function selectStock(code: string | undefined) {
  stock.value = code ? available.value.get(code) : undefined
  cancel()
  candidates.value = []
  notFound.value = 'quant.spreadAnalysis.searchHint'
}

onBeforeUnmount(cancel)
</script>
