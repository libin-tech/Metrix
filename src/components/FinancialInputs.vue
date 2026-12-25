<template>
  <details class="raw">
    <summary>{{ label(caption) }} · {{ label('fact') }}</summary>
    <div class="controls">
      <a-select
        v-model:value="rawDate"
        :aria-label="label('period')"
        :options="periods.map((p) => ({ label: p.date, value: p.date }))"
      />
    </div>
    <div v-if="raw" class="scroll" tabindex="0">
      <table>
        <thead>
          <tr>
            <th v-for="k in ['metric', 'amount', 'source', 'notice', 'alternative']" :key="k">
              {{ label(k) }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="(amount, key) in raw.values" :key="key">
            <th>{{ label(String(key)) }}</th>
            <td>{{ amount == null ? '—' : numeric(amount) }}</td>
            <td>
              <a
                v-if="raw.filing && key === 'adjustedProfit'"
                :href="raw.filing.url"
                target="_blank"
                rel="noopener noreferrer"
                >{{ label('reportedAmount') }} · {{ t('brief.page', { n: raw.filing.page }) }}</a
              ><template v-else>{{
                raw.secondary.includes(String(key)) ? label('eastmoney') : label('financials')
              }}</template>
            </td>
            <td>{{ (raw.secondary.includes(String(key)) ? raw.notices[key] : raw.disclosed) || '—' }}</td>
            <td>{{ raw.conflicts[key] != null ? numeric(raw.conflicts[key]) : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </details>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import type { Statement } from '../../shared/financialDiagnosis'
import { useFinancialLabels } from '../composables/useFinancialLabels'
const props = withDefaults(defineProps<{ periods: Statement[]; date: string; caption?: string }>(), {
  caption: 'raw',
})
const { label, numeric, t } = useFinancialLabels()
const rawDate = ref(props.date)
const raw = computed(() => props.periods.find((p) => p.date === rawDate.value))
watch(
  () => props.date,
  (value) => (rawDate.value = value),
)
</script>
<style scoped>
.raw {
  margin-top: 10px;
  color: var(--workspace-accent);
}
.controls {
  margin-block: 10px;
}
.controls :deep(.ant-select) {
  min-width: 9rem;
}
summary {
  cursor: pointer;
  font-size: 0.85rem;
  padding-block: 6px;
}
.scroll {
  overflow-x: auto;
}
table {
  width: 100%;
  font-size: 0.815rem;
  white-space: nowrap;
  text-align: right;
  border-collapse: collapse;
  color: var(--workspace-ink);
  font-variant-numeric: tabular-nums;
}
th,
td {
  padding: 8px 10px;
  border-bottom: 1px solid var(--workspace-line);
}
th:first-child {
  text-align: left;
}
thead {
  color: var(--workspace-muted);
}
</style>
