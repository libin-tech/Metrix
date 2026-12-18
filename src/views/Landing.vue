<template>
  <header class="site-header">
    <div class="public-header site-header-inner">
      <MetrixBrand />
      <nav class="site-nav" :aria-label="$t('landing.navigation')">
        <RouterLink
          v-for="item in navigation"
          :key="item.hash"
          :to="{path: '/about', hash: item.hash}"
          :aria-current="currentSection === item.hash ? 'location' : undefined"
        >{{ $t(item.label) }}</RouterLink>
      </nav>
      <div class="public-header-actions">
        <ThemeToggle />
        <LanguageToggle />
        <RouterLink class="pill-button header-start" to="/workspace">{{ $t('landing.startNow') }} <ArrowRightOutlined /></RouterLink>
      </div>
    </div>
  </header>

  <main id="top" class="landing-page">
    <section class="hero">
      <div class="section-wrap">
        <div class="hero-copy">
          <h1>{{ $t('landing.heroTitle') }}</h1>
          <p>{{ $t('landing.description') }}</p>
          <div class="hero-actions">
            <RouterLink class="pill-button hero-start" to="/workspace">{{ $t('landing.startNow') }} <ArrowRightOutlined /></RouterLink>
            <RouterLink class="feature-link" to="/about#features">{{ $t('landing.exploreFeatures') }} <DownOutlined aria-hidden="true" /></RouterLink>
          </div>
        </div>
        <LandingPreview class="hero-preview" featured />
      </div>
    </section>

    <section id="features" class="section-wrap section-block">
      <div class="section-heading centered-heading">
        <h2>{{ $t('landing.featuresTitle') }}</h2>
        <p>{{ $t('landing.featuresDescription') }}</p>
      </div>
      <div class="scene-controls">
        <a-segmented v-model:value="activeScene" :options="sceneOptions" :aria-label="$t('landing.scenesLabel')" />
      </div>
      <div class="scene-card">
        <div class="scene-copy">
          <h3>{{ $t(`landing.scenes.${activeScene}.title`) }}</h3>
          <p>{{ $t(`landing.scenes.${activeScene}.description`) }}</p>
          <div class="scene-links">
            <RouterLink v-for="link in sceneLinks[activeScene]" :key="link.path" :to="link.path">
              {{ $t(link.label) }} <ArrowRightOutlined aria-hidden="true" />
            </RouterLink>
          </div>
        </div>
        <div class="scene-media"><LandingPreview :key="activeScene" :view="activeScene" :featured="activeScene === 'research'" /></div>
      </div>
    </section>

    <section id="quant" class="section-wrap quant-section">
      <div class="section-heading centered-heading">
        <h2>{{ $t('quant.title') }}</h2>
        <p>{{ $t('landing.quant.description') }}</p>
      </div>
      <div class="quant-feature-grid">
        <RouterLink v-for="feature in quantFeatures" :key="feature.key" :to="feature.path" class="value-card quant-feature-card">
          <component :is="feature.icon" aria-hidden="true" />
          <h3>{{ $t(`quant.${feature.key}`) }} <ArrowRightOutlined aria-hidden="true" /></h3>
          <p>{{ $t(`landing.quant.${feature.key}`) }}</p>
        </RouterLink>
      </div>
      <div class="quant-data-link">
        <p>{{ $t('landing.quant.data') }}</p>
        <RouterLink class="feature-link" to="/settings/quant-data">{{ $t('quant.dataManagement') }} <ArrowRightOutlined aria-hidden="true" /></RouterLink>
      </div>
    </section>

    <section class="section-wrap section-block integrations">
      <div class="section-heading centered-heading">
        <h2>{{ $t('landing.integrationsTitle') }}</h2>
        <p>{{ $t('landing.integrationsDescription') }}</p>
      </div>
      <ul class="integration-list">
        <li v-for="provider in providers" :key="provider.label">
          <component :is="provider.icon" aria-hidden="true" /> {{ $t(provider.label) }}
        </li>
      </ul>
    </section>

    <section id="advantages" class="section-wrap">
      <div class="value-section">
        <div class="section-heading value-heading">
          <h2>{{ $t('landing.advantagesTitle') }}</h2>
          <p>{{ $t('landing.advantagesDescription') }}</p>
        </div>
        <div class="feature-grid">
          <article v-for="value in values" :key="value.key" class="value-card">
            <component :is="value.icon" aria-hidden="true" />
            <h3>{{ $t(`landing.advantages.${value.key}.title`) }}</h3>
            <p>{{ $t(`landing.advantages.${value.key}.description`) }}</p>
          </article>
        </div>
      </div>
    </section>

    <section id="guide" class="section-wrap section-block guide-section">
      <div class="section-heading centered-heading"><h2>{{ $t('landing.guideTitle') }}</h2></div>
      <ol class="guide-grid">
        <li v-for="step in guideSteps" :key="step.key">
          <component :is="step.icon" aria-hidden="true" />
          <h3>{{ $t(`landing.guide.${step.key}.title`) }}</h3>
          <p>{{ $t(`landing.guide.${step.key}.description`) }}</p>
        </li>
      </ol>
      <RouterLink class="pill-button guide-start" to="/workspace">{{ $t('landing.openWorkspace') }} <ArrowRightOutlined /></RouterLink>
    </section>
  </main>

  <footer class="site-footer">
    <div class="section-wrap footer-layout">
      <div class="footer-copy"><MetrixBrand /><p>{{ $t('landing.version', {version}) }}</p><p>{{ $t('landing.disclaimer') }}</p></div>
      <nav :aria-label="$t('landing.navigation')">
        <RouterLink v-for="item in navigation.slice(1)" :key="item.hash" :to="{path:'/about', hash:item.hash}">{{ $t(item.label) }}</RouterLink>
      </nav>
      <div class="footer-contact">
        <img src="/Mertix-lab-wx.jpg" width="72" height="72" loading="lazy" :alt="$t('landing.wechatQrAlt')" />
        <div><strong>{{ $t('landing.contactTitle') }}</strong><p>{{ $t('landing.contactDescription') }}</p></div>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
import {computed, ref} from 'vue'
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {
  ApiOutlined, ArrowRightOutlined, ClockCircleOutlined, DatabaseOutlined, DownOutlined, FileSearchOutlined,
  FilterOutlined, FundOutlined, LineChartOutlined, SafetyCertificateOutlined, SettingOutlined,
  TeamOutlined, ThunderboltOutlined
} from '@ant-design/icons-vue'
import {version} from '../../package.json'
import LandingPreview from '../components/LandingPreview.vue'
import LanguageToggle from '../components/LanguageToggle.vue'
import MetrixBrand from '../components/MetrixBrand.vue'
import ThemeToggle from '../components/ThemeToggle.vue'

const {t} = useI18n()
const route = useRoute()
const activeScene = ref('market')
const navigation = [
  {hash: '#top', label: 'menu.home'},
  {hash: '#features', label: 'landing.navigationFeatures'},
  {hash: '#quant', label: 'quant.title'},
  {hash: '#advantages', label: 'landing.navigationAdvantages'},
  {hash: '#guide', label: 'landing.navigationGuide'}
]
const currentSection = computed(() => route.hash || '#top')
const sceneLinks: Record<string, {path: string; label: string}[]> = {
  market: [{path: '/market-workbench', label: 'menu.marketWorkbench'}],
  rotation: [{path: '/sector-rotation', label: 'menu.sectorRotation'}],
  portfolio: [{path: '/portfolio', label: 'menu.portfolio'}],
  research: [{path: '/deep-research', label: 'menu.deepResearch'}, {path: '/chat', label: 'menu.chat'}]
}
const sceneOptions = computed(() => Object.keys(sceneLinks).map(view => ({
  value: view, label: t(`landing.scenes.${view}.tab`)
})))
const quantFeatures = [
  {key: 'filter', path: '/quant/factor-filter', icon: FilterOutlined},
  {key: 'backtest', path: '/quant/backtest', icon: LineChartOutlined},
  {key: 'holders', path: '/quant/holders', icon: TeamOutlined},
  {key: 'short', path: '/quant/short-term', icon: ThunderboltOutlined},
  {key: 'tail', path: '/quant/tail-selection', icon: ClockCircleOutlined}
]
const providers = [
  {label: 'landing.providers.market', icon: FundOutlined},
  {label: 'landing.providers.history', icon: DatabaseOutlined},
  {label: 'landing.providers.models', icon: ApiOutlined},
  {label: 'landing.providers.anthropic', icon: DatabaseOutlined}
]
const values = [
  {key: 'focus', icon: FileSearchOutlined},
  {key: 'traceable', icon: LineChartOutlined},
  {key: 'yours', icon: SafetyCertificateOutlined}
]
const guideSteps = [
  {key: 'configure', icon: SettingOutlined},
  {key: 'sync', icon: DatabaseOutlined},
  {key: 'research', icon: LineChartOutlined}
]
</script>

<style scoped>
.landing-page, .site-footer { color: var(--workspace-ink); background: var(--workspace-surface); }
.landing-page { --site-header-height: 66px; }
.landing-page [id], .landing-page { scroll-margin-top: calc(var(--site-header-height) + 14px); }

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

@media (prefers-reduced-transparency: reduce), (prefers-contrast: more) {
  .site-header { background: var(--workspace-surface); backdrop-filter: none; }
}

.site-header-inner { width: min(100%, 1440px); min-height: 64px; padding-block: 9px; }
.site-nav { display: flex; align-items: center; justify-content: center; flex-wrap: wrap; gap: 0 clamp(12px, 2.5vw, 32px); }
.site-nav a, .feature-link { text-decoration: none; }
.site-nav a { position: relative; padding-block: 9px; color: var(--workspace-muted); font-size: 14px; font-weight: 520; white-space: nowrap; }
.site-nav a:hover, .site-nav a[aria-current='location'] { color: var(--workspace-accent); }
.site-nav a[aria-current='location']::after { position: absolute; inset: auto 0 3px; height: 2px; background: currentColor; content: ''; }

.feature-link:hover { color: var(--workspace-accent); text-decoration: underline; }
.pill-button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 40px;
  padding: 8px 19px;
  color: var(--workspace-on-primary);
  background: var(--workspace-primary);
  border-radius: 999px;
  font-size: 14px;
  font-weight: 620;
  line-height: 1.35;
  text-decoration: none;
  white-space: nowrap;
}

.pill-button:hover { color: var(--workspace-on-primary); background: var(--workspace-primary-hover); }
.section-wrap { width: min(100%, 1260px); margin-inline: auto; padding-inline: var(--workspace-gutter); }
.hero {
  overflow: hidden;
  padding-block: clamp(36px, 5vw, 72px) clamp(25px, 4vw, 54px);
  background:
    radial-gradient(ellipse at 77% 90%, color-mix(in srgb, var(--workspace-halo) 78%, transparent), transparent 62%),
    linear-gradient(170deg, var(--workspace-surface) 20%, var(--workspace-raised));
}

.hero > .section-wrap { width: min(100%, 1380px); }
.hero-copy { display: grid; justify-items: center; gap: 12px; text-align: center; }
.hero-copy h1 {
  max-width: 15ch;
  margin: 0;
  font-size: clamp(2.35rem, 5.4vw, 5rem);
  font-weight: 725;
  letter-spacing: -.075em;
  line-height: 1.03;
  text-wrap: balance;
}

:lang(zh-CN) .hero-copy h1 { max-width: 11em; letter-spacing: -.05em; }
.hero-copy p, .section-heading p {
  max-width: 55ch;
  margin: 0;
  color: var(--workspace-muted);
  font-size: clamp(.95rem, 1.5vw, 1.2rem);
  line-height: 1.65;
  text-wrap: pretty;
}

.hero-actions { display: flex; justify-content: center; align-items: center; flex-wrap: wrap; gap: 12px 24px; padding-top: 4px; }
.hero-start { min-height: 48px; padding-inline: 23px; font-size: .975rem; }
.feature-link { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; color: var(--workspace-accent); font-size: .925rem; font-weight: 570; }
.feature-link .anticon { font-size: .72em; }
.hero-preview { width: min(100%, 1100px); margin: clamp(20px, 4vw, 50px) auto 0; }

.section-block { padding-block: clamp(30px, 5.4vw, 72px); }
.section-heading { display: grid; align-content: start; gap: 12px; }
.section-heading h2 { margin: 0; font-size: clamp(2rem, 4.4vw, 3.5rem); font-weight: 680; line-height: 1.1; letter-spacing: -.055em; text-wrap: balance; }
.centered-heading { justify-items: center; margin-bottom: 16px; text-align: center; }
.scene-controls { display: flex; justify-content: safe center; overflow-x: auto; margin-bottom: 14px; }
.scene-controls :deep(.ant-segmented) { padding: 5px; background: var(--workspace-raised); border: 1px solid var(--workspace-line); border-radius: 999px; }
.scene-controls :deep(.ant-segmented-item), .scene-controls :deep(.ant-segmented-thumb) { border-radius: 999px; }
.scene-controls :deep(.ant-segmented-item-label) { min-width: 57px; line-height: 32px; }
.scene-controls :deep(.ant-segmented-item-selected) { color: var(--workspace-accent); }

.scene-card { display: grid; grid-template-columns: minmax(265px, .44fr) minmax(0, 1fr); overflow: hidden; background: var(--workspace-surface); border: 1px solid var(--workspace-line); border-radius: 28px; }
.scene-copy { display: grid; align-content: center; gap: 8px; padding: clamp(16px, 2.8vw, 36px); }
.scene-copy h3 { margin: 0; font-size: clamp(1.45rem, 2.5vw, 2rem); line-height: 1.35; font-weight: 650; letter-spacing: -.035em; text-wrap: balance; }
.scene-copy p, .value-card p, .guide-grid p { margin: 0; color: var(--workspace-muted); font-size: 15px; line-height: 1.75; }
.scene-links { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-top: 6px; }
.scene-links a { display: inline-flex; align-items: center; gap: 6px; color: var(--workspace-accent); font-weight: 550; text-decoration: none; }
.scene-links a:hover { text-decoration: underline; }
.scene-media { display: grid; align-items: center; min-width: 0; min-height: 350px; padding: clamp(12px, 3.2vw, 46px); background: radial-gradient(ellipse at 55% 80%, var(--workspace-halo), transparent 75%), var(--workspace-raised); }
.scene-media > * { width: min(100%, 605px); margin-inline: auto; }
.quant-section { padding-block: 0 clamp(30px, 4vw, 52px); }
.quant-feature-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.quant-feature-card { color: var(--workspace-ink); text-decoration: none; }
.quant-feature-card:hover { color: var(--workspace-accent); border-color: var(--workspace-accent); }
.quant-feature-card h3 { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.quant-feature-card h3 > .anticon { flex-shrink: 0; color: var(--workspace-accent); font-size: 13px; }
.quant-data-link { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; margin-top: 12px; }
.quant-data-link p { flex: 1 1 390px; margin: 0; color: var(--workspace-muted); font-size: 14px; line-height: 1.65; }
.quant-data-link .feature-link { min-height: 32px; }
.integrations { padding-top: 10px; }
.integration-list { display: flex; justify-content: center; flex-wrap: wrap; gap: 9px 12px; padding: 0; margin: 0; list-style: none; }
.integration-list li { display: flex; align-items: center; gap: 8px; padding: 9px 15px; color: var(--workspace-muted); background: var(--workspace-raised); border: 1px solid var(--workspace-line); border-radius: 999px; font-size: 14px; }
.integration-list .anticon { color: var(--workspace-accent); }

.value-section {
  display: grid;
  gap: 18px;
  padding: clamp(17px, 4vw, 52px);
  background: var(--workspace-raised);
  border: 1px solid var(--workspace-line);
  border-radius: 28px;
}

.value-heading { grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); align-items: center; gap: 14px 30px; }
.feature-grid, .guide-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(10px, 1.5vw, 17px); }
.value-card, .guide-grid li { display: grid; align-content: start; gap: 6px; padding: clamp(12px, 2vw, 21px); background: var(--workspace-surface); border: 1px solid var(--workspace-line); border-radius: 16px; }
.value-card > .anticon, .guide-grid li > .anticon { justify-self: start; margin-bottom: 7px; color: var(--workspace-accent); font-size: 25px; }
.value-card h3, .guide-grid h3 { margin: 0; font-size: 18px; font-weight: 620; }
.guide-section { display: grid; justify-items: center; }
.guide-grid { width: min(100%, 910px); padding: 0; margin: 0 0 27px; list-style: none; }

.site-footer { padding-block: 18px; border-top: 1px solid var(--workspace-line); }
.footer-layout { display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(82px, .55fr) minmax(0, 1fr); gap: 20px 32px; }
.site-footer p { margin: 8px 0 0; color: var(--workspace-muted); font-size: 13px; line-height: 1.65; }
.site-footer nav { display: flex; flex-wrap: wrap; align-content: start; gap: 6px 13px; }
.site-footer nav a { color: var(--workspace-muted); font-size: 13px; text-decoration: none; }
.site-footer nav a:hover { color: var(--workspace-accent); }
.footer-contact { display: flex; align-items: start; gap: 12px; }
.footer-contact img { flex: none; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }


.pill-button { transition: background-color var(--workspace-response); }
.pill-button:active { background: var(--workspace-primary-hover); }

@media (max-width: 940px) {
  .site-header-inner { flex-wrap: wrap; gap: 3px 12px; }
  .site-nav { order: 1; width: 100%; justify-content: flex-start; }
  .landing-page { --site-header-height: 100px; }
  .scene-media { min-height: 290px; }
}

@media (max-width: 700px) {
  .scene-card, .value-heading, .footer-layout { grid-template-columns: 1fr; }
  .scene-media { min-height: 0; }
  .footer-layout { gap: 18px; }
}

@media (max-width: 550px) {
  .landing-page { --site-header-height: 136px; }
  .header-start { display: none; }
  .site-nav { gap: 0 14px; }
  .site-nav a { font-size: 13px; }
  .hero-copy { gap: 15px; }
  .hero-copy p { font-size: 15px; }
  .value-section { gap: 20px; }
  .feature-grid, .guide-grid { grid-template-columns: 1fr; }
  .guide-grid li { grid-template-columns: auto 1fr; gap: 5px 12px; }
  .guide-grid li > .anticon { align-self: start; grid-row: span 2; }
  .scene-controls :deep(.ant-segmented-item-label) { min-width: 45px; padding-inline: 6px; }
}
</style>
