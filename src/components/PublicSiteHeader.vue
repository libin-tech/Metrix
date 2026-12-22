<template>
  <header class="site-header">
    <div class="public-header site-header-inner">
      <MetrixBrand to="/about" />
      <nav class="site-nav" :aria-label="t('landing.navigation')">
        <RouterLink
          v-for="item in navigation"
          :key="item.hash"
          :to="{path: '/about', hash: item.hash}"
          :aria-current="route.path === '/about' && (route.hash || '#top') === item.hash ? 'location' : undefined"
        >{{ t(item.label) }}</RouterLink>
        <RouterLink to="/help" :aria-current="route.path.startsWith('/help') ? 'page' : undefined">
          {{ t('help.title') }}
        </RouterLink>
      </nav>
      <div class="public-header-actions">
        <ThemeToggle />
        <LanguageToggle />
        <RouterLink class="header-start" to="/workspace">{{ t('landing.openWorkspace') }} <ArrowRightOutlined aria-hidden="true" /></RouterLink>
      </div>
    </div>
  </header>
</template>

<script setup lang="ts">
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {ArrowRightOutlined} from '@ant-design/icons-vue'
import LanguageToggle from './LanguageToggle.vue'
import MetrixBrand from './MetrixBrand.vue'
import ThemeToggle from './ThemeToggle.vue'

const {t} = useI18n()
const route = useRoute()
const navigation = [
  {hash: '#quant', label: 'quant.title'},
  {hash: '#trading', label: 'landing.navigationTrading'},
  {hash: '#research', label: 'menu.deepResearch'},
  {hash: '#features', label: 'landing.navigationFeatures'}
]
</script>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 10;
  background: var(--workspace-surface);
  border-bottom: 1px solid var(--workspace-line);
}
@supports (backdrop-filter: blur(12px)) {
  .site-header { background: var(--workspace-material); backdrop-filter: blur(20px) saturate(155%); }
}
.site-header-inner { width: min(100%, 1360px); min-height: 66px; }
.site-nav { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 0 clamp(14px, 2vw, 28px); }
.site-nav a { position: relative; padding-block: 9px; color: var(--workspace-muted); font-size: 14px; font-weight: 550; text-decoration: none; white-space: nowrap; }
.site-nav a:hover, .site-nav a[aria-current] { color: var(--workspace-accent); }
.site-nav a[aria-current]::after { position: absolute; inset: auto 0 3px; height: 2px; background: currentColor; content: ''; }
.header-start {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px;
  min-height: 38px; padding: 8px 16px; border-radius: 9px; font-size: 13px; font-weight: 650;
  color: var(--workspace-on-primary); background: var(--workspace-primary); text-decoration: none; white-space: nowrap;
}
.header-start:hover { color: var(--workspace-on-primary); background: var(--workspace-primary-hover); }
@media (max-width: 960px) {
  .site-header-inner { flex-wrap: wrap; gap: 2px 12px; padding-block: 8px 4px; }
  .site-nav { order: 1; width: 100%; justify-content: flex-start; flex-wrap: nowrap; overflow-x: auto; scrollbar-width: thin; }
}
@media (max-width: 550px) {
  .site-nav { gap: 0 14px; }
  .site-nav a { font-size: 13px; padding-block: 6px; }
  .header-start { padding: 7px 10px; font-size: 12px; }
}
@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .site-header { background: var(--workspace-surface); backdrop-filter: none; }
}
</style>
