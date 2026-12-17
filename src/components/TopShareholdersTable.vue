<template>
  <div class="table-scroll" role="region" tabindex="0" :aria-label="label('topShareholders')">
    <table>
      <thead>
        <tr>
          <th v-for="column in columns" :key="column.key" scope="col" :class="{ numeric: column.numeric }">
            {{ label(column.key) }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="holder in rows" :key="holder.key">
          <td>{{ holder.rank }}</td>
          <th scope="row">{{ holder.holderName }}</th>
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
import type { TopShareholder } from '../../shared/research'
import { changeClass, formatPercent, signedPercent } from '../composables/dailyCandles'

const props = withDefaults(defineProps<{ holders?: TopShareholder[] }>(), { holders: () => [] })
const { t, locale } = useI18n()
const label = (key: string) => t('deepResearch.' + key)
const number = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }))
const signed = computed(() => new Intl.NumberFormat(locale.value, {
  maximumFractionDigits: 2, signDisplay: 'exceptZero',
}))
const columns = [
  { key: 'holderRank' },
  { key: 'holderName' },
  { key: 'holderShareType' },
  { key: 'holdingShares', numeric: true },
  { key: 'totalStockRatio', numeric: true },
  { key: 'holderChangeShares', numeric: true },
  { key: 'holderChangeRatio', numeric: true },
]

function numeric(value: TopShareholder['hold_num']) {
  const input = typeof value === 'string' ? value.replaceAll(',', '').trim() : value
  if (input == null || input === '') return null
  const parsed = Number(input)
  return Number.isFinite(parsed) ? parsed : null
}

function changeLabel(raw: TopShareholder['change_num'], change: number | null, unchanged: boolean) {
  if (unchanged) return label('holderUnchanged')
  if (raw === '新进') return label('holderNew')
  return change == null ? '—' : signed.value.format(change)
}

const rows = computed(() => props.holders.slice(0, 10).map((holder) => {
  const shares = numeric(holder.hold_num)
  const change = numeric(holder.change_num)
  const ratio = numeric(holder.change_ratio)
  const unchanged = change === 0 || holder.change_num === '不变'
  return {
    key: `${holder.rank}:${holder.holder_name}:${holder.share_type ?? ''}`,
    rank: holder.rank ?? '—',
    holderName: holder.holder_name || '—',
    shareType: holder.share_type || '—',
    holdNum: shares == null ? '—' : number.value.format(shares),
    holdRatio: formatPercent(numeric(holder.total_holdnum_ratio)),
    changeNum: changeLabel(holder.change_num, change, unchanged),
    changeRatio: ratio === 0 || unchanged
      ? label('holderUnchanged')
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
</style>
