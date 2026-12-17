<template>
  <ResearchFeedState v-if="!checking" :pending="pending" :failed="failed" :empty="!result?.length" @retry="reload">
    <ul class="highlights">
      <li v-for="(item, index) in result" :key="index">
        <h3>{{ item.title }}</h3>
        <p>{{ item.content }}</p>
      </li>
    </ul>
    <p class="source">{{ $t('deepResearch.highlightSource') }}</p>
  </ResearchFeedState>
</template>
<script lang="ts">
import { toRef } from 'vue'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import ResearchFeedState from './ResearchFeedState.vue'

const useHighlights = researchSnapshot('investmentHighlights')
</script>
<script setup lang="ts">
const props = defineProps<{ code: string }>()
const { checking, pending, failed, result, reload } = useHighlights(toRef(props, 'code'))
</script>
<style scoped>
.highlights { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr)); gap: 10px; list-style: none; margin: 0; padding: 0; }
.highlights li { border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); padding: 10px 14px; }
.highlights h3 { font-size: .96rem; margin: 0 0 5px; }
.highlights p { line-height: 1.6; white-space: pre-line; margin: 0; font-size: .88rem; overflow-wrap: anywhere; }
.source { color: var(--workspace-muted); font-size: .83rem; margin: 10px 0 0; }
</style>
