<template>
  <a-drawer
    :open="open"
    :width="'min(900px, 100vw)'"
    :body-style="{ padding: 0 }"
    placement="right"
    class="settings-drawer"
    @update:open="$emit('update:open', $event)"
    @after-open-change="$emit('after-open-change', $event)"
  >
    <template #title>
      <span class="drawer-title">{{ $t('settingsHub.title') }}</span>
    </template>

    <section v-if="!selectedEntry" ref="hubPanel" class="settings-hub" tabindex="-1">
      <section v-for="group in groups" :key="group.key" class="entry-group">
        <h3>{{ $t(`settingsHub.${group.key}`) }}</h3>
        <div class="settings-entry-list">
          <button
            v-for="entry in group.items"
            :key="entry.key"
            type="button"
            class="settings-entry"
            @click="selectedKey = entry.key"
          >
            <span class="entry-icon" :class="entry.key"><component :is="entry.icon" /></span>
            <span class="entry-copy"
              ><strong>{{ entry.title }}</strong
              ><small>{{ entry.description }}</small></span
            >
            <RightOutlined class="entry-arrow" />
          </button>
        </div>
      </section>
    </section>

    <div v-else class="settings-layout">
      <nav class="settings-nav" :aria-label="$t('settingsHub.navigation')">
        <button type="button" class="nav-overview" @click="selectedKey = null">
          <ArrowLeftOutlined /><span>{{ $t('settingsHub.overview') }}</span>
        </button>
        <div class="nav-section">
          <button
            v-for="entry in entries"
            :key="entry.key"
            type="button"
            :class="{ selected: selectedKey === entry.key }"
            :aria-current="selectedKey === entry.key ? 'page' : undefined"
            @click="selectedKey = entry.key"
          >
            <component :is="entry.icon" /><span>{{ entry.title }}</span>
          </button>
        </div>
      </nav>
      <section ref="detailPanel" class="settings-page" :aria-label="selectedEntry.title" tabindex="-1">
        <component :is="selectedEntry.component" :key="selectedEntry.key" />
      </section>
    </div>
  </a-drawer>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import {
  ArrowLeftOutlined,
  BellOutlined,
  BookOutlined,
  DatabaseOutlined,
  FileTextOutlined,
  HistoryOutlined,
  RobotOutlined,
  RightOutlined,
  WalletOutlined,
} from '@ant-design/icons-vue'

const emit = defineEmits(['update:open', 'after-open-change'])
const props = defineProps({
  open: { type: Boolean, default: false },
})

const { t } = useI18n()
const route = useRoute()
const selectedKey = ref(null)
const hubPanel = ref(null)
const detailPanel = ref(null)
const pageComponents = {
  aiModel: defineAsyncComponent(() => import('../views/AiModelConfig.vue')),
  notification: defineAsyncComponent(() => import('../views/NotificationConfig.vue')),
  newsSource: defineAsyncComponent(() => import('../views/NewsSourceConfig.vue')),
  marketData: defineAsyncComponent(() => import('../views/MarketDataConfig.vue')),
  stockBasic: defineAsyncComponent(() => import('../views/StockBasic.vue')),
  logs: defineAsyncComponent(() => import('../views/LogManagement.vue')),
  accounts: defineAsyncComponent(() => import('../views/AccountManagement.vue')),
}

const entries = computed(() =>
  [
    { key: 'aiModel', icon: RobotOutlined, group: 'services' },
    { key: 'marketData', icon: DatabaseOutlined, group: 'services' },
    { key: 'newsSource', icon: FileTextOutlined, group: 'services' },
    { key: 'notification', icon: BellOutlined, group: 'services' },
    { key: 'stockBasic', icon: BookOutlined, group: 'management' },
    { key: 'accounts', icon: WalletOutlined, group: 'management' },
    { key: 'logs', icon: HistoryOutlined, group: 'management' },
  ].map((entry) => ({
    ...entry,
    title: t(`settingsHub.entries.${entry.key}.title`),
    description: t(`settingsHub.entries.${entry.key}.description`),
    component: pageComponents[entry.key],
  })),
)

const groups = computed(() =>
  ['services', 'management'].map((key) => ({
    key,
    items: entries.value.filter((entry) => entry.group === key),
  })),
)

const selectedEntry = computed(() => entries.value.find((entry) => entry.key === selectedKey.value) || null)

watch(
  selectedKey,
  () => {
    if (!props.open) return
    const panel = selectedKey.value ? detailPanel.value : hubPanel.value
    panel?.focus({ preventScroll: true })
  },
  { flush: 'post' },
)

watch(
  () => route.fullPath,
  () => emit('update:open', false),
)

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) selectedKey.value = null
  },
)
</script>

<style scoped>
.drawer-title {
  color: var(--workspace-ink);
  font-size: 1.12rem;
  font-weight: 680;
}
.settings-hub {
  max-width: 44rem;
  margin-inline: auto;
  padding: clamp(16px, 4vw, 36px) 20px;
}
.settings-hub:focus,
.settings-page:focus {
  outline: none;
}
.entry-group + .entry-group {
  margin-top: 24px;
}
.entry-group h3 {
  margin: 0 0 8px 4px;
  font-size: 0.82rem;
  font-weight: 560;
  color: var(--workspace-muted);
}
.settings-entry-list {
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  overflow: hidden;
}
.settings-entry,
.settings-nav button {
  display: flex;
  align-items: center;
  width: 100%;
  border: 0;
  background: transparent;
  font: inherit;
  color: var(--workspace-ink);
  cursor: pointer;
  text-align: start;
  transition: background var(--workspace-response);
}
.settings-entry {
  gap: 14px;
  padding: 14px 18px;
  position: relative;
}
.settings-entry + .settings-entry::before {
  content: '';
  position: absolute;
  top: 0;
  left: 68px;
  right: 0;
  border-top: 1px solid var(--workspace-line);
}
.settings-entry:hover,
.settings-nav button:hover {
  background: var(--workspace-raised);
}
.settings-entry:active,
.settings-nav button.selected {
  background: var(--workspace-soft-accent);
}
.settings-entry:focus-visible,
.settings-nav button:focus-visible {
  outline-offset: -2px;
}
.entry-icon {
  display: grid;
  place-items: center;
  flex: none;
  width: 36px;
  height: 36px;
  font-size: 18px;
  border-radius: 10px;
  color: var(--workspace-accent);
  background: var(--workspace-soft-accent);
}
.entry-icon.aiModel {
  color: var(--theme-purple);
  background: var(--theme-purple-surface);
}
.entry-icon.marketData,
.entry-icon.accounts {
  color: var(--theme-green);
  background: var(--theme-green-surface);
}
.entry-icon.notification {
  color: var(--theme-amber);
  background: var(--theme-amber-surface);
}
.entry-copy {
  flex: 1;
  min-width: 0;
}
.entry-copy strong,
.entry-copy small {
  display: block;
}
.entry-copy strong {
  font-size: 0.96rem;
  font-weight: 620;
}
.entry-copy small {
  margin-top: 2px;
  font-size: 0.8rem;
  color: var(--workspace-muted);
}
.entry-arrow {
  color: var(--workspace-placeholder);
  font-size: 12px;
}
.settings-layout {
  display: grid;
  grid-template-columns: 12rem minmax(0, 1fr);
  min-height: 100%;
}
.settings-nav {
  padding: 22px 12px;
  background: var(--workspace-surface);
  border-right: 1px solid var(--workspace-line);
}
.settings-nav button {
  padding: 10px;
  gap: 10px;
  border-radius: var(--workspace-control-radius);
}
.settings-nav button.selected {
  color: var(--workspace-accent);
  font-weight: 620;
}
.settings-nav .nav-overview {
  color: var(--workspace-muted);
  font-size: 0.82rem;
}
.nav-section {
  border-top: 1px solid var(--workspace-line);
  margin-top: 12px;
  padding-top: 12px;
}
.nav-section button + button {
  margin-top: 3px;
}
.settings-page {
  min-width: 0;
  padding: clamp(18px, 3vw, 30px);
}
@media (max-width: 720px) {
  .settings-layout {
    display: block;
  }
  .nav-section {
    display: none;
  }
  .settings-nav {
    padding: 8px 6px 0;
    background: transparent;
    border: 0;
  }
  .settings-nav .nav-overview {
    width: auto;
    color: var(--workspace-accent);
  }
  .settings-page {
    padding: 8px 16px 20px;
  }
  .settings-hub {
    padding-inline: 16px;
  }
  .settings-entry {
    padding-inline: 14px;
    gap: 12px;
  }
}
@media (prefers-reduced-motion: reduce) {
  .settings-entry,
  .settings-nav button {
    transition: none;
  }
}
</style>
