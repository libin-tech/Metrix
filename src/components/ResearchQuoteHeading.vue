<template>
  <div class="quote-heading">
    <div><h3>{{ title }}</h3><small>{{ asOf }}</small></div>
    <div v-if="price != null" class="last-price" :class="changeClass(change ?? 0)">
      <strong>{{ formatPrice(price) }}</strong>
      <span v-if="change != null">{{ signedPercent(change) }}</span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { changeClass, formatPrice, signedPercent } from '../composables/dailyCandles'

withDefaults(defineProps<{
  title: string
  asOf?: string
  price?: number | null
  change?: number | null
}>(), { asOf: '', price: null, change: null })
</script>

<style scoped>
.quote-heading { display: flex; flex-wrap: wrap; gap: 7px; align-items: center; justify-content: space-between; }
h3 { margin: 0 0 2px; font-size: 1rem; }
small { color: var(--workspace-muted); font-size: .82rem; }
.last-price { display: flex; align-items: baseline; gap: 8px; font-variant-numeric: tabular-nums; }
.last-price strong { font-size: 1.75rem; }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }
</style>
