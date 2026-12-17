<template>
  <div class="report-content" v-html="safeHtml"></div>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import DOMPurify from 'dompurify'
import { reportTags } from '../../shared/report'

const props = withDefaults(defineProps<{ html?: string; charts?: boolean }>(), { html: '', charts: false })
const chartAttributes = ['viewbox', 'x', 'y', 'width', 'height', 'rx', 'text-anchor']
const safeHtml = computed(() => DOMPurify.sanitize(props.html, {
  ALLOWED_TAGS: props.charts ? [...reportTags, 'figure', 'figcaption', 'svg', 'text', 'rect'] : reportTags,
  ALLOWED_ATTR: props.charts ? ['href', ...chartAttributes] : ['href'],
  ADD_URI_SAFE_ATTR: props.charts ? chartAttributes : [],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
  ALLOWED_URI_REGEXP: /^https?:\/\//i,
}))
</script>

<style scoped>
.report-content {
  min-width: 0;
  overflow-x: auto;
  overflow-wrap: anywhere;
  line-height: 1.8;
  color: var(--workspace-ink);
}
.report-content :deep(:is(h1, h2, h3, h4, h5, h6)) {
  margin: 1.2em 0 .5em;
  font-weight: 650;
  line-height: 1.4;
  color: inherit;
}
.report-content :deep(h1) { font-size: 1.4em; }
.report-content :deep(h2) { font-size: 1.25em; }
.report-content :deep(h3) { font-size: 1.1em; }
.report-content :deep(:is(p, ul, ol, pre, blockquote, table)) { margin: .75em 0; }
.report-content :deep(:is(ul, ol)) { padding-inline-start: 1.5em; }
.report-content :deep(blockquote) { border-inline-start: 3px solid var(--workspace-accent); padding-inline-start: 1em; }
.report-content :deep(a) { color: var(--workspace-accent); text-decoration: underline; }
.report-content :deep(table) { width: 100%; border-collapse: collapse; font-variant-numeric: tabular-nums; }
.report-content :deep(:is(th, td)) { border: 1px solid var(--workspace-line); padding: 6px 10px; text-align: start; }
.report-content :deep(:is(th, pre, code)) { background: var(--workspace-raised); }
.report-content :deep(pre) { padding: 12px; overflow-x: auto; }
.report-content > :deep(:first-child) { margin-top: 0; }
.report-content > :deep(:last-child) { margin-bottom: 0; }
.report-content :deep(section:has(> figure)) {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 255px), 1fr));
  gap: var(--workspace-gap);
}
.report-content :deep(figure) {
  margin: 0;
  padding: var(--workspace-panel-padding);
  border-radius: var(--workspace-radius);
  background: var(--workspace-raised);
  font-variant-numeric: tabular-nums;
}
.report-content :deep(figcaption) { margin-bottom: 6px; font-weight: 600; }
.report-content :deep(figure svg) { display: block; width: 100%; max-width: 420px; margin: auto; font-size: 13px; }
.report-content :deep(figure text) { fill: var(--workspace-ink); }
.report-content :deep(figure rect) { fill: var(--workspace-accent); }
.report-content :deep(figure rect:last-child) { fill: var(--workspace-muted); }
</style>
