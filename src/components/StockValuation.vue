<template>
  <dl class="stock-valuation" :class="{ 'with-pb': showPb }">
    <div>
      <dt>{{ t('marketWorkbench.valuation.peTtm') }}</dt>
      <dd>{{ formatMultiple(valuation?.peTtm) }}</dd>
    </div>
    <div>
      <dt>{{ t('marketWorkbench.valuation.pe') }}</dt>
      <dd>{{ formatMultiple(valuation?.pe) }}</dd>
    </div>
    <div v-if="showPb">
      <dt>{{ t('marketWorkbench.valuation.pb') }}</dt>
      <dd>{{ formatMultiple(valuation?.pb) }}</dd>
    </div>
    <div>
      <dt>{{ t('marketWorkbench.valuation.marketCap') }}</dt>
      <dd :title="marketCap == null ? undefined : currency.format(marketCap)">
        {{ marketCap == null ? '—' : compactCurrency.format(marketCap) }}
      </dd>
    </div>
    <div>
      <dt>{{ t('stockBasic.industry') }}</dt>
      <dd>{{ industry || valuation?.industry || '—' }}</dd>
    </div>
  </dl>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

interface Valuation {
  peTtm?: number | null
  pe?: number | null
  pb?: number | null
  marketCap?: number | null
  industry?: string | null
}

const props = withDefaults(defineProps<{
  valuation?: Valuation | null
  industry?: string
  showPb?: boolean
}>(), { valuation: null, industry: '', showPb: false })

const { t, locale } = useI18n()
const marketCap = computed(() => props.valuation?.marketCap)
const currencyOptions = { style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol' } as const
const currency = computed(() => new Intl.NumberFormat(locale.value, currencyOptions))
const compactCurrency = computed(() => new Intl.NumberFormat(locale.value, {
  ...currencyOptions, notation: 'compact', maximumFractionDigits: 2,
}))

function formatMultiple(value?: number | null) {
  return value == null ? '—' : `${Number(value).toFixed(2)}×`
}
</script>

<style scoped>
.stock-valuation {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px;
  margin: 0;
}
.with-pb { grid-template-columns: repeat(5, minmax(0, 1fr)); }
.stock-valuation div { padding: 5px 6px; overflow-wrap: anywhere; }
.with-pb div { background: var(--workspace-soft-accent); border-radius: var(--workspace-control-radius); }
dt { color: var(--workspace-muted); font-size: 11px; }
dd { margin: 2px 0 0; font-size: .8rem; font-weight: 650; font-variant-numeric: tabular-nums; }
@container (max-width: 480px) {
  .stock-valuation { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .with-pb div:last-child { grid-column: 1 / -1; }
}
</style>
