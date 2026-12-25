<template>
  <section class="market">
    <div>
      <h3>
        {{ label('valuation') }} <small>{{ data.valuations[0]?.date }}</small>
      </h3>
      <div v-if="data.valuations.length" class="scroll" tabindex="0">
        <table>
          <thead>
            <tr>
              <th v-for="key in ['metric', 'current', 'percentile', 'count']" :key="key">{{ label(key) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="v in data.valuations" :key="v.key">
              <th>{{ label(v.key) }}</th>
              <td>{{ format(v.key, v.value) }}</td>
              <td>
                <strong>{{ format('percentile', v.percentile) }}</strong>
              </td>
              <td>{{ v.count }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else>{{ label('noData') }}</p>
      <small>{{ label('valuationMethod') }}</small>
    </div>
    <div>
      <h3>
        {{ data.classification.at(-1) || label('industryPosition') }} <small>{{ data.peerPeriod }}</small>
      </h3>
      <div v-if="data.peers.length" class="scroll" tabindex="0">
        <table>
          <thead>
            <tr>
              <th v-for="key in ['metric', 'current', 'median', 'rank']" :key="key">{{ label(key) }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="v in data.peers" :key="v.key">
              <th>{{ label(v.key === 'roe' ? 'peerRoe' : v.key) }}</th>
              <td>{{ format(v.key, v.value) }}</td>
              <td>{{ format(v.key, v.median) }}</td>
              <td>{{ v.rank }} / {{ v.count }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <p v-else>{{ label('noData') }}</p>
      <small>{{ label('peerMethod') }}</small>
    </div>
  </section>
</template>
<script setup lang="ts">
import type { SavedBrief } from '../../shared/researchBrief'
import { useFinancialLabels } from '../composables/useFinancialLabels'
withDefaults(defineProps<{ data: SavedBrief['context'] }>(), {})
const { label, format } = useFinancialLabels()
</script>
<style scoped>
.market {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 23rem), 1fr));
  gap: 12px;
  margin-block: 16px;
  font-variant-numeric: tabular-nums;
}
.market > div {
  padding: 14px;
  border: 1px solid var(--workspace-line);
  border-radius: 12px;
  min-width: 0;
}
.scroll {
  overflow: auto;
  margin-bottom: 10px;
}
table {
  width: 100%;
  white-space: nowrap;
  text-align: right;
  border-collapse: collapse;
  font-size: 0.82rem;
}
th,
td {
  padding: 7px 5px;
  border-bottom: 1px solid var(--workspace-line);
}
th:first-child {
  text-align: left;
}
h3 {
  margin: 0 0 10px;
  font-size: 1rem;
}
small,
thead {
  font-size: 0.78rem;
  color: var(--workspace-muted);
  font-weight: 400;
}
strong {
  color: var(--workspace-accent);
}
</style>
