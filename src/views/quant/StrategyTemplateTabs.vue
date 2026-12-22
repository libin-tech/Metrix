<template>
  <a-tabs default-active-key="featured">
    <template v-if="$slots.rightExtra" #rightExtra>
      <slot name="rightExtra" />
    </template>
    <a-tab-pane v-for="group in groups" :key="group.key" :tab="group.label">
      <div class="quant-actions">
        <a-button
          v-for="item in group.items"
          :key="item.name"
          :type="activePreset === item.name ? 'primary' : 'default'"
          @click="emit('select', item, group.key === 'research')"
          >{{ t('quant.presetLabels.' + item.name) }}</a-button
        >
      </div>
    </a-tab-pane>
  </a-tabs>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { StrategyDefinition } from '../../../shared/quant.ts'

const props = withDefaults(
  defineProps<{
    featured: StrategyDefinition[]
    research: StrategyDefinition[]
    activePreset?: string
  }>(),
  { activePreset: '' },
)
const emit = defineEmits<{
  select: [item: StrategyDefinition, researchTemplate: boolean]
}>()
const { t } = useI18n()
const groups = computed(() => [
  { key: 'featured', label: t('quant.presets'), items: props.featured },
  { key: 'research', label: t('quant.researchAndAnalysis'), items: props.research },
])
</script>
