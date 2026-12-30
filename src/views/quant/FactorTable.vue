<template>
  <section class="quant-result">
    <a-table
      :data-source="rows"
      :columns="columns"
      :loading="loading"
      row-key="code"
      size="small"
      :pagination="paginated ? { defaultPageSize: pageSize, showSizeChanger: true } : false"
      :scroll="{ x: 'max-content' }"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'stock'">
          <div class="stock-name">
            <RouterLink :to="{ path: '/deep-research', query: { stock: record.code } }"
              ><strong>{{ record.name }}</strong></RouterLink
            >
            <template v-if="inlineScore && record.score != null">
              <a-button
                v-if="record.scoreDetails?.length"
                type="link"
                size="small"
                class="inline-score"
                :title="t('quant.scoreDetails')"
                :aria-label="t('quant.scoreDetailsFor', { name: record.name, score: fmt(record.score) })"
                @click="showScore(record)"
                >{{ fmt(record.score) }}</a-button
              >
              <span v-else class="inline-score">{{ fmt(record.score) }}</span>
            </template>
          </div>
          <div class="quant-muted">{{ record.code }}</div>
        </template>
        <template v-else-if="column.key === 'action'"
          ><RouterLink :to="{ path: '/market-workbench', query: { stock: record.code } }">{{
            t('quant.workspace')
          }}</RouterLink>
          <slot name="rowAction" :row="record" />
        </template>
        <template v-else-if="column.key === 'score'">{{
          fmt(record.score ?? record.values?.tailScore)
        }}</template>
        <span
          v-else
          :class="
            column.key === 'changePct'
              ? Number(record.values?.[column.key]) > 0
                ? 'quant-positive'
                : Number(record.values?.[column.key]) < 0
                  ? 'quant-negative'
                  : ''
              : ''
          "
          >{{ display(record.values?.[column.key]) }}</span
        >
      </template>
    </a-table>
    <a-modal
      v-if="inlineScore"
      v-model:open="scoreOpen"
      :title="t('quant.scoreDetails')"
      :footer="null"
      width="680px"
    >
      <template v-if="scoreRecord">
        <div class="score-summary">
          <div>
            <h3>{{ scoreRecord.name }}</h3>
            <div class="quant-muted">{{ scoreRecord.code }} · {{ scoreRecord.date }}</div>
          </div>
          <div class="score-total">
            <span class="quant-muted">{{ t('quant.score') }}</span>
            <strong>{{ fmt(scoreRecord.score) }}</strong>
          </div>
        </div>
        <a-table
          :data-source="scoreDetails"
          :columns="detailColumns"
          :pagination="false"
          row-key="id"
          size="small"
          :scroll="{ x: 'max-content' }"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'factor'">
              <div>{{ t('quant.factors.' + record.factor) }}</div>
              <div v-if="scoreMethod === 'rank'" class="quant-muted">
                {{ t(record.direction === 'asc' ? 'quant.scoreLowerBetter' : 'quant.scoreHigherBetter') }}
              </div>
            </template>
            <template v-else-if="column.key === 'weightPercent'">{{
              record.weightPercent == null ? '—' : fmt(record.weightPercent, 2) + '%'
            }}</template>
            <template v-else>{{ fmt(record[column.key], column.key === 'score' ? 2 : 4) }}</template>
          </template>
        </a-table>
        <p class="quant-muted score-note">
          {{ t(scoreMethod === 'tail' ? 'quant.tailScoreFormula' : 'quant.scoreFormula') }}
        </p>
        <p v-if="scoreRecord.scoreWeightSource" class="quant-muted score-note">
          {{
            t(
              scoreRecord.scoreWeightSource === 'matched-config'
                ? 'quant.tailScoreWeightMatched'
                : 'quant.tailScoreWeightUnavailable',
            )
          }}
        </p>
      </template>
    </a-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { type FactorRow } from '../../../shared/quant'
import { fmt, csv } from './format'
const props = withDefaults(
  defineProps<{
    rows: FactorRow[]
    fields?: string[]
    exportFields?: string[]
    loading?: boolean
    pageSize?: number
    paginated?: boolean
    inlineScore?: boolean
    scoreMethod?: 'rank' | 'tail'
  }>(),
  {
    fields: () => ['industry', 'close', 'changePct', 'pe', 'pb', 'floatCap', 'volumeRatio'],
    loading: false,
    paginated: true,
    pageSize: 20,
    inlineScore: false,
    scoreMethod: 'rank',
  },
)
const { t } = useI18n()
const scoreOpen = ref(false)
const scoreRecord = ref<FactorRow>()
const scoreDetails = computed(() =>
  (scoreRecord.value?.scoreDetails ?? []).map((item, id) => ({ ...item, id })),
)
const detailColumns = computed(() => [
  { title: t('quant.factor'), key: 'factor' },
  ...(props.scoreMethod === 'rank'
    ? [{ title: t('quant.factorValue'), key: 'value', align: 'right' as const }]
    : []),
  { title: t('quant.factorScore'), key: 'score', align: 'right' as const },
  { title: t('quant.weight'), key: 'weightPercent', align: 'right' as const },
  { title: t('quant.scoreContribution'), key: 'contribution', align: 'right' as const },
])
function showScore(row: FactorRow) {
  scoreRecord.value = row
  scoreOpen.value = true
}
const distinctFields = (keys: string[]) => [...new Set(keys)].filter((key) => key !== 'tailScore')
const fields = computed(() => distinctFields(props.fields))
const scoreSorter = (a: FactorRow, b: FactorRow) => (a.score ?? 0) - (b.score ?? 0)
const columns = computed(() => [
  {
    title: props.inlineScore ? t('quant.stock') + ' / ' + t('quant.score') : t('quant.stock'),
    key: 'stock',
    width: props.inlineScore ? 200 : 140,
    sorter: props.inlineScore ? scoreSorter : undefined,
  },
  ...(props.inlineScore ? [] : [{ title: t('quant.score'), key: 'score', width: 105, sorter: scoreSorter }]),
  ...fields.value.map((key) => ({
    title: t('quant.factors.' + key),
    key,
    sorter: (a: FactorRow, b: FactorRow) => {
      const x = a.values[key],
        y = b.values[key]
      return typeof x === 'number' && typeof y === 'number'
        ? x - y
        : String(x ?? '').localeCompare(String(y ?? ''))
    },
  })),
  { title: t('quant.operations'), key: 'action' },
])
const display = (value: unknown) => (typeof value === 'boolean' ? t('quant.' + value) : fmt(value))
function exportRows(name: string) {
  const exportFields = props.exportFields ? distinctFields(props.exportFields) : fields.value
  csv(
    name,
    [
      t('quant.code'),
      t('quant.stock'),
      ...exportFields.map((key) => t('quant.factors.' + key)),
      t('quant.score'),
    ],
    props.rows.map((row) => [
      row.code,
      row.name,
      ...exportFields.map((key) => row.values[key]),
      row.score ?? row.values.tailScore,
    ]),
  )
}
defineExpose({ exportRows })
</script>
<style scoped>
.stock-name {
  display: flex;
  align-items: center;
  gap: 7px;
}
.inline-score {
  padding-inline: 6px;
  height: 22px;
  border-radius: 5px;
  background: var(--workspace-raised);
  color: var(--workspace-primary);
  font-size: 12px;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}
.score-summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-bottom: 16px;
}
.score-summary h3 {
  margin: 0 0 4px;
  font-size: 16px;
}
.score-total {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}
.score-total strong {
  color: var(--workspace-primary);
  font-size: 26px;
  line-height: 1.2;
  font-variant-numeric: tabular-nums;
}
.score-note {
  margin: 14px 0 0;
}
</style>
