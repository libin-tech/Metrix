<template>
  <div class="holders">
    <ResearchHolderCounts :code="code" />
    <section>
      <h3>{{ t('deepResearch.holderTransactions') }}</h3>
      <ResearchFeedState :pending="changes.pending.value" :failed="changes.failed.value"
        :empty="!changes.result.value?.length" @retry="changes.reload">
        <a-table :data-source="transactions" :columns="changeColumns" :row-key="rowKey"
          size="small" :pagination="{ pageSize: 12, showSizeChanger: false }" :scroll="{ x: 900 }">
          <template #title>
            <div class="change-summary">
              <strong>{{ t('deepResearch.changeSummaryCounts', {
                increase: number.format(changeSummary.increase), decrease: number.format(changeSummary.decrease),
              }) }}</strong>
              <span>{{ t('deepResearch.changeSummaryComparison', {
                operator: changeSummary.operator, difference: number.format(changeSummary.difference),
                note: t('deepResearch.' + changeSummary.note),
              }) }}</span>
              <div class="share-summary">
                <template v-if="changeSummary.shares">
                  <strong>{{ t('deepResearch.shareSummaryTotals', {
                    increase: number.format(changeSummary.shares.increase),
                    decrease: number.format(changeSummary.shares.decrease),
                  }) }}</strong>
                  <span>{{ t('deepResearch.' + changeSummary.shares.note, {
                    difference: number.format(changeSummary.shares.difference),
                  }) }}</span>
                </template>
                <span v-else>{{ t('deepResearch.shareSummaryUnavailable') }}</span>
              </div>
              <small>{{ t('deepResearch.changeSummaryScope') }}</small>
            </div>
          </template>
          <template #bodyCell="{ column, record }">
            <span v-if="column.key === 'direction'" class="change-direction" :class="record.kind">
              <component v-if="record.kind" :is="directionIcons[record.kind]" aria-hidden="true" />
              {{ record.kind ? t('deepResearch.' + record.kind) : record.direction || '—' }}
            </span>
          </template>
        </a-table>
      </ResearchFeedState>
    </section>
    <small>{{ t('deepResearch.eastmoney') }}</small>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { ArrowDownOutlined, ArrowUpOutlined } from '@ant-design/icons-vue'
import type { HolderChange } from '../../shared/research'
import { useResearchFeed } from '../composables/useResearchFeed'
import { formatPercent } from '../composables/dailyCandles'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchHolderCounts from './ResearchHolderCounts.vue'

const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const code = toRef(props, 'code')
const changes = useResearchFeed(ref('holderChanges'), code)
const number = computed(() => new Intl.NumberFormat(locale.value))
const integer = (value: number | null) => value == null ? '—' : number.value.format(value)
const directionIcons = { increase: ArrowUpOutlined, decrease: ArrowDownOutlined }
const changeDirections = new Map<string, keyof typeof directionIcons>([['增持', 'increase'], ['减持', 'decrease']])
const transactions = computed(() => (changes.result.value ?? []).map((row) => ({
  ...row,
  kind: changeDirections.get(row.direction),
})))
const comparisons = {
  [-1]: { operator: '<', note: 'changeSummaryRisk', sharesNote: 'shareSummaryNetDecrease' },
  0: { operator: '=', note: 'changeSummaryEven', sharesNote: 'shareSummaryEven' },
  1: { operator: '>', note: 'changeSummaryPositive', sharesNote: 'shareSummaryNetIncrease' },
}
const compare = (difference: number) => comparisons[Math.sign(difference) as keyof typeof comparisons]
const changeSummary = computed(() => {
  const totals = { increase: { count: 0, shares: 0 }, decrease: { count: 0, shares: 0 } }
  let missingShares = false
  for (const row of transactions.value) {
    if (!row.kind) continue
    const total = totals[row.kind]
    total.count++
    if (row.shares == null) missingShares = true
    else total.shares += Math.abs(row.shares)
  }
  const { increase, decrease } = totals
  const net = increase.count - decrease.count
  const netShares = increase.shares - decrease.shares
  return {
    increase: increase.count,
    decrease: decrease.count,
    ...compare(net),
    difference: Math.abs(net),
    shares: missingShares || increase.count + decrease.count === 0 ? null : {
      increase: increase.shares,
      decrease: decrease.shares,
      difference: Math.abs(netShares),
      note: compare(netShares).sharesNote,
    },
  }
})
type CellFormatter = (value: any) => string
const columns = (fields: Record<string, CellFormatter | null>) => Object.entries(fields).map(([key, format]) => ({
  title: t('deepResearch.' + key), key, dataIndex: key,
  customRender: ({ text }: { text: string | number | null }) => format ? format(text) : text || '—',
}))
const changeColumns = computed(() => columns({
  date: null, holder: null, direction: null, shares: integer, changePct: formatPercent,
  afterPct: formatPercent, start: null, end: null,
}).map((column) => column.key === 'holder' ? { ...column, dataIndex: 'name' } : column))
const rowKey = (row: HolderChange) => [row.date, row.name, row.direction, row.start, row.end, row.shares].join('|')
</script>

<style scoped>
.holders { display: grid; gap: 17px; }
h3 { margin: 0 0 10px; font-size: 1rem; }
small { color: var(--workspace-muted); }
.change-summary, .share-summary { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 12px; }
.share-summary { flex: 1 0 100%; }
.change-direction { display: inline-flex; align-items: center; gap: 5px; white-space: nowrap; }
.change-direction.increase { color: var(--theme-red); }
.change-direction.decrease { color: var(--theme-green); }
</style>
