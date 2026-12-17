<template>
  <dl class="metrics">
    <div v-for="item in items" :key="item.label">
      <dt><i v-if="item.color" aria-hidden="true" :style="{ backgroundColor: item.color }" />{{ item.label }}</dt>
      <dd :class="{ 'text-green': item.valueColor === 'green' }">{{ item.value }}</dd>
      <small v-if="item.note">{{ item.note }}</small>
    </div>
  </dl>
</template>

<script setup lang="ts">
withDefaults(defineProps<{
  items?: { label: string; value: string; note?: string; color?: string; valueColor?: 'green' }[]
}>(), { items: () => [] })
</script>

<style scoped>
.metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 8px; margin: 10px 0 16px; }
.metrics > div { min-width: 0; border: 1px solid var(--workspace-line); background: var(--workspace-raised); padding: 10px 12px; border-radius: var(--workspace-control-radius); }
dt, small { color: var(--workspace-muted); font-size: .85rem; }
dt i { display: inline-block; width: 8px; height: 8px; margin-inline-end: 6px; border-radius: 50%; }
dd { margin: 4px 0 0; font-size: 1.22rem; font-variant-numeric: tabular-nums; font-weight: 650; }
.text-green { color: var(--theme-green); }
</style>
