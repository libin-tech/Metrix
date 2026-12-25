<template>
  <details>
    <summary>{{ t('brief.evidence', { count: items.length }) }}</summary>
    <div v-for="item in items" :key="item.id" class="citation">
      <strong
        >{{ label(item.source) }} {{ item.topic ? label(item.topic) : '' }}
        {{ item.page ? t('brief.page', { n: item.page }) : '' }} {{ item.date }} ·
      </strong>
      <small>{{ source(item) }}</small>
      <p v-if="item.detail">{{ item.detail }}</p>
      <a v-if="item.url" :href="item.url" target="_blank" rel="noopener noreferrer">{{ label('link') }}</a>
      <dl v-if="item.values">
        <div v-for="(n, key) in item.values" :key="key">
          <dt>{{ citationLabel(item, String(key)) }}</dt>
          <dd>{{ format(String(key), n) }}</dd>
        </div>
      </dl>
    </div>
  </details>
</template>
<script setup lang="ts">
import type { Citation } from '../../shared/researchBrief'
import { modes, type Mode } from '../../shared/financialDiagnosis'
import { useFinancialLabels } from '../composables/useFinancialLabels'
withDefaults(defineProps<{ items: Citation[] }>(), {})
const { label, format, t } = useFinancialLabels()
const source = (item: Citation) =>
  item.source === 'scenarioInput'
    ? label('assumption')
    : modes.includes(item.source as Mode) || item.source === 'industryModel'
      ? label('calculated')
      : label('eastmoney')
const citationLabel = (item: Citation, key: string) =>
  item.source === 'industryPosition' && key.startsWith('roe')
    ? label('peerRoe') + (key.endsWith('Median') ? ' · ' + label('median') : '')
    : label(key)
</script>
<style scoped>
summary {
  cursor: pointer;
  color: var(--workspace-accent);
  font-size: 0.83rem;
  padding-block: 5px;
}
small {
  color: var(--workspace-muted);
}
.citation {
  padding: 12px;
  margin-block: 6px;
  background: var(--workspace-raised);
  border-radius: 10px;
  font-size: 0.825rem;
}
.citation p {
  font-size: inherit;
}
dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
  gap: 5px 20px;
  margin: 8px 0 0;
}
dl div {
  display: flex;
  justify-content: space-between;
  gap: 6px;
}
dt {
  color: var(--workspace-muted);
}
dd {
  margin: 0;
  font-variant-numeric: tabular-nums;
}
</style>
