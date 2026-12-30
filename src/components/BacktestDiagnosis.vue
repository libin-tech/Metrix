<template>
  <section class="diagnosis">
    <header>
      <strong>{{ t('study.title') }}</strong
      ><span>{{ result.coverage.start }} – {{ result.coverage.end }} · {{ detail.params.benchmark }}</span>
    </header>
    <p v-if="window">
      {{ t('chat.drawdownWindow') }} · {{ window.peakDate }} → {{ window.troughDate }} →
      {{ window.recovered || t('chat.unrecovered') }}
    </p>
    <p v-if="!a">{{ t('study.legacy') }}</p>
    <template v-else>
      <ResearchMetrics :items="costs" />
      <p>{{ t('study.method') }}</p>
    </template>
    <a-select size="small" :aria-label="t('study.title')" v-model:value="view" :options="options" />
    <template v-if="view === 'quality' && a">
      <p>{{ t('study.qualityNote') }}</p>
      <a-table
        size="small"
        row-key="date"
        :data-source="a.quality"
        :columns="qualityColumns"
        :pagination="pager"
        :scroll="{ x: 610 }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'completeness'"
            >{{ record.universe ? fmt((100 * record.evaluated) / record.universe) + '%' : '—' }} ({{
              record.evaluated
            }}/{{ record.universe }})</template
          >
          <template v-else-if="column.key === 'missing'">{{ gaps(record) }}</template>
          <template v-else-if="column.key === 'execution'">{{ record.execution || '—' }}</template>
        </template>
      </a-table>
    </template>
    <a-table
      v-else-if="view === 'years' || view === 'markets'"
      :data-source="periods[view]"
      row-key="name"
      size="small"
      :columns="periodColumns"
      :pagination="pager"
      :scroll="{ x: 380 }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'name'">{{
          view === 'years' ? record.name : t('study.' + record.name)
        }}</template>
        <template v-else-if="column.key !== 'days'">{{
          formatMetric('totalReturn', record[column.key])
        }}</template>
      </template>
    </a-table>
    <a-table
      v-else-if="a"
      :data-source="a[view]"
      row-key="code"
      size="small"
      :columns="contributionColumns"
      :pagination="pager"
      :scroll="{ x: 360 }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'name'"
          >{{ record.name || t('study.unknown') }}
          {{ record.name !== record.code ? record.code : '' }}</template
        >
        <template v-else>{{
          fmt(column.key === 'profit' ? record.profit : (record.profit / detail.params.initialCash) * 100)
        }}</template>
      </template>
    </a-table>
    <p v-if="view === 'markets'">{{ t('study.regimeNote') }}</p>
    <p v-if="view === 'industries'">{{ t('study.industryNote') }}</p>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { drawdownWindow, segments } from '../../shared/backtestDiagnosis'
import type { SignalQuality } from '../../shared/quant'
import type { CompletedRun } from '../composables/backtestStudy'
import { fmt } from '../views/quant/format'
import { formatMetric } from '../composables/chatQuant'
import ResearchMetrics from './ResearchMetrics.vue'
const props = withDefaults(defineProps<{ detail: CompletedRun }>(), {})
const { t } = useI18n()
const result = computed(() => props.detail.result)
const a = computed(() => result.value.attribution)
const periods = computed(() => segments(result.value, props.detail.params.initialCash))
const window = computed(() => drawdownWindow(result.value.equity, props.detail.params.initialCash))
const pager = { pageSize: 6, hideOnSinglePage: true, showSizeChanger: false }
const view = ref<'losses' | 'stocks' | 'industries' | 'years' | 'markets' | 'quality'>(
  a.value ? 'losses' : 'years',
)
const options = computed(() =>
  [...(a.value ? ['losses', 'stocks', 'industries', 'quality'] : []), 'years', 'markets'].map((value) => ({
    label: t('study.' + value),
    value,
  })),
)
const costs = computed(() =>
  ['fees', 'slippage', 'timing'].map((key) => ({
    label: t('study.' + key),
    value: fmt(a.value?.[key as 'fees' | 'slippage' | 'timing']),
  })),
)
const columns = (keys: string[]) =>
  computed(() => keys.map((key) => ({ key, dataIndex: key, title: t('study.' + key) })))
const qualityColumns = columns(['date', 'execution', 'selected', 'completeness', 'missing'])
const periodColumns = columns(['name', 'days', 'strategy', 'benchmark'])
const contributionColumns = columns(['name', 'profit', 'share'])
function gaps(row: SignalQuality) {
  const entries = Object.entries(row.missing).map(
    ([key, n]) => (key === 'minuteHistory' ? t('study.minute') : t('quant.factors.' + key)) + ' × ' + n,
  )
  if (row.minuteCoverage != null)
    entries.push(t('study.minuteCoverage') + ' ' + fmt(100 * row.minuteCoverage) + '%')
  return entries.join(' / ') || '—'
}
</script>
<style scoped>
.diagnosis {
  min-width: 0;
  font-size: 0.86rem;
  margin: 12px 0;
  line-height: 1.65;
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
}
p,
header span {
  font-size: 0.79rem;
  color: var(--workspace-muted);
  margin: 6px 0 10px;
}
.diagnosis :deep(.ant-select) {
  min-width: 175px;
  margin: 5px 0 10px;
}
.diagnosis :deep(dd) {
  font-size: 0.97rem;
  overflow-wrap: anywhere;
}
.diagnosis :deep(.ant-table) {
  font-size: 0.8rem;
  font-variant-numeric: tabular-nums;
}
</style>
