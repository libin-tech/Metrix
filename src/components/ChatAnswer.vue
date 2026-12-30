<template>
  <section ref="root" class="response" @click.capture="openSource" @keydown.enter.capture="openSource" @keydown.space.capture="openSource">
    <div v-if="!streaming && content" class="reading-tools">
      <a-button v-if="!reading" type="text" size="small" @click="reader = true">
        <FullscreenOutlined />{{ t('chat.fullscreen') }}
      </a-button>
      <a-dropdown :trigger="['click']" @open-change="refreshBlocks">
        <a-button type="text" size="small"><CopyOutlined />{{ t('chat.copyPart') }}<DownOutlined /></a-button>
        <template #overlay>
          <a-menu class="pieces" @click="({key}) => emit('copy', pieces[Number(key)].text)">
            <a-menu-item v-for="(piece,i) in pieces" :key="String(i)">{{ piece.label }}</a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>
      <nav v-if="headings.length" :aria-label="t('chat.chapters')">
        <button v-for="(heading,i) in headings" :key="i" type="button" @click="jump(i)">{{ heading }}</button>
      </nav>
    </div>
    <div v-if="parts.lead" class="answer-body lead">
      <div v-if="generated && !streaming" class="evidence">
        <span>{{ t('chat.interpretation') }}</span>
        <button type="button" v-for="id in leadSources" :key="id" @click="locate(id)">{{ t('chat.locate', {id}) }}</button>
      </div>
      <MarkdownRender :fade="false" :is-dark="isDark" :content="parts.lead" :final="!streaming || !!parts.body" />
    </div>
    <ChatVisuals v-if="charts.some(source => source.datasets?.length)" class="answer-visuals" :sources="charts" />
    <div v-if="parts.body" class="answer-body">
      <MarkdownRender :fade="false" :is-dark="isDark" :content="parts.body" :final="!streaming" />
    </div>
    <ChatSources v-if="sources.length" :sources="sources" :citation-warning="citationWarning" :issues="issues" />
    <a-modal v-if="reader" v-model:open="reader" :title="t('menu.chat')" :footer="null" width="100%"
      :style="{top:0, padding:0, maxWidth:'100vw', margin:0}" :body-style="{minHeight:'calc(100dvh - 78px)'}"
      destroy-on-close>
      <ChatAnswer reading :generated="generated" :scope="scope" :content="content" :sources="sources" :citation-warning="citationWarning" :issues="issues"
        @copy="emit('copy', $event)" />
    </a-modal>
  </section>
</template>
<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { CopyOutlined, DownOutlined, FullscreenOutlined } from '@ant-design/icons-vue'
import MarkdownRender from 'markstream-vue'
import ChatSources from './ChatSources.vue'
import { scopedSources, type ChatScope, type ChatSource } from '../../shared/chat'
import { splitConclusion } from '../composables/chatReading'
import { useTheme } from '../composables/useTheme'

const ChatVisuals = defineAsyncComponent(() => import('./ChatVisuals.vue'))
const props = withDefaults(defineProps<{
  generated?: boolean; scope?: ChatScope; content?: string; sources?: ChatSource[]; streaming?: boolean; citationWarning?: boolean; reading?: boolean; issues?: string[]
}>(), { generated:false, content: '', sources: () => [], streaming: false, citationWarning: false, reading: false, issues: () => [] })
const emit = defineEmits<{ copy: [text: string]; navigate: [] }>()
const { t } = useI18n()
const { isDark } = useTheme()
const reader = ref(false)
const root = ref<HTMLElement>()
const charts = computed(() => scopedSources(props))
const parts = computed(() => splitConclusion(props.content))
const leadSources = computed(() => {
  if (!props.generated || props.streaming) return []
  const refs = [...parts.value.lead.matchAll(/\[(\d+)\]/g)].map(m=>Number(m[1]))
  return [...new Set(refs)].filter(id => props.sources.some(s => s.id===id && s.facts.length))
})
const headings = computed(() => props.streaming ? [] : Array.from(props.content.matchAll(/^#{1,3}\s+(.+)$/gm), m => m[1].replaceAll('**', '')))
const pieces = ref<{label: string; text: string}[]>([])
function jump(index: number) {
  emit('navigate')
  root.value?.querySelectorAll('.answer-body :is(h1,h2,h3)')[index]?.scrollIntoView({block:'start'})
}
function refreshBlocks(open: boolean) {
  if (!open || !root.value) return
  const blocks = root.value.querySelectorAll<HTMLElement>('.answer-body :is(p,li,table,pre), .answer-visuals table')
  const entries = Array.from(blocks).filter((node) => !node.parentElement?.closest('li, table, pre'))
  pieces.value = entries.map((node, i) => {
    const table = node instanceof HTMLTableElement
    const text = table
      ? Array.from(node.rows, (row) => Array.from(row.cells, cell => cell.innerText.replace(/\n/g, ' ')).join('\t')).join('\n')
      : node.innerText.trim()
    const prefix = table ? t('chat.tablePart') : i === 0 ? t('chat.conclusion') : String(i + 1)
    return { label: prefix + ' · ' + text.slice(0, 28).replace(/\s+/g, ' '), text }
  }).filter(item => item.text)
  if (!pieces.value.length) pieces.value = [{label: t('chat.copy'), text: props.content}]
}
function openSource(event: MouseEvent | KeyboardEvent) {
  if (!(event.target instanceof Element)) return
  const marker = event.target.closest('.reference-node')
  const id = Number(marker?.textContent)
  if (!marker || !Number.isSafeInteger(id)) return
  event.preventDefault()
  locate(id)
}
function locate(id:number) {
  const source = root.value?.querySelector<HTMLDetailsElement>('details[data-source="' + id + '"]')
  if (!source) return
  emit('navigate')
  source.open = true
  source.querySelector('summary')?.focus({preventScroll: true})
  source.scrollIntoView({block: 'nearest'})
}
</script>
<style scoped>
.response { max-width: 54rem; margin-inline: auto; min-width: 0; color: var(--workspace-ink); }
.evidence {display:flex; align-items:center; gap:8px; flex-wrap:wrap; font-size:.76rem; color:var(--workspace-muted); margin-bottom:4px}
.evidence button {font:inherit; padding:0; border:0; background:none; color:var(--workspace-accent); cursor:pointer}
.reading-tools, nav { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.reading-tools { margin-bottom: 8px; }
.reading-tools :deep(.ant-btn), nav button { color: var(--workspace-muted); font-size: .77rem; }
nav { margin-inline-start: auto; }
nav button { background: transparent; color: var(--workspace-accent); cursor: pointer; border: 0; padding: 4px 6px; }
.pieces { max-height: 45vh; overflow: auto; max-width: min(24rem, 90vw); }
.answer-body :deep(:is(h1,h2,h3)) { scroll-margin-top: 12px; }
.answer-body {
  font-size: .875rem;
  font-family: var(--workspace-font);
  color: var(--workspace-ink);
  line-height: 1.75;
  font-variant-numeric: tabular-nums;
  overflow-wrap: anywhere;
}
.answer-body :deep(.markstream-vue) { font: inherit; color: inherit; }
.answer-body :deep(.reference-node) { color: var(--workspace-accent); background: var(--workspace-soft-accent); font-weight: 600; }
.answer-body :deep(:is(p, li, td, th, blockquote)) { font: inherit; color: inherit; }
.answer-body :deep(p) { margin: 0 0 .85em; }
.answer-body :deep(:is(h1,h2,h3,h4,h5,h6)) {
  color: inherit;
  font-family: inherit;
  font-size: 1.06em;
  font-weight: 650;
  line-height: 1.5;
  margin: 1.35em 0 .5em;
  letter-spacing: 0;
}
.answer-body :deep(:is(h1,h2)) { font-size: 1.2em; }
.answer-body :deep(strong) { color: inherit; font-weight: 650; }
.answer-body :deep(:is(ul,ol)) { padding-inline-start: 1.5em; margin: .5em 0 1em; }
.answer-body :deep(li + li) { margin-top: .35em; }
.answer-body :deep(li::marker) { color: var(--workspace-accent); }
.answer-body :deep(.table-node-wrapper) { overflow-x: auto; margin-block: .8em; border-color: var(--workspace-line); box-shadow: none; }
.answer-body :deep(table.table-node) { table-layout: auto; width: 100%; margin: 0; font-size: .93em; line-height: 1.6; border-collapse: collapse; }
.answer-body :deep(:is(td,th)) { padding: .6em .9em; border: 1px solid var(--workspace-line); min-width: 6.75em; word-break: normal; overflow-wrap: normal; }
.answer-body :deep(.table-node thead th) { background: var(--workspace-raised); font-weight: 600; }
.answer-body :deep(pre) { max-width: 100%; overflow-x: auto; font-size: .9em; }
.answer-body :deep(blockquote) { margin: 1em 0; padding-inline-start: 14px; border-inline-start: 3px solid var(--workspace-accent); color: var(--workspace-muted); }
</style>
