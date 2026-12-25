<template>
  <details class="focus" :open="initial">
    <summary>
      {{ label('industryModel') }} · {{ label('sector_' + data.type) }} <small>{{ data.date }}</small>
    </summary>
    <p>{{ label('lens_' + data.type) }}</p>
    <dl>
      <div v-for="(value, key) in data.current" :key="key">
        <dt>{{ label(String(key)) }}</dt>
        <dd>{{ format(String(key), value) }}</dd>
        <small>{{ label('prior') }} {{ format(String(key), data.prior[key]) }}</small>
      </div>
    </dl>
    <small
      >{{ label('sectorMethod') }}
      {{ data.disclosed ? t('deepResearch.disclosedOn', { date: data.disclosed }) : '' }}</small
    >
  </details>
</template>
<script setup lang="ts">
import type { IndustryAnalysis } from '../../shared/researchModels'
import { useFinancialLabels } from '../composables/useFinancialLabels'
withDefaults(defineProps<{ data: IndustryAnalysis; initial?: boolean }>(), { initial: false })
const { label, t, format } = useFinancialLabels()
</script>
<style scoped>
.focus {
  border-block-start: 1px solid var(--workspace-line);
  margin-top: 10px;
  padding-block: 10px;
}
summary {
  font-weight: 650;
  cursor: pointer;
}
p,
small,
dt {
  font-size: 0.81rem;
  color: var(--workspace-muted);
  font-weight: 400;
}
dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(9rem, 100%), 1fr));
  gap: 12px;
  font-variant-numeric: tabular-nums;
}
dd {
  margin: 4px 0;
  font-weight: 650;
  font-size: 1.14rem;
}
</style>
