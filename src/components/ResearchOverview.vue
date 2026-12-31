<template>
  <div class="overview">
    <section class="profile">
      <h3>{{ t('deepResearch.companyInfo') }}</h3>
      <ResearchFeedState :pending="profile.pending.value" :failed="profile.failed.value"
        :empty="!company" @retry="profile.reload">
        <dl v-if="company">
          <div v-for="field in profileFields" :key="field">
            <dt>{{ t('deepResearch.' + field) }}</dt><dd>{{ company[field] || '—' }}</dd>
          </div>
        </dl>
        <template v-if="company?.business">
          <h4>{{ t('deepResearch.business') }}</h4><p>{{ company.business }}</p>
        </template>
        <template v-if="company?.description">
          <h4>{{ t('deepResearch.description') }}</h4><p>{{ company.description }}</p>
        </template>
      </ResearchFeedState>
    </section>
    <section class="quote">
      <ResearchQuoteHeading :title="t('marketWorkbench.priceTrend')" :as-of="quote?.dataTime"
        :price="quote?.quote.lastPrice" :change="quote?.quote.changePct" />
      <div class="quote-metrics">
        <div v-for="item in metrics" :key="item.label">
          <span>{{ t('deepResearch.' + item.label) }}</span><strong>{{ item.value }}</strong>
        </div>
      </div>
      <div v-if="valuationDate" class="quote-date">{{ t('deepResearch.valuationAsOf', { date: valuationDate }) }}</div>
      <ResearchFeedState v-if="!quoteChecking" :pending="loading" :failed="failure" :empty="!bars.length" @retry="loadQuote">
        <a-segmented v-model:value="range" :options="ranges" :aria-label="t('marketWorkbench.range')" />
        <DailyCandlestickChart
          v-model:range-start="start"
          :bars="bars"
          :range-count="range"
          :label="t('marketWorkbench.chartKeyboardHint')"
          zoomable
          @zoom="zoom"
        />
        <small>{{ quote?.historySource || t('deepResearch.quoteSource') }} · {{ t('deepResearch.forwardAdjusted') }}</small>
      </ResearchFeedState>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useResearchFeed } from '../composables/useResearchFeed'
import { useResearchQuote } from '../composables/useResearchSnapshot'
import { formatPrice, formatQuoteAmount, withDailyChanges } from '../composables/dailyCandles'
import ResearchQuoteHeading from './ResearchQuoteHeading.vue'
import DailyCandlestickChart from './DailyCandlestickChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t } = useI18n()
const code = toRef(props, 'code')
const profile = useResearchFeed(ref('profile'), code)
const company = profile.result
const profileFields = ['name', 'industry', 'exchange', 'listedOn', 'headquarters'] as const
const { result: quote, checking: quoteChecking, pending: loading, failed: failure, reload: loadQuote } = useResearchQuote(code)
const { result: valuation } = useResearchFeed(ref('valuationSnapshot'), code)
const range = ref(63)
const start = ref(0)
const counts = [21, 63, 126, 252]
const names = ['oneMonth', 'threeMonths', 'sixMonths', 'oneYear']
const ranges = computed(() => counts.map((value, index) => ({ value, label: t('marketWorkbench.' + names[index]) })))
const bars = computed(() => withDailyChanges(quote.value?.bars ?? []))
const valuationDate = computed(() => valuation.value?.date)
const metrics = computed(() => [
  { label: 'marketCap', value: formatQuoteAmount(valuation.value?.marketCap, t('deepResearch.hundredMillion')) },
  { label: 'peTtm', value: formatPrice(valuation.value?.peTtm) },
  { label: 'pe', value: formatPrice(valuation.value?.pe) },
])
watch([range, bars], () => { start.value = Math.max(0, bars.value.length - range.value) }, { immediate: true })
function zoom(direction: number) {
  const next = Math.min(counts.length - 1, Math.max(0, counts.indexOf(range.value) + direction))
  range.value = counts[next]
}
</script>

<style scoped>
.overview { display: grid; grid-template-columns: minmax(190px, 1fr) minmax(0, 2.5fr); gap: 24px; }
.profile { border-inline-end: 1px solid var(--workspace-line); padding-inline-end: 18px; }
h3, h4 { margin: 0 0 10px; font-size: 1rem; }
dl { margin: 0 0 16px; display: grid; gap: 7px; }
dt, small, .quote-metrics span, .quote-date { color: var(--workspace-muted); font-size: .82rem; }
dd { margin: 2px 0 0; overflow-wrap: anywhere; }
p { line-height: 1.65; overflow-wrap: anywhere; }
.quote-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(105px, 1fr)); gap: 6px; margin: 10px 0 5px; }
.quote-metrics > div { border-radius: 6px; padding: 8px 10px; background: var(--workspace-raised); display: grid; }
.quote-metrics strong { font-size: 1.12rem; font-variant-numeric: tabular-nums; }
.quote-date { margin-bottom: 10px; }
@media (max-width: 69rem) {
  .overview { grid-template-columns: minmax(0, 1fr); }
  .profile { border-inline-end: 0; padding-inline-end: 0; }
  dl { grid-template-columns: repeat(auto-fit, minmax(145px, 1fr)); }
}
</style>
