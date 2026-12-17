<template>
  <ResearchFeedState :pending="pending" :failed="failed" :empty="!result?.length" @retry="reload">
    <a-table :data-source="result" :columns="columns" row-key="id" size="small"
      :pagination="{ pageSize: 12, showSizeChanger: false }" :scroll="{ x: 650 }">
      <template #bodyCell="{ column, text }">
        <template v-if="column.dataIndex === 'shares'">{{ text == null ? '—' : number.format(text) }}</template>
        <template v-else>{{ text || '—' }}</template>
      </template>
    </a-table>
    <small>{{ t('deepResearch.eastmoney') }}</small>
  </ResearchFeedState>
</template>

<script setup lang="ts">
import { computed, ref, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useResearchFeed } from '../composables/useResearchFeed'
import ResearchFeedState from './ResearchFeedState.vue'

const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const { result, pending, failed, reload } = useResearchFeed(ref('executives'), toRef(props, 'code'))
const columns = computed(() => ['name', 'position', 'since', 'education', 'shares'].map((key) => ({
  title: t('deepResearch.' + key), dataIndex: key, key,
})))
const number = computed(() => new Intl.NumberFormat(locale.value))
</script>
