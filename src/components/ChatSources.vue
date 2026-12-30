<template>
  <section class="sources" :aria-label="t('chat.sources')">
    <header>{{ t('chat.sources') }} <span>{{ sources.length }}</span></header>
    <p v-if="citationWarning" class="warning">{{ t('chat.citationWarning') }}
      <span v-if="issues.length">{{ t('chat.checkValues') }} · {{ issues.join(' / ') }}</span>
    </p>
    <details v-for="source in sources" :key="source.id" :data-source="source.id">
      <summary>
        <span class="reference">[{{ source.id }}]</span>
        <span class="subject">
          <strong v-if="source.stock">{{ source.stock.name }} <small>{{ source.stock.code }}</small></strong>
          <strong v-if="source.members">{{ source.members.map(s => s.name).join(' / ') }}</strong>
          {{ t('chat.tools.' + source.tool) }}
        </span>
        <span class="date">{{ source.asOf }}</span>
        <DownOutlined aria-hidden="true" />
        <span v-if="source.warning" class="warning">{{ source.warning }}</span>
      </summary>
      <small v-if="source.collectedAt">{{ t('chat.collectedAt', {time:source.collectedAt}) }}</small>
      <ul v-if="source.facts.length">
        <li v-for="(fact, index) in source.facts" :key="index">{{ fact }}</li>
      </ul>
    </details>
  </section>
</template>

<script setup lang="ts">
import { DownOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { ChatSource } from '../../shared/chat'

withDefaults(defineProps<{ sources: ChatSource[]; citationWarning?: boolean; issues?: string[] }>(), { citationWarning: false, issues: () => [] })
const { t } = useI18n()
</script>

<style scoped>
.sources {
  margin-top: 1.2em;
  padding: 12px 15px 4px;
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  color: var(--workspace-muted);
  font-size: .84rem;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
header { color: var(--workspace-ink); font-weight: 600; margin-bottom: 3px; }
header span { margin-inline-start: 4px; color: var(--workspace-muted); font-weight: 450; }
details + details { border-top: 1px solid var(--workspace-line); }
summary {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto auto;
  align-items: baseline;
  gap: 3px 10px;
  list-style: none;
  cursor: pointer;
  padding: 9px 0;
}
summary::-webkit-details-marker { display: none; }
summary .anticon { font-size: .68rem; align-self: center; }
details[open] .anticon { transform: rotate(180deg); }
.reference { color: var(--workspace-accent); font-weight: 600; }
.subject strong { color: var(--workspace-ink); margin-inline-end: 6px; font-weight: 600; }
.date, small { font-size: .78rem; color: var(--workspace-muted); font-weight: 400; }
.warning { color: var(--theme-amber); grid-column: 2 / -1; margin: 0; }
ul { list-style: none; padding: 10px 12px; margin: 0 0 10px; border-radius: var(--workspace-control-radius); background: var(--workspace-raised); color: var(--workspace-ink); }
li + li { margin-top: 5px; }
@media (max-width: 44rem) {
  .sources { padding-inline: 10px; }
  summary { grid-template-columns: auto minmax(0, 1fr) auto; gap: 2px 7px; }
  .date { grid-area: 2 / 2 / 3 / -1; }
  .subject strong { display: block; }
}
</style>
