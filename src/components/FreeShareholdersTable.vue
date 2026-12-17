<template>
  <div class="table-scroll" :class="{ compact }" role="region" tabindex="0"
    :aria-label="total ? t('deepResearch.topShareholders') : t('analysis.topFreeShareholders')">
    <table>
      <thead>
        <tr>
          <th v-for="column in columns" :key="column.key" scope="col" :class="{ numeric: column.numeric }">
            {{ column.key === 'totalRatio' ? t('deepResearch.totalStockRatio') : t('analysis.' + column.key) }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="holder in rows" :key="holder.key">
          <td>{{ holder.rank }}</td>
          <th scope="row">{{ holder.holderName }}</th>
          <td v-if="!total"><a-tag v-if="holder.holderType" :color="holder.tagColor">{{ holder.holderType }}</a-tag><template v-else>—</template></td>
          <td>{{ holder.shareType }}</td>
          <td class="numeric">{{ holder.holdNum }}</td>
          <td class="numeric">{{ holder.holdRatio }}</td>
          <td class="numeric" :class="holder.changeTone">{{ holder.changeNum }}</td>
          <td class="numeric" :class="holder.changeTone">{{ holder.changeRatio }}</td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FreeShareholder, TopShareholder } from '../../shared/research'
import { changeClass, formatPercent, signedPercent } from '../composables/dailyCandles'

const props = withDefaults(defineProps<{ holders?: (FreeShareholder | TopShareholder)[]; compact?: boolean; total?: boolean }>(), {
  holders: () => [],
  compact: false,
  total: false,
})
const { t, locale } = useI18n()
const number = computed(() => new Intl.NumberFormat(locale.value, { notation: props.total ? 'standard' : 'compact', maximumFractionDigits: 2 }))
const signed = computed(() => new Intl.NumberFormat(locale.value, {
  notation: props.total ? 'standard' : 'compact', maximumFractionDigits: 2, signDisplay: 'exceptZero',
}))
const columns = computed(() => [
  { key: 'rank' },
  { key: 'holderName' },
  { key: 'holderType' },
  { key: 'shareType' },
  { key: 'holdNum', numeric: true },
  { key: props.total ? 'totalRatio' : 'freeHoldRatio', numeric: true },
  { key: 'changeNum', numeric: true },
  { key: 'changeRatio', numeric: true },
].filter(({ key }) => !props.total || key !== 'holderType'))

function numeric(value: FreeShareholder['hold_num']) {
  const input = typeof value === 'string' ? value.replaceAll(',', '').trim() : value
  if (input == null || input === '') return null
  const parsed = Number(input)
  return Number.isFinite(parsed) ? parsed : null
}

function changeLabel(raw: FreeShareholder['change_num'], change: number | null, unchanged: boolean) {
  if (unchanged) return t('analysis.holderUnchanged')
  if (raw === '新进') return t('analysis.holderNew')
  return change == null ? '—' : signed.value.format(change)
}

const rows = computed(() => props.holders.slice(0, 10).map((holder: FreeShareholder | TopShareholder) => {
  const shares = numeric(holder.hold_num)
  const change = numeric(holder.change_num)
  const ratio = numeric(holder.change_ratio)
  const unchanged = change === 0 || holder.change_num === '不变'
  return {
    key: `${holder.rank}:${holder.holder_name}:${holder.share_type ?? ''}`,
    rank: holder.rank ?? '—',
    holderName: holder.holder_name || '—',
    holderType: holder.holder_type === '个人' ? t('analysis.personal') : holder.holder_type,
    tagColor: holder.holder_type === '个人' ? 'green' : 'blue',
    shareType: holder.share_type || '—',
    holdNum: shares == null ? '—' : number.value.format(shares),
    holdRatio: formatPercent(numeric('total_holdnum_ratio' in holder ? holder.total_holdnum_ratio : holder.free_holdnum_ratio)),
    changeNum: changeLabel(holder.change_num, change, unchanged),
    changeRatio: ratio === 0 || unchanged
      ? t('analysis.holderUnchanged')
      : signedPercent(ratio),
    changeTone: changeClass(change ?? 0),
  }
}))
</script>

<style scoped>
.table-scroll { overflow-x: auto; scrollbar-width: thin; }
.table-scroll:focus-visible { outline-offset: -2px; }
table { width: 100%; min-width: 710px; border-collapse: collapse; font-variant-numeric: tabular-nums; }
th, td { padding: 8px 9px; border-bottom: 1px solid var(--workspace-line); text-align: start; }
thead th { font-size: .85em; color: var(--workspace-muted); background: var(--workspace-raised); white-space: nowrap; }
tbody th { width: 31%; min-width: 135px; font-weight: 550; overflow-wrap: anywhere; }
td, .numeric { white-space: nowrap; }
.numeric { text-align: end; }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }
td :deep(.ant-tag) { margin-inline-end: 0; }
.compact { font-size: 11px; }
.compact table { min-width: 500px; }
.compact :is(th, td) { padding: 6px 4px; }
.compact tbody th { min-width: 78px; }
.compact :deep(.ant-tag) { font-size: 10px; line-height: 15px; padding-inline: 3px; }
</style>
