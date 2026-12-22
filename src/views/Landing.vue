<template>
  <PublicSiteHeader />
  <main id="top" class="landing-page">
    <section class="opening">
      <div class="section-wrap hero">
        <p class="hero-kicker">{{ t('landing.kicker') }}</p>
        <h1>{{ t('landing.heroTitle') }}<span>{{ t('landing.heroAccent') }}</span></h1>
        <p class="hero-description">{{ t('landing.description') }}</p>
        <RouterLink class="primary-link" to="/workspace">
          {{ t('landing.startNow') }} <ArrowRightOutlined aria-hidden="true" />
        </RouterLink>
      </div>
    </section>

    <section v-for="group in showcaseGroups" :id="group.id" :key="group.id" class="showcase-section">
      <div class="section-wrap product-showcases">
        <header class="showcase-heading">
          <h2>{{ t(group.title) }}</h2>
          <p>{{ t(group.description) }}</p>
        </header>
        <article v-for="feature in group.features" :key="feature.key" class="product-showcase">
          <div class="product-copy">
            <h3>{{ t(feature.label) }}</h3>
            <p>{{ t('landing.quant.' + feature.key) }}</p>
            <RouterLink class="text-link" :to="feature.path">
              {{ t('landing.quantShowcase.' + feature.key + '.action') }} <ArrowRightOutlined aria-hidden="true" />
            </RouterLink>
          </div>
          <ProductPreview :view="feature.view" :eager="feature.key === 'filter'" />
        </article>
      </div>
    </section>

    <section id="features" class="tools-section">
      <div class="section-wrap tools-layout">
        <header class="showcase-heading">
          <h2>{{ t('landing.featuresTitle') }}</h2>
          <p>{{ t('landing.featuresDescription') }}</p>
        </header>
        <div class="tool-grid">
          <article v-for="tool in otherTools" :key="tool.path" class="tool-card">
            <ProductPreview :view="tool.view" compact />
            <div class="tool-copy">
              <h3><RouterLink :to="tool.path">{{ t(tool.label) }} <ArrowRightOutlined aria-hidden="true" /></RouterLink></h3>
              <p>{{ t(tool.description) }}</p>
            </div>
          </article>
        </div>
      </div>
    </section>

    <section id="guide" class="guide-section">
      <div class="section-wrap guide-layout">
        <div>
          <h2>{{ t('help.title') }}</h2>
          <p>{{ t('landing.guideDescription') }}</p>
        </div>
        <RouterLink class="secondary-link" to="/help">
          {{ t('landing.navigationGuide') }} <ArrowRightOutlined aria-hidden="true" />
        </RouterLink>
      </div>
    </section>
  </main>

  <footer class="site-footer">
    <div class="section-wrap footer-layout">
      <div class="footer-copy">
        <div class="footer-brand"><MetrixBrand to="/about" layout="vertical" /><span>{{ t('landing.version', {version}) }}</span></div>
        <p>{{ t('landing.disclaimer') }}</p>
      </div>
      <div class="footer-contact">
        <img src="/Mertix-lab-wx.jpg" width="72" height="72" loading="lazy" :alt="t('landing.wechatQrAlt')" />
        <div><strong>{{ t('landing.contactTitle') }}</strong><p>{{ t('landing.contactDescription') }}</p></div>
      </div>
    </div>
  </footer>
</template>

<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import {ArrowRightOutlined} from '@ant-design/icons-vue'
import {version} from '../../package.json'
import ProductPreview from '../components/ProductPreview.vue'
import MetrixBrand from '../components/MetrixBrand.vue'
import PublicSiteHeader from '../components/PublicSiteHeader.vue'

const {t} = useI18n()

const showcaseGroups = [
  {
    id: 'quant', title: 'landing.sections.quant.title', description: 'landing.sections.quant.description',
    features: [
      {key: 'filter', label: 'quant.filter', view: 'factor-filter', path: '/quant/factor-filter'},
      {key: 'strategyLibrary', label: 'quant.strategyLibrary', view: 'strategy-library', path: '/quant/strategy-library'},
      {key: 'backtest', label: 'quant.backtest', view: 'backtest-compare', path: '/quant/backtest'},
    ],
  },
  {
    id: 'trading', title: 'landing.sections.trading.title', description: 'landing.sections.trading.description',
    features: [
      {key: 'tail', label: 'quant.tail', view: 'tail-selection', path: '/quant/tail-selection'},
      {key: 'tailPerformance', label: 'quant.tailPerformance', view: 'tail-performance', path: '/quant/tail-selection'},
      {key: 'short', label: 'quant.short', view: 'short-term', path: '/quant/short-term'},
    ],
  },
  {
    id: 'research', title: 'landing.sections.research.title', description: 'landing.sections.research.description',
    features: [
      {key: 'deepResearch', label: 'menu.deepResearch', view: 'research', path: '/deep-research'},
      {key: 'financialAnalysis', label: 'deepResearch.financialAnalysis', view: 'financial-analysis', path: '/deep-research?section=financialAnalysis'},
    ],
  },
] as const

const otherTools = [
  {label: 'menu.marketWorkbench', path: '/market-workbench', view: 'market', description: 'landing.tools.marketWorkbench'},
  {label: 'menu.sectorRotation', path: '/sector-rotation', view: 'rotation', description: 'landing.tools.sectorRotation'},
  {label: 'quant.priceSpread', path: '/quant/price-diff', view: 'price-spread', description: 'landing.tools.priceSpread'},
  {label: 'quant.wyckoffTitle', path: '/quant/wyckoff', view: 'wyckoff', description: 'landing.tools.wyckoff'},
  {label: 'quant.capitalFlows', path: '/quant/capital-flows', view: 'capital-flows', description: 'landing.tools.capitalFlows'},
  {label: 'quant.holders', path: '/quant/holders', view: 'holders', description: 'landing.tools.holders'},
  {label: 'menu.portfolio', path: '/portfolio', view: 'portfolio', description: 'landing.tools.portfolio'},
  {label: 'menu.chat', path: '/chat', view: 'chat-hero', description: 'landing.tools.chat'},
  {label: 'quant.dataManagement', path: '/settings/quant-data', view: 'data-sync', description: 'landing.tools.dataManagement'},
] as const
</script>

<style scoped>
.landing-page, .site-footer { color: var(--workspace-ink); background: var(--workspace-surface); }
.landing-page [id], .landing-page { scroll-margin-top: 96px; }
.section-wrap { width: min(100%, 1360px); margin-inline: auto; padding-inline: var(--workspace-gutter); }

.opening {
  background:
    radial-gradient(ellipse 65% 290px at 50% 0%, var(--workspace-halo-cool), transparent 100%),
    var(--workspace-surface);
}
.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-block: clamp(28px, 3.4vw, 48px) clamp(22px, 2.3vw, 34px);
  text-align: center;
}
.hero-kicker {
  margin: 0 0 15px;
  color: var(--workspace-accent);
  font-size: 14px;
  font-weight: 650;
}
.hero h1 {
  max-width: 22ch;
  margin: 0;
  font-size: clamp(2.25rem, 4.7vw, 4.4rem);
  font-weight: 740;
  line-height: 1.15;
  letter-spacing: -.045em;
  text-wrap: balance;
}
.hero h1 span { color: var(--workspace-accent); }
.hero-description {
  max-width: 62ch;
  margin: 16px 0 22px;
  color: var(--workspace-muted);
  font-size: clamp(1rem, 1.5vw, 1.15rem);
  line-height: 1.75;
  text-wrap: pretty;
}
.primary-link, .secondary-link {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  width: fit-content;
  min-height: 44px;
  padding: 10px 20px;
  border-radius: 9px;
  font-size: 14px;
  font-weight: 640;
  text-decoration: none;
  transition: background-color var(--workspace-response), color var(--workspace-response), border-color var(--workspace-response);
}
.primary-link { background: var(--workspace-primary); color: var(--workspace-on-primary); border: 1px solid transparent; }
.primary-link:hover { background: var(--workspace-primary-hover); color: var(--workspace-on-primary); }
.secondary-link { background: var(--workspace-surface); color: var(--workspace-ink); border: 1px solid var(--workspace-line); }
.secondary-link:hover { color: var(--workspace-accent); border-color: var(--workspace-accent); }
.text-link {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  color: var(--workspace-accent);
  font-size: 14px;
  font-weight: 620;
  text-decoration: none;
  white-space: nowrap;
}
.text-link:hover { text-decoration: underline; }

.showcase-section {
  padding-block: clamp(32px, 5vw, 70px);
  border-bottom: 1px solid var(--workspace-line);
}
.showcase-section#quant { padding-block-start: clamp(20px, 2vw, 28px); }
.showcase-section:nth-of-type(odd) { background: var(--workspace-canvas); }
.showcase-heading { max-width: 750px; margin: 0 auto; text-align: center; }
.showcase-heading h2 { margin: 0; font-size: clamp(1.8rem, 3.1vw, 2.75rem); font-weight: 720; letter-spacing: -.035em; }
.showcase-heading p { margin: 10px 0 0; color: var(--workspace-muted); font-size: 15px; line-height: 1.75; text-wrap: pretty; }
.product-showcases {
  display: grid;
  gap: clamp(36px, 4.6vw, 64px);
}
.showcase-heading + .product-showcase { margin-top: -12px; }
.product-showcase {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, .68fr) minmax(0, 1.72fr);
  grid-template-areas: "copy preview";
  align-items: center;
  gap: clamp(22px, 3.5vw, 48px);
}
.product-showcase:nth-of-type(even) {
  grid-template-columns: minmax(0, 1.72fr) minmax(0, .68fr);
  grid-template-areas: "preview copy";
}
.product-copy { grid-area: copy; display: grid; align-content: center; justify-items: start; gap: 14px; }
#quant .product-showcase:first-of-type .product-copy { align-self: start; padding-top: clamp(0px, 3vw, 42px); }
.product-showcase :deep(.product-preview) { grid-area: preview; }
.product-copy h3 {
  margin: 0;
  font-size: clamp(1.7rem, 3vw, 2.5rem);
  font-weight: 690;
  letter-spacing: -.025em;
  line-height: 1.25;
}
.product-copy p { margin: 0; color: var(--workspace-muted); font-size: 16px; line-height: 1.75; }
.product-copy .text-link { margin-top: 5px; }
.product-showcase :deep(.preview-trigger) {
  padding: 8px;
  border-radius: 15px;
  background: var(--workspace-canvas);
  box-shadow: var(--workspace-shadow);
}
.product-showcase :deep(.preview-frame) { border-radius: 7px; }
.product-showcase :deep(figcaption) { margin: 8px 0 0; }

.tools-section { border-bottom: 1px solid var(--workspace-line); background: var(--workspace-canvas); }
.tools-layout {
  display: grid;
  gap: clamp(24px, 3.4vw, 46px);
  padding-block: clamp(32px, 5vw, 70px);
}
.guide-layout h2 { margin: 0; font-size: clamp(1.4rem, 2.25vw, 1.8rem); font-weight: 680; letter-spacing: -.025em; }
.tool-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: clamp(16px, 2vw, 25px); }
.tool-card {
  min-width: 0;
  padding: 14px;
  border: 1px solid var(--workspace-line);
  border-radius: 14px;
  background: var(--workspace-surface);
  box-shadow: var(--workspace-shadow);
}
.tool-card :deep(.preview-trigger) { border-radius: 8px; }
.tool-copy { padding: 13px 3px 2px; }
.tool-copy h3 { margin: 0; font-size: 18px; font-weight: 680; }
.tool-copy a { display: flex; justify-content: space-between; align-items: center; gap: 10px; color: var(--workspace-ink); text-decoration: none; }
.tool-copy a:hover { color: var(--workspace-accent); }
.tool-copy .anticon { flex: none; color: var(--workspace-accent); font-size: 13px; }
.tool-copy p { margin: 7px 0 0; color: var(--workspace-muted); font-size: 14px; line-height: 1.65; }
.guide-layout {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 18px 24px;
  padding-block: clamp(28px, 4.8vw, 60px);
}
.guide-layout p { margin: 8px 0 0; color: var(--workspace-muted); font-size: 14px; line-height: 1.7; }
.guide-layout .secondary-link { flex: none; }

.site-footer { border-top: 1px solid var(--workspace-line); padding-block: 26px; }
.footer-layout { display: grid; grid-template-columns: minmax(0, 1.6fr) minmax(220px, .75fr); gap: 24px 64px; align-items: start; }
.footer-brand { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.footer-brand > span { color: var(--workspace-muted); font-size: 12px; }
.site-footer p { margin: 8px 0 0; color: var(--workspace-muted); font-size: 13px; line-height: 1.65; }
.footer-contact { display: flex; gap: 12px; align-items: start; }
.footer-contact img { flex: none; border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
.footer-contact strong { font-size: 14px; }

@media (max-width: 960px) {
  .landing-page [id], .landing-page { scroll-margin-top: 122px; }
  .tool-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 860px) {
  .product-showcases { gap: 38px; }
  .product-showcase, .product-showcase:nth-of-type(even) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "copy" "preview";
    gap: 16px;
  }
  .product-copy { gap: 9px; }
  #quant .product-showcase:first-of-type .product-copy { padding-top: 0; }
  .product-copy p { font-size: 14px; }
}
@media (max-width: 720px) {
  .hero { padding-top: 42px; }
  .hero h1 { max-width: 15ch; }
  .hero-description { margin-block: 16px 20px; }
  .tool-grid { grid-template-columns: 1fr; }
  .guide-layout { flex-wrap: wrap; }
  .footer-layout { grid-template-columns: 1fr; gap: 22px; }
}
@media (max-width: 420px) {
  .product-copy .text-link { min-height: 32px; }
  .hero h1 { font-size: clamp(2rem, 8vw, 2.6rem); }
}
@media (prefers-reduced-motion: reduce) {
  .primary-link, .secondary-link { transition: none; }
}
</style>
