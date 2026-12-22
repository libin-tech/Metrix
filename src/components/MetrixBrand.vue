<template>
  <RouterLink class="metrix-brand" :class="{ 'brand-vertical': layout === 'vertical', 'brand-dark': isDark }" :to="to">
    <img class="brand-logo" :src="logo.src" alt="Metrix" :width="logo.width" :height="logo.height" />
  </RouterLink>
</template>

<script setup lang="ts">
import {computed} from 'vue'
import {useTheme} from '../composables/useTheme'
import {brandLogos, type BrandLayout} from '../data/brandLogos'

const props = withDefaults(defineProps<{to?: string; layout?: BrandLayout}>(), {
  to: '/',
  layout: 'horizontal',
})
const {isDark} = useTheme()
const logo = computed(() => brandLogos[props.layout][isDark.value ? 'dark' : 'light'])
</script>

<style scoped>
.metrix-brand {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-self: start;
  flex: none;
  width: 132px;
  height: 40px;
  overflow: hidden;
  text-decoration: none;
}

.metrix-brand.brand-vertical {
  width: 104px;
  height: 90px;
}

.brand-logo {
  position: absolute;
  inset: 50% auto auto calc(50% - 3px);
  transform: translate(-50%, -50%);
  display: block;
  width: 156px;
  max-width: none;
  height: auto;
  mix-blend-mode: darken;
}

.brand-vertical .brand-logo {
  inset: calc(50% - 2px) auto auto calc(50% - 8px);
}

.brand-dark .brand-logo {
  mix-blend-mode: lighten;
}
</style>
