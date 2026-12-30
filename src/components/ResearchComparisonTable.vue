<template>
  <div class="scroll" tabindex="0" role="region" :aria-label="label">
    <table>
      <thead>
        <tr>
          <th v-for="(header,index) in headers" :key="index" scope="col">{{ header }}</th>
        </tr>
      </thead>
      <tbody><slot /></tbody>
    </table>
  </div>
</template>

<script setup lang="ts">
withDefaults(defineProps<{ label: string; headers?: string[] }>(), { headers: () => [] })
</script>

<style scoped>
.scroll { overflow: auto; margin-bottom: 10px; }
table {
  width: 100%;
  white-space: nowrap;
  text-align: right;
  border-collapse: collapse;
  font-size: .82rem;
  font-variant-numeric: tabular-nums;
}
thead { color: var(--workspace-muted); font-size: .78rem; }
th, tbody :deep(:is(th,td)) { padding: 7px 5px; border-bottom: 1px solid var(--workspace-line); }
th:first-child, tbody :deep(th:first-child) { text-align: left; }
</style>
