<template>
  <a-skeleton v-if="pending" active :paragraph="{ rows: 4 }" />
  <div v-else-if="failed" class="feed-state">
    <a-alert type="warning" show-icon :message="$t('deepResearch.loadFailed')" />
    <a-button @click="$emit('retry')">{{ $t('deepResearch.retry') }}</a-button>
  </div>
  <Empty v-else-if="empty" :description="$t('deepResearch.noData')" />
  <slot v-else />
</template>

<script setup lang="ts">
import { Empty } from 'ant-design-vue'
withDefaults(defineProps<{ pending?: boolean; failed?: boolean; empty?: boolean }>(), {
  pending: false, failed: false, empty: false,
})
defineEmits<{ retry: [] }>()
</script>

<style scoped>
.feed-state { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
</style>
