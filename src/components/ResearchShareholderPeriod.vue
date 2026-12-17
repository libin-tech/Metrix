<template>
  <ResearchFeedState v-if="!catalogue.checking.value" :pending="catalogue.pending.value"
    :failed="catalogue.failed.value" :empty="!periods.length" @retry="catalogue.reload">
    <div class="period-picker">
      <div class="period-buttons" role="group" :aria-label="label('period')">
        <a-button v-for="date in periods.slice(0, 6)" :key="date" :aria-pressed="period === date"
          size="small" :type="period === date ? 'primary' : 'default'" @click="update(date)">{{ date }}</a-button>
      </div>
      <a-select v-if="periods.length > 6" size="small" :value="period" :options="periodOptions" :aria-label="label('shareholderReportHistory')"
        @change="update(String($event))" />
    </div>
    <ResearchFeedState v-if="!detail.checking.value" :pending="detail.pending.value" :failed="detail.failed.value"
      :empty="!detail.result.value?.length" @retry="detail.reload">
      <template v-if="props.feed === 'topShareholders'">
        <p v-if="largest" class="largest-holder">
          <strong>{{ label('largestShareholder') }} · {{ largest.holder_name }}</strong>
          <span>{{ label('holdingShares') }} {{ shares(largest.hold_num) }}</span>
          <span>{{ label('totalStockRatio') }} {{ formatPercent(largest.total_holdnum_ratio) }}</span>
        </p>
        <FreeShareholdersTable :holders="topRows" total />
      </template>
      <template v-else>
        <a-table :columns="tableColumns" :data-source="tableRows" row-key="id" size="small"
          :pagination="{ pageSize: 12, showSizeChanger: false, hideOnSinglePage: true }" :scroll="{ x: 690 }" />
        <p class="disclosure-note">{{ label(props.feed === 'fundHoldings' ? 'fundHoldingsDisclosure' : 'institutionHoldingsDisclosure') }}</p>
      </template>
    </ResearchFeedState>
  </ResearchFeedState>
</template>

<script lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FundHolding, InstitutionHolding, ResearchShareholderPeriodFeed, TopShareholder } from '../../shared/research'
import { formatPercent } from '../composables/dailyCandles'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import FreeShareholdersTable from './FreeShareholdersTable.vue'
import ResearchFeedState from './ResearchFeedState.vue'

const useCatalog = researchSnapshot('shareholderPeriods')
const useDetail = {
  topShareholders: researchSnapshot('topShareholders'),
  institutionHoldings: researchSnapshot('institutionHoldings'),
  fundHoldings: researchSnapshot('fundHoldings'),
}
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string; feed: ResearchShareholderPeriodFeed; selectedPeriod?: string }>(), {
  code: '', selectedPeriod: '',
})
const emit = defineEmits<{ 'update:selectedPeriod': [period: string] }>()
const { t, locale } = useI18n()
const label = (value: string) => t('deepResearch.' + value)
const code = toRef(props, 'code')
const feed: ResearchShareholderPeriodFeed = props.feed
const catalogue = useCatalog(code)
const periods = computed(() => catalogue.result.value?.[feed] ?? [])
const period = computed(() => periods.value.includes(props.selectedPeriod) ? props.selectedPeriod : periods.value[0] ?? '')
const periodOptions = computed(() => periods.value.map((date) => ({ value: date, label: date })))
const update = (value: string) => emit('update:selectedPeriod', value)
const detail = useDetail[feed](code, period)
const number = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 0 }))
const money = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }))
const shares = (value: string | number | null | undefined) => value == null || value === '' ? '—' : number.value.format(Number(value))
const topRows = computed(() => props.feed === 'topShareholders' ? (detail.result.value as TopShareholder[] | undefined) ?? [] : [])
const largest = computed(() => topRows.value.find((holder) => holder.rank === 1))
const isFund = computed(() => props.feed === 'fundHoldings')
const tableColumns = computed(() => {
  const fields = isFund.value
    ? [['code', 'holdingFundCode'], ['name', 'holdingFundName'], ['shares', 'holdingShares'], ['marketValue', 'holdingMarketValue'],
      ['totalRatio', 'totalStockRatio'], ['floatRatio', 'floatStockRatio'], ['netAssetRatio', 'fundNetAssetRatio']]
    : [['name', 'holdingInstitutionType'], ['count', 'holdingInstitutionCount'], ['shares', 'holdingShares'],
      ['totalRatio', 'totalStockRatio'], ['floatRatio', 'floatStockRatio']]
  return fields.map(([key, labelKey]) => ({
    title: label(labelKey), dataIndex: key, key, align: key === 'code' || key === 'name' ? 'left' as const : 'right' as const,
  }))
})
const tableRows = computed(() => ((detail.result.value ?? []) as (FundHolding | InstitutionHolding)[]).map((row, index) => ({
  ...row, id: index,
  name: row.name || '—',
  shares: shares(row.shares),
  totalRatio: formatPercent(row.totalRatio),
  floatRatio: formatPercent(row.floatRatio),
  ...('code' in row ? {
    code: row.code || '—',
    marketValue: row.marketValue == null ? '—' : money.value.format(row.marketValue / 1e8),
    netAssetRatio: formatPercent(row.netAssetRatio),
  } : { count: shares(row.count) }),
})))
</script>

<style scoped>
.period-picker, .period-buttons, .largest-holder { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 10px; }
.period-picker { margin-bottom: 12px; }
.period-picker .ant-select { min-width: 8.5rem; }
.largest-holder { margin: 0 0 12px; font-size: .87rem; font-variant-numeric: tabular-nums; }
.largest-holder span, .disclosure-note { color: var(--workspace-muted); }
.disclosure-note { margin: 8px 0; font-size: .84rem; }
</style>
