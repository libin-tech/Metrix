<template>
  <RouterLink class="metrix-brand" :class="{ 'brand-vertical': layout === 'vertical' }" :to="to">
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
  width: 150px;
  max-width: 100%;
  height: 46px;
  overflow: hidden;
  text-decoration: none;
}

.metrix-brand.brand-vertical {
  width: 104px;
  height: 90px;
}

.brand-logo {
  position: absolute;
  inset: 50% auto auto 50%;
  transform: translate(-52.25%, -51%);
  display: block;
  width: 120%;
  max-width: none;
  height: auto;
}

.brand-vertical .brand-logo {
  inset: calc(50% - 2px) auto auto calc(50% - 8px);
  transform: translate(-50%, -50%);
  width: 156px;
}

@media (max-width: 550px) {
  .public-header .metrix-brand {
    flex: 1 0 80px;
    max-width: 150px;
  }
}
</style>
