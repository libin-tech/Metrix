<template>
  <a-modal
    :open="visible"
    :title="$t('admin.selectIcon')"
    @cancel="$emit('close')"
    :footer="null"
    width="580px"
    destroy-on-close
  >
    <a-row :gutter="[8, 8]">
      <a-col v-for="name in iconNames" :key="name" :xs="6" :sm="4">
        <button
          type="button"
          class="icon-item"
          :aria-pressed="selected === name"
          :aria-label="name"
          :title="name"
          @click="$emit('select', name)"
        >
          <component :is="iconMap[name]" aria-hidden="true" />
        </button>
      </a-col>
    </a-row>
  </a-modal>
</template>

<script setup>
import {iconMap} from '../composables/iconMap'

defineProps({
  visible: {type: Boolean, default: false},
  selected: {type: String, default: ''}
})

defineEmits(['select', 'close'])

const iconNames = Object.keys(iconMap).sort()
</script>

<style scoped>
.icon-item {
  display: grid;
  place-items: center;
  width: 100%;
  height: 48px;
  color: var(--workspace-ink);
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-control-radius);
  cursor: pointer;
  font-size: 20px;
  transition: background-color var(--workspace-response);
}

.icon-item:active, .icon-item[aria-pressed='true'] {
  color: var(--workspace-accent);
  background: var(--workspace-soft-accent);
  border-color: var(--workspace-accent);
}

@media (hover: hover) and (pointer: fine) {
  .icon-item:hover:not([aria-pressed='true']) { background: var(--workspace-raised); }
}
</style>
