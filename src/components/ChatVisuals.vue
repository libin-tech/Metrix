<template>
  <section v-if="group" class="visuals" :aria-label="t('chat.visuals')">
    <div class="head">
      <div v-if="groups.length > 1 && expanded" class="tabs" role="group" :aria-label="t('chat.visuals')">
        <button v-for="item in groups" :key="item.tool" type="button"
          :aria-pressed="item.tool === group.tool" @click="selected = item.tool">
          {{ t('chat.panels.' + item.tool) }}
        </button>
      </div>
      <strong v-else>{{ t('chat.panels.' + group.tool) }}</strong>
      <button type="button" class="disclosure" :aria-expanded="expanded" @click="expanded = !expanded">
        {{ t(expanded ? 'chat.collapse' : 'chat.expand') }} <DownOutlined aria-hidden="true" />
      </button>
    </div>
    <template v-if="expanded">
      <p v-if="group.missing.length" class="missing">{{ t('chat.missingData', { names: group.missing.join(' / ') }) }}</p>
      <ChatDatasetPanel :key="group.tool" :charts="group.charts" :tool="group.tool" />
    </template>
  </section>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DownOutlined } from '@ant-design/icons-vue'
import type { ChatSource, ChatTool } from '../../shared/chat'
import { chartGroups } from '../composables/chatCharts'
import ChatDatasetPanel from './ChatDatasetPanel.vue'

const props = withDefaults(defineProps<{ sources?: ChatSource[] }>(), { sources: () => [] })
const { t } = useI18n()
const expanded = ref(true)
const selected = ref<ChatTool>()
const groups = computed(() => chartGroups(props.sources))
const group = computed(() => groups.value.find(item => item.tool === selected.value) ?? groups.value[0])
</script>

<style scoped>
.visuals {
  min-width: 0;
  margin-block: 12px 18px;
  padding: 12px 14px;
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  background: var(--workspace-surface);
  font-variant-numeric: tabular-nums;
  font-size: .88rem;
}
.head, .tabs, button { display: flex; align-items: center; gap: 6px; }
.head { justify-content: space-between; }
.tabs { flex-wrap: wrap; }
button { background: transparent; border: 0; border-radius: 6px; padding: 5px 8px; font: inherit; color: var(--workspace-muted); cursor: pointer; }
button[aria-pressed="true"] { color: var(--workspace-accent); background: var(--workspace-soft-accent); font-weight: 600; }
.disclosure { padding-right: 0; font-size: .8rem; white-space: nowrap; }
.disclosure .anticon { font-size: .66rem; }
.disclosure[aria-expanded="true"] .anticon { transform: rotate(180deg); }
.missing { margin: 8px 0; color: var(--theme-amber); }
@media (max-width: 44rem) { .visuals { padding: 9px; } }
</style>
