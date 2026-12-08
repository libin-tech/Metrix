<template>
  <a-config-provider :theme="workspaceTheme" :locale="componentLocale">
    <router-view v-if="isStandalonePage" />
    <div v-else class="workspace-shell">
      <header class="workspace-topbar">
        <div class="topbar-inner">
          <MetrixBrand class="topbar-brand" to="/workspace" />
          <nav class="workspace-nav" :aria-label="$t('layout.navigation')">
            <RouterLink v-for="item in navigationItems" :key="item.path" class="nav-link" :to="item.path">
              <component :is="item.icon" aria-hidden="true" />
              <span>{{ $t(item.label) }}</span>
            </RouterLink>
          </nav>

          <div class="topbar-actions">
            <a
              class="toolbar-icon market-map"
              href="https://quote.eastmoney.com/stockhotmap/"
              target="_blank"
              rel="noopener noreferrer"
              :aria-label="$t('homeDesk.marketCloudMap')"
              :title="$t('homeDesk.marketCloudMap')"
            ><CloudOutlined aria-hidden="true" /></a>
            <button
              type="button"
              ref="settingsButton"
              class="toolbar-icon topbar-settings"
              :aria-label="$t('settingsHub.openSettings')"
              :title="$t('settingsHub.openSettings')"
              :aria-expanded="settingsDrawerOpen"
              aria-haspopup="dialog"
              @click="openSettings(settingsButton)"
            ><SettingOutlined aria-hidden="true" /></button>
            <ThemeToggle />
            <LanguageToggle />
            <a-dropdown v-model:open="personalPopoverOpen" :trigger="['click']" placement="bottomRight">
              <button
                type="button"
                ref="profileButton"
                class="personal-trigger"
                :aria-label="currentUser ? `${$t('settingsHub.personalCenter')} · ${currentUser}` : $t('settingsHub.personalCenter')"
                :aria-expanded="personalPopoverOpen"
                aria-haspopup="menu"
              >
                <a-avatar :size="28" class="personal-avatar"><UserOutlined /></a-avatar>
                <span v-if="currentUser" class="personal-name">{{ currentUser }}</span>
              </button>
              <template #overlay>
                <a-menu :selectable="false">
                  <a-menu-item v-if="currentUser" key="profile" disabled>{{ currentUser }}</a-menu-item>
                  <a-menu-divider v-if="currentUser" />
                  <a-menu-item key="settings" @click="openSettings(profileButton)"><SettingOutlined />{{ $t('settingsHub.openSettings') }}</a-menu-item>
                  <a-menu-item key="logout" danger @click="handleLogout"><LogoutOutlined />{{ $t('settingsHub.logout') }}</a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
          </div>

          <div class="mobile-navigation">
            <a-dropdown v-model:open="mobileNavigationOpen" :trigger="['click']" placement="bottomLeft">
              <button class="mobile-navigation-trigger" type="button" :aria-label="$t('layout.navigation')" :aria-expanded="mobileNavigationOpen" aria-haspopup="menu">
                <span>{{ routeLabel }}</span><DownOutlined aria-hidden="true" />
              </button>
              <template #overlay>
                <a-menu :selected-keys="[route.path]">
                  <a-menu-item v-for="item in navigationItems" :key="item.path" @click="navigateFromMobile(item.path)">
                    <span class="mobile-nav-link"><component :is="item.icon" aria-hidden="true" />{{ $t(item.label) }}</span>
                  </a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
          </div>
        </div>
      </header>

      <div class="content">
        <router-view />
        <footer class="app-footer">
          <span><ChromeOutlined /> {{ $t('common.recommendChrome') }}</span>
          <span>{{ $t('common.copyright', {year: new Date().getFullYear()}) }}</span>
        </footer>
      </div>
      <SettingsDrawer v-model:open="settingsDrawerOpen" :permissions="permissions" @after-open-change="restoreSettingsFocus" />
    </div>
  </a-config-provider>
</template>

<script setup>
import {computed, onMounted, ref, watch} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {message, theme} from 'ant-design-vue'
import enUS from 'ant-design-vue/es/locale/en_US'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import {
  ChromeOutlined, CloudOutlined, DownOutlined, FundOutlined, FundProjectionScreenOutlined, HomeOutlined,
  LineChartOutlined, LogoutOutlined, MessageOutlined, SettingOutlined, UserOutlined, WalletOutlined
} from '@ant-design/icons-vue'
import {getCurrentUser, getPermissions} from './api'
import LanguageToggle from './components/LanguageToggle.vue'
import MetrixBrand from './components/MetrixBrand.vue'
import SettingsDrawer from './components/SettingsDrawer.vue'
import ThemeToggle from './components/ThemeToggle.vue'
import {useTheme} from './composables/useTheme'

const {t, locale} = useI18n()
const componentLocale = computed(() => locale.value === 'zh-CN' ? zhCN : enUS)
const router = useRouter()
const route = useRoute()
const {isDark} = useTheme()
const workspaceTheme = computed(() => {
  const algorithm = isDark.value ? theme.darkAlgorithm : theme.defaultAlgorithm
  const styles = getComputedStyle(document.documentElement)
  const css = name => styles.getPropertyValue(name).trim()
  const panelPadding = parseInt(css('--workspace-panel-padding'), 10)
  const tablePaddingY = parseInt(css('--workspace-table-padding-y'), 10)
  return {
    algorithm,
    token: {
      fontFamily: css('--workspace-font'),
      fontSize: 14,
      controlHeight: 34,
      controlHeightLG: 40,
      borderRadius: parseInt(css('--workspace-control-radius'), 10),
      borderRadiusLG: parseInt(css('--workspace-radius'), 10),
      colorPrimary: css('--workspace-primary'),
      colorPrimaryHover: css('--workspace-primary-hover'),
      colorTextLightSolid: css('--workspace-on-primary'),
      colorLink: css('--workspace-accent'),
      colorLinkHover: css('--workspace-accent'),
      colorBgBase: css('--workspace-canvas'),
      colorBgContainer: css('--workspace-surface'),
      colorBgElevated: css('--workspace-surface'),
      colorText: css('--workspace-ink'),
      colorTextSecondary: css('--workspace-muted'),
      colorTextPlaceholder: css('--workspace-placeholder'),
      colorBorder: css('--workspace-line'),
      colorBorderSecondary: css('--workspace-line'),
      colorError: css('--theme-red'),
      colorSuccess: css('--theme-green'),
      colorWarning: css('--theme-amber'),
      motionDurationFast: '0.12s',
      motionDurationMid: '0.18s',
      motionDurationSlow: '0.24s'
    },
    components: {
      Button: {primaryShadow: 'none', defaultShadow: 'none'},
      Card: {padding: 8, paddingXS: 6, paddingLG: panelPadding},
      Form: {marginLG: panelPadding},
      Modal: {borderRadiusLG: 18},
      Segmented: {
        trackBg: css('--workspace-raised'),
        itemSelectedBg: css('--workspace-surface'),
        itemSelectedColor: css('--workspace-ink')
      },
      Table: {
        padding: tablePaddingY,
        paddingSM: tablePaddingY,
        paddingXS: tablePaddingY,
        colorFillAlter: css('--workspace-raised'),
        colorBorderSecondary: css('--workspace-line'),
        fontSize: 13
      }
    }
  }
})

const currentUser = ref('')
const settingsButton = ref(null)
const profileButton = ref(null)
let settingsTrigger
const settingsDrawerOpen = ref(false)
const personalPopoverOpen = ref(false)
const mobileNavigationOpen = ref(false)
const permissions = ref([])

const isStandalonePage = computed(() => route.path === '/' || route.path === '/login')
const navigation = [
  {path: '/workspace', label: 'menu.home', icon: HomeOutlined},
  {path: '/market-workbench', label: 'menu.marketWorkbench', icon: FundProjectionScreenOutlined, permission: 'system:market-workbench:view'},
  {path: '/analysis', label: 'menu.analysis', icon: LineChartOutlined, permission: 'system:analysis:view'},
  {path: '/portfolio', label: 'menu.portfolio', icon: WalletOutlined, permission: 'system:portfolio:view'},
  {path: '/chat', label: 'menu.chat', icon: MessageOutlined, permission: 'system:chat:view'},
  {path: '/market-review', label: 'menu.marketReview', icon: FundOutlined, permission: 'system:market-review:view'}
]
const routeLabel = computed(() => t(route.meta.titleKey || 'menu.home'))

const navigationItems = computed(() => {
  const allowed = new Set(permissions.value)
  return navigation.filter(item => !item.permission || allowed.has(item.permission))
})

const fetchUser = async () => {
  if (!localStorage.getItem('token')) return
  try {
    const res = await getPermissions()
    permissions.value = res.data || []
  } catch { /* ignore */ }
  try {
    const me = await getCurrentUser()
    currentUser.value = me.data?.nickname || me.data?.username || ''
    if (me.data?.role) localStorage.setItem('userRole', me.data.role)
  } catch { /* ignore */ }
}

const navigateFromMobile = path => {
  mobileNavigationOpen.value = false
  router.push(path)
}

const openSettings = trigger => {
  settingsTrigger = trigger
  personalPopoverOpen.value = false
  settingsDrawerOpen.value = true
}

const restoreSettingsFocus = isOpen => {
  if (isOpen) return
  settingsTrigger?.focus()
  settingsTrigger = null
}

const handleLogout = () => {
  personalPopoverOpen.value = false
  localStorage.removeItem('token')
  localStorage.removeItem('userRole')
  message.success(t('layout.logoutSuccess'))
  router.push('/login')
}

onMounted(fetchUser)
watch(() => route.path, () => {
  mobileNavigationOpen.value = false
  personalPopoverOpen.value = false
  fetchUser()
})
</script>

<style scoped>
.workspace-shell { min-height: 100dvh; }

.workspace-topbar {
  position: sticky;
  z-index: 10;
  top: 0;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) 0 env(safe-area-inset-left);
  background: var(--workspace-surface);
  border-bottom: 1px solid var(--workspace-line);
}

@supports (backdrop-filter: blur(12px)) {
  .workspace-topbar { background: var(--workspace-material); backdrop-filter: blur(20px) saturate(155%); }
}

.topbar-inner, .content {
  max-width: 108rem;
  margin-inline: auto;
  padding-inline: max(var(--workspace-gutter), env(safe-area-inset-left)) max(var(--workspace-gutter), env(safe-area-inset-right));
}

.topbar-inner {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  grid-template-areas: 'brand navigation actions';
  align-items: center;
  gap: 6px clamp(12px, 1.5vw, 24px);
  min-height: 58px;
  padding-block: 6px;
  padding-inline: var(--workspace-gutter);
}

.topbar-brand { grid-area: brand; }

.workspace-nav {
  grid-area: navigation;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  gap: 4px;
  min-width: 0;
}

.nav-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 6px 9px;
  color: var(--workspace-muted);
  border-radius: var(--workspace-control-radius);
  font-size: .875rem;
  font-weight: 570;
  line-height: 1.35;
  text-decoration: none;
  white-space: nowrap;
  transition: background-color var(--workspace-response), color var(--workspace-response);
}

.nav-link .anticon { flex: none; font-size: 15px; }
.nav-link.router-link-exact-active { color: var(--workspace-accent); background: var(--workspace-soft-accent); }
.nav-link:active { background: var(--workspace-soft-accent); }

.topbar-actions { grid-area: actions; display: flex; align-items: center; justify-self: end; gap: 6px; }

.toolbar-icon, .personal-trigger, .mobile-navigation-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-width: 36px;
  min-height: 36px;
  padding: 4px 8px;
  color: var(--workspace-ink);
  background: transparent;
  border: 0;
  border-radius: var(--workspace-control-radius);
  font: inherit;
  cursor: pointer;
  transition: background-color var(--workspace-response);
}

.personal-trigger { padding-inline: 4px 8px; }
.personal-avatar { flex: none; color: var(--workspace-accent); background: var(--workspace-soft-accent); }
.personal-name { max-width: 7rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
:is(.toolbar-icon, .personal-trigger, .mobile-navigation-trigger):active { background: var(--workspace-soft-accent); }
.mobile-navigation { display: none; }
.mobile-nav-link { display: flex; align-items: center; gap: 10px; color: inherit; }
.content { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--workspace-gap); align-content: start; padding-block: clamp(10px, 1.3vw, 18px) max(10px, env(safe-area-inset-bottom)); }
.content:has(> .research-desk) { max-width: 144rem; }
.app-footer { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px 20px; padding: 8px 0 0; color: var(--workspace-muted); border-top: 1px solid var(--workspace-line); font-size: .75rem; }

@media (width > 56rem) {
  .workspace-shell:has(.workspace-records-page) {
    display: grid;
    grid-template-rows: auto minmax(0, 1fr);
    height: 100dvh;
    min-height: 32rem;
  }

  .content:has(> .workspace-records-page) {
    grid-template-rows: minmax(0, 1fr) auto;
    align-content: stretch;
    width: 100%;
    min-height: 0;
  }
}

@media (hover: hover) and (pointer: fine) {
  .nav-link:hover:not(.router-link-exact-active), :is(.toolbar-icon, .personal-trigger, .mobile-navigation-trigger):hover {
    color: var(--workspace-ink);
    background: var(--workspace-raised);
  }
}

@media (max-width: 82rem) {
  .topbar-inner {
    grid-template-columns: minmax(0, 1fr) auto;
    grid-template-areas: 'brand actions' 'navigation navigation';
  }
  .workspace-nav { justify-content: flex-start; }
}

@media (max-width: 88rem) {
  .personal-name { display: none; }
}

@media (max-width: 54rem) {
  .topbar-inner { row-gap: 4px; padding-block: 7px 5px; }
  .workspace-nav, .topbar-settings { display: none; }
  .mobile-navigation { display: flex; grid-area: navigation; min-width: 0; padding-inline-end: 44px; }
  .mobile-navigation-trigger { justify-content: start; min-height: 40px; padding-inline: 0 10px; font-weight: 650; text-align: start; }
  .mobile-navigation-trigger .anticon { color: var(--workspace-muted); font-size: 10px; }
  .market-map { position: absolute; inset: auto calc(var(--workspace-gutter) + env(safe-area-inset-right)) 7px auto; }
  .personal-trigger { padding: 4px; }
}

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .workspace-topbar { background: var(--workspace-surface); backdrop-filter: none; }
}

@media (prefers-reduced-motion: reduce) {
  .nav-link, .toolbar-icon, .personal-trigger, .mobile-navigation-trigger { transition: none; }
}
</style>
