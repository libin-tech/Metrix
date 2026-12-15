<template>
  <section class="valuation-card" aria-labelledby="workbench-valuation-heading" :aria-busy="loading">
    <header>
      <div class="valuation-title">
        <h2 id="workbench-valuation-heading">{{ t('marketWorkbench.valuation.title') }}</h2>
        <a-tooltip v-if="valuation" :title="rangeHint" :trigger="['hover', 'focus']">
          <button type="button" class="valuation-help" :aria-label="rangeHint"><InfoCircleOutlined /></button>
        </a-tooltip>
      </div>
      <small v-if="valuation?.date">{{ t('marketWorkbench.valuation.source', {date: valuation.date}) }}</small>
      <small v-else role="status">{{ t(loading ? 'marketWorkbench.valuation.loading' : 'marketWorkbench.valuation.unavailable') }}</small>
    </header>
    <div class="valuation-grid">
      <dl class="valuation-multiples">
        <div>
          <dt>{{ t('marketWorkbench.valuation.peTtm') }}</dt>
          <dd>{{ formatMultiple(valuation?.peTtm) }}</dd>
        </div>
        <div>
          <dt>{{ t('marketWorkbench.valuation.pb') }}</dt>
          <dd>{{ formatMultiple(valuation?.pb) }}</dd>
        </div>
        <div>
          <dt>{{ t('marketWorkbench.valuation.marketCap') }}</dt>
          <dd :title="valuation?.marketCap == null ? null : priceFormatter.format(valuation.marketCap)">
            {{ valuation?.marketCap == null ? '—' : marketCapFormatter.format(valuation.marketCap) }}
          </dd>
        </div>
      </dl>
      <dl class="valuation-ranges">
        <div v-for="(tier, index) in tiers" :key="tier">
          <dt>{{ t(`marketWorkbench.valuation.${tier}`) }}</dt>
          <dd :title="formatRange(index)">{{ formatRange(index) }}</dd>
        </div>
      </dl>
    </div>
  </section>
</template>

<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {InfoCircleOutlined} from '@ant-design/icons-vue'
import {getMarketWorkbenchValuation} from '../api'

const props = defineProps({thscode: {type: String, default: ''}})
const {t, locale} = useI18n()
const tiers = ['undervalued', 'fair', 'optimistic', 'overvalued']
const valuation = ref(null)
const loading = ref(false)
const hasRanges = computed(() => valuation.value?.priceCutoffs?.length === tiers.length - 1)
const rangeHint = computed(() => t(hasRanges.value ? 'marketWorkbench.valuation.method' : 'marketWorkbench.valuation.insufficient'))
const priceFormatter = computed(() => new Intl.NumberFormat(locale.value, {
  style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol'
}))
const marketCapFormatter = computed(() => new Intl.NumberFormat(locale.value, {
  style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 2
}))

function formatMultiple(value) {
  return value == null ? '—' : `${Number(value).toFixed(2)}×`
}

function formatRange(index) {
  if (!hasRanges.value) return '—'
  const prices = valuation.value.priceCutoffs
  const lower = prices[index - 1]
  const upper = prices[index]
  if (lower == null) return t('marketWorkbench.valuation.below', {upper: priceFormatter.value.format(upper)})
  if (upper == null) return t('marketWorkbench.valuation.above', {lower: priceFormatter.value.format(lower)})
  return t('marketWorkbench.valuation.between', {
    lower: priceFormatter.value.format(lower),
    upper: priceFormatter.value.format(upper)
  })
}

watch(() => props.thscode, async (thscode, _previous, onCleanup) => {
  valuation.value = null
  loading.value = Boolean(thscode)
  if (!thscode) return

  const request = new AbortController()
  onCleanup(() => request.abort())
  try {
    const response = await getMarketWorkbenchValuation(thscode, request.signal)
    if (!request.signal.aborted) valuation.value = response.data
  } catch {
    if (!request.signal.aborted) valuation.value = null
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}, {immediate: true})
</script>

<style scoped>
.valuation-card { container-type: inline-size; }
header { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 2px 7px; }
.valuation-title { display: flex; align-items: center; gap: 4px; }
h2 { margin: 0; font-size: .9rem; font-weight: 670; }
.valuation-help {
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 0;
  border-radius: var(--workspace-control-radius);
  background: transparent;
  color: var(--workspace-muted);
  cursor: help;
}
.valuation-help:hover, .valuation-help:focus-visible { color: var(--workspace-accent); }
small, dt { color: var(--workspace-muted); font-size: 11px; }
.valuation-grid { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 4fr); gap: 5px; }
dl { display: grid; gap: 4px; margin: 0; }
.valuation-multiples { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.valuation-ranges { grid-template-columns: repeat(4, minmax(0, 1fr)); }
dl div { min-width: 0; padding: 5px 6px; background: var(--workspace-raised); border-radius: var(--workspace-control-radius); }
.valuation-multiples div { background: var(--workspace-soft-accent); }
dd { margin: 2px 0 0; font-size: .75rem; font-weight: 650; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

@container (max-width: 620px) {
  .valuation-grid { grid-template-columns: minmax(0, 1fr); }
  .valuation-ranges { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
