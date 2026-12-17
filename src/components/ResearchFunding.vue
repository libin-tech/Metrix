<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" @retry="reload">
    <div class="funding-controls">
      <a-popover trigger="click" placement="bottomRight">
        <template #content>
          <div class="funding-help">
            <p>{{ label('fundingDefinition') }}</p>
            <p>{{ label('fundingUse') }}</p>
            <p>{{ label('fundingContext') }}</p>
          </div>
        </template>
        <a-button>{{ label('dividendHelp') }}</a-button>
      </a-popover>
    </div>
    <ResearchMetrics :items="metrics" />
    <div class="funding-charts">
      <section>
        <h3>{{ label('fundingBreakdown') }}</h3>
        <ResearchChart :options="breakdownOptions" :label="label('fundingBreakdown')" />
      </section>
      <section>
        <h3>{{ label('fundingComparison') }}</h3>
        <ResearchChart :options="comparisonOptions" :label="label('fundingComparison')" />
      </section>
    </div>
    <h3 class="funding-history-title">{{ label('fundingHistory') }}</h3>
    <ResearchFeedState :empty="!records.length">
      <div class="funding-table" role="region" :aria-label="label('fundingHistory')" tabindex="0">
        <table>
          <thead><tr>
            <th scope="col">{{ label('fundingDate') }}</th>
            <th scope="col">{{ label('fundingType') }}</th>
            <th scope="col">{{ label('fundingPrice') }}</th>
            <th scope="col">{{ label('fundingShares') }}</th>
            <th scope="col">{{ label('fundingAmount') }}</th>
            <th scope="col">{{ label('fundingNoticeDate') }}</th>
            <th scope="col">{{ label('listedOn') }}</th>
          </tr></thead>
          <tbody>
            <tr v-for="(entry, index) in records" :key="index">
              <td>{{ entry.date }}</td>
              <th scope="row">{{ label(entry.kind) }}</th>
              <td>{{ entry.issuePrice == null ? '—' : currency.format(entry.issuePrice) }}</td>
              <td>{{ entry.issueShares == null ? '—' : shares.format(entry.issueShares) }}</td>
              <td>{{ money(entry.netProceeds) }}</td>
              <td>{{ entry.noticeDate }}</td>
              <td>{{ entry.listingDate || '—' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </ResearchFeedState>
    <p v-if="unverified" class="note">{{ t('deepResearch.fundingUnverified', { count: unverified }) }}</p>
    <p class="note">{{ label('fundingMethod') }} · {{ label('eastmoney') }}</p>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { dividendFunding, implementedDividends } from '../composables/researchDividends'
import { researchSnapshot, useResearchDividendHistory } from '../composables/useResearchSnapshot'
import ResearchChart from './ResearchChart.vue'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchMetrics from './ResearchMetrics.vue'

const useEquityFunding = researchSnapshot('equityFunding')
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const label = (key: string) => t('deepResearch.' + key)
const code = toRef(props, 'code')
const financing = useEquityFunding(code)
const dividends = useResearchDividendHistory(code)
const checking = computed(() => financing.checking.value || dividends.checking.value)
const pending = computed(() => financing.pending.value || dividends.pending.value)
const failed = computed(() => financing.failed.value || dividends.failed.value)
function reload() {
  financing.reload()
  dividends.reload()
}
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai', dateStyle: 'short' }).format(new Date())
const records = computed(() => financing.result.value ?? [])
const payments = computed(() => implementedDividends(dividends.result.value ?? [], today))
const summary = computed(() => dividendFunding(payments.value, records.value))
const unverified = computed(() => records.value.filter((row) => row.netProceeds == null).length)
const number = computed(() => new Intl.NumberFormat(locale.value, { minimumFractionDigits: 2, maximumFractionDigits: 2 }))
const shares = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }))
const currency = computed(() => new Intl.NumberFormat(locale.value, { style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol' }))
const money = (value: number | null) => value == null ? '—' : number.value.format(value / 1e8) + label('hundredMillion')
const metrics = computed(() => [
  { label: label('fundingTotal'), value: money(summary.value.funding), note: t('deepResearch.fundingCount', { count: records.value.length - unverified.value }) },
  { label: label('dividendAllTime'), value: money(summary.value.distributed) },
  { label: label('dividendFundingRatio'), value: summary.value.percentage == null ? '—' : number.value.format(summary.value.percentage) + '%', color: '#cb668c' },
])
function fundingChart(columns: { label: string; amount: number | null; color: string }[]) {
  return {
    animation: false,
    backgroundColor: 'transparent',
    grid: { left: 12, right: 14, top: 32, bottom: 12, containLabel: true },
    xAxis: { type: 'category', data: columns.map((item) => item.label), axisLabel: { interval: 0, overflow: 'break' } },
    yAxis: { type: 'value', name: label('hundredMillion').trim() },
    tooltip: { trigger: 'axis', valueFormatter: (value: number | null) => value == null ? '—' : number.value.format(value) + label('hundredMillion') },
    series: [{ type: 'bar', barMaxWidth: 56, data: columns.map(({ amount, color }) => ({
      value: amount == null ? null : amount / 1e8, itemStyle: { color },
    })) }],
  }
}
const breakdownOptions = computed(() => fundingChart(summary.value.byKind.map(({ kind, amount }) => ({
  label: label(kind), amount, color: '#5097d3',
}))))
const comparisonOptions = computed(() => fundingChart([
  { label: label('fundingDividendBar'), amount: summary.value.distributed, color: '#cb668c' },
  { label: label('fundingProceedsBar'), amount: summary.value.funding, color: '#5ba07c' },
]))
</script>

<style scoped>
.funding-controls { display: flex; justify-content: flex-end; }
.funding-help { width: min(24rem, 74vw); }
.funding-help p:last-child { margin-bottom: 0; }
.funding-charts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(19rem, 100%), 1fr)); gap: 12px; }
.funding-charts section { min-width: 0; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); padding: 10px; }
.funding-charts h3, .funding-history-title { margin: 0; font-size: .94rem; }
.funding-charts :deep(.research-chart) { height: 235px; }
.funding-history-title { margin: 14px 0 8px; }
.funding-table { overflow-x: auto; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
table { width: 100%; border-collapse: collapse; font-size: .86rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
th, td { padding: 8px 10px; border-bottom: 1px solid var(--workspace-line); text-align: right; }
thead th { background: var(--workspace-raised); }
td:first-child, th:first-child { text-align: left; }
tbody tr:last-child > * { border-bottom: 0; }
.note { margin: 8px 0 0; color: var(--workspace-muted); font-size: .85rem; }
</style>
