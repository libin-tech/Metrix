<template>
  <header class="site-header">
    <div class="public-header site-header-inner">
      <MetrixBrand to="/about#top" />
      <nav class="site-nav" :aria-label="t('landing.navigation')">
        <RouterLink
          v-for="(item, id) in siteSections"
          :key="id"
          :to="{path: '/about', hash: '#' + id}"
          :aria-current="route.path === '/about' && route.hash === '#' + id ? 'location' : undefined"
        >
          <span class="wide-label">{{ t(item.label) }}</span>
          <span class="short-label">{{ t('landing.shortNav.' + id) }}</span>
        </RouterLink>
        <RouterLink to="/help" :aria-current="route.path.startsWith('/help') ? 'page' : undefined">
          <span class="wide-label">{{ t('help.title') }}</span>
          <span class="short-label">{{ t('landing.shortNav.help') }}</span>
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
import {siteSections} from '../data/siteNavigation'
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {ArrowRightOutlined} from '@ant-design/icons-vue'
import LanguageToggle from './LanguageToggle.vue'
import MetrixBrand from './MetrixBrand.vue'
import ThemeToggle from './ThemeToggle.vue'

const {t} = useI18n()
const route = useRoute()
</script>

<style scoped>
.site-header {
  position: sticky;
  top: 0;
  z-index: 10;
  background: var(--site-bg, var(--workspace-surface));
  border-bottom: 1px solid var(--site-line, var(--workspace-line));
  color: var(--site-ink, var(--workspace-ink));
}
.site-header-inner {
  width: min(100%, 1424px);
  padding-inline: max(min(5vw, 72px), env(safe-area-inset-left)) max(min(5vw, 72px), env(safe-area-inset-right));
  min-height: 76px;
}
.site-nav { display: flex; gap: clamp(16px, 2.4vw, 38px); align-items: center; }
.short-label { display: none; }
.site-nav a {
  position: relative;
  padding-block: 10px;
  color: inherit;
  opacity: .82;
  font-size: 15px;
  font-weight: 520;
  text-decoration: none;
  white-space: nowrap;
  transition: color var(--workspace-response), opacity var(--workspace-response);
}
.site-nav a[aria-current] { color: var(--site-tone, var(--workspace-accent)); opacity: 1; }
.site-nav a[aria-current]::after { content: ''; position: absolute; inset: auto 0 0; height: 2px; background: currentColor; }
.public-header-actions { gap: 4px; flex-wrap: nowrap; }
.site-header :deep(.theme-toggle), .site-header :deep(.language-toggle) {
  width: 36px;
  height: 36px;
  padding: 0;
  font-size: 17px;
  color: inherit;
  border: 0;
  background: none;
  box-shadow: none;
  justify-content: center;
}
.site-header :deep(.theme-label), .site-header :deep(.language-label) { display: none; }
.header-start {
  display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  min-height: 40px; margin-left: 12px; padding: 8px 18px;
  border-radius: 6px; font-size: 14px; font-weight: 620;
  text-decoration: none; white-space: nowrap; color: white; background: #0864e5;
  transition: background-color var(--workspace-response);
}
@media (hover: hover) and (pointer: fine) {
  .site-nav a:hover, .site-header :deep(.theme-toggle:hover), .site-header :deep(.language-toggle:hover) {
    opacity: 1; color: var(--site-tone, var(--workspace-accent));
  }
  .header-start:hover { color: white; background: #0076fa; }
}
@media (max-width: 1160px) {
  .site-header-inner { padding-inline: 3vw; gap: 14px; }
  .site-nav { gap: 16px; }
  .site-nav a { font-size: 14px; }
}
@media (max-width: 1020px) {
  .site-header-inner { flex-wrap: wrap; gap: 2px 12px; padding-block: calc(10px + env(safe-area-inset-top)) 4px; }
  .site-nav { order: 1; width: 100%; justify-content: flex-start; overflow-x: auto; scrollbar-width: thin; }
}
@media (max-width: 550px) {
  .site-header-inner { padding-inline: 14px; gap: 2px 6px; }
  .site-nav { gap: 8px; justify-content: space-between; }
  .short-label { display: inline; }
  .wide-label { display: none; }
  .site-nav a { font-size: 13px; padding-block: 7px; }
  .header-start { min-height: 36px; margin-left: 2px; padding: 7px 10px; font-size: 12px; }
  .public-header-actions { gap: 0; }
}
</style>
