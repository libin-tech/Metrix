<template>
  <div class="events">
    <div class="categories" role="group" :aria-label="t('deepResearch.events')">
      <a-button v-for="item in eventCategories" :key="item" :type="category === item ? 'primary' : 'default'"
        :aria-pressed="category === item" @click="category = item">
        {{ t('deepResearch.' + item) }}
      </a-button>
    </div>
    <ResearchFeedState :pending="pending" :failed="failed" :empty="!result?.length" @retry="reload">
      <ol class="timeline">
        <li v-for="event in visible" :key="event.id">
          <div class="event-meta">
            <time :datetime="event.date?.slice(0, 10)">{{ event.date || '—' }}</time>
            <span v-if="event.source">{{ event.source }}</span>
            <a-tag v-if="event.rating">{{ event.rating }}</a-tag>
          </div>
          <h3>
            <a v-if="event.url" :href="event.url" target="_blank" rel="noopener noreferrer">{{ event.title }} <ExportOutlined /></a>
            <template v-else>{{ event.title }}</template>
          </h3>
          <p v-if="event.summary">{{ event.summary }}</p>
          <ResearchEarnings v-if="event.results" :cumulative="event.results" :quarter="event.quarterResults" />
          <dl v-if="event.dates" class="milestones">
            <div v-for="milestone in event.dates" :key="milestone.label">
              <dt>{{ t('deepResearch.' + milestone.label) }}</dt><dd>{{ milestone.date || '—' }}</dd>
            </div>
          </dl>
        </li>
      </ol>
      <a-button v-if="visible.length < (result?.length ?? 0)" @click="limit += 6">{{ t('deepResearch.more') }}</a-button>
      <small v-if="category === 'earnings'">{{ t('deepResearch.earningsMethod') }}</small>
      <small>{{ t('deepResearch.eastmoney') }}</small>
    </ResearchFeedState>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, toRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ExportOutlined } from '@ant-design/icons-vue'
import { eventCategories } from '../../shared/research'
import { useResearchFeed } from '../composables/useResearchFeed'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchEarnings from './ResearchEarnings.vue'

const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t } = useI18n()
const category = ref<(typeof eventCategories)[number]>('earnings')
const { result, pending, failed, reload } = useResearchFeed(category, toRef(props, 'code'))
const limit = ref(6)
const visible = computed(() => (result.value ?? []).slice(0, limit.value))
watch(category, () => { limit.value = 6 })
</script>

<style scoped>
.categories { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 20px; }
.timeline { list-style: none; margin: 0 0 16px 5px; padding: 0 0 0 16px; border-inline-start: 1px solid var(--workspace-line); }
.timeline li { position: relative; padding: 0 0 18px; }
.timeline li:last-child { padding-bottom: 0; }
.timeline li::before { content: ''; position: absolute; top: 6px; inset-inline-start: -21px; width: 9px; height: 9px; border: 1px solid var(--workspace-accent); border-radius: 50%; background: var(--workspace-surface); }
.event-meta { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; color: var(--workspace-muted); font-size: .86rem; }
h3 { margin: 4px 0 0; font-size: 1rem; overflow-wrap: anywhere; }
p { color: var(--workspace-muted); line-height: 1.5; margin: 6px 0; }
.milestones { display: flex; flex-wrap: wrap; margin: 10px 0 0; gap: 8px 16px; }
.milestones div { padding-inline-start: 8px; border-inline-start: 2px solid var(--workspace-line); font-variant-numeric: tabular-nums; }
dt, small { color: var(--workspace-muted); font-size: .83rem; }
dd { margin: 0; }
small { display: block; margin: 8px 0 0; }
</style>
