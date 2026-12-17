<template>
  <Tabs v-model:activeKey="selected" :animated="false">
    <TabPane v-for="item in scoringTabs" :key="item" :tab="$t('deepResearch.' + item)">
      <template v-if="selected === item">
        <ResearchStrength v-if="item === 'priceStrength'" :code="code" />
        <ResearchHighlights v-else-if="item === 'investmentHighlights'" :code="code" />
        <ResearchScoreSignals v-else :type="item" :code="code" />
      </template>
    </TabPane>
  </Tabs>
</template>
<script setup lang="ts">
import { ref } from 'vue'
import { Tabs, TabPane } from 'ant-design-vue'
import ResearchStrength from './ResearchStrength.vue'
import ResearchHighlights from './ResearchHighlights.vue'
import ResearchScoreSignals from './ResearchScoreSignals.vue'

defineProps<{ code: string }>()
const scoringTabs = ['priceStrength', 'investmentHighlights', 'mainControl', 'marketHeat', 'capitalTrends'] as const
const selected = ref<typeof scoringTabs[number]>('priceStrength')
</script>
