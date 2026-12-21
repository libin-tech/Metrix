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

      <section id="quant" class="section-wrap product-showcases" :aria-label="t('quant.title')">
        <article v-for="feature in coreFeatures" :key="feature.key" class="product-showcase">
          <div class="product-copy">
            <h2>{{ t('quant.' + feature.key) }}</h2>
            <p>{{ t('landing.quant.' + feature.key) }}</p>
            <RouterLink class="text-link" :to="feature.path">
              {{ t('landing.quantShowcase.' + feature.key + '.action') }} <ArrowRightOutlined aria-hidden="true" />
            </RouterLink>
          </div>
          <ProductPreview :view="feature.view" eager />
        </article>
      </section>
    </section>

    <section id="features" class="tools-section">
      <div class="section-wrap tools-layout">
        <h2>{{ t('landing.featuresTitle') }}</h2>
        <nav class="tool-links" :aria-label="t('landing.featuresTitle')">
          <RouterLink v-for="tool in otherTools" :key="tool.path" :to="tool.path">
            {{ t(tool.label) }} <ArrowRightOutlined aria-hidden="true" />
          </RouterLink>
        </nav>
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
        <div class="footer-brand"><MetrixBrand to="/about" /><span>{{ t('landing.version', {version}) }}</span></div>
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

const coreFeatures = [
  {key: 'filter', view: 'factor-filter', path: '/quant/factor-filter'},
  {key: 'backtest', view: 'backtest-compare', path: '/quant/backtest'}
] as const

const otherTools = [
  {label: 'menu.marketWorkbench', path: '/market-workbench'},
  {label: 'menu.sectorRotation', path: '/sector-rotation'},
  {label: 'quant.holders', path: '/quant/holders'},
  {label: 'quant.short', path: '/quant/short-term'},
  {label: 'quant.tail', path: '/quant/tail-selection'},
  {label: 'menu.deepResearch', path: '/deep-research'},
  {label: 'menu.portfolio', path: '/portfolio'},
  {label: 'menu.chat', path: '/chat'},
  {label: 'quant.dataManagement', path: '/settings/quant-data'}
]
</script>

<style scoped>
.landing-page, .site-footer { color: var(--workspace-ink); background: var(--workspace-surface); }
.landing-page [id], .landing-page { scroll-margin-top: 96px; }
.section-wrap { width: min(100%, 1360px); margin-inline: auto; padding-inline: var(--workspace-gutter); }

.opening {
  padding-bottom: clamp(40px, 5.5vw, 76px);
  background:
    radial-gradient(ellipse 65% 290px at 50% 0%, var(--workspace-halo-cool), transparent 100%),
    var(--workspace-surface);
}
.hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-block: clamp(30px, 4.2vw, 58px) clamp(24px, 3.1vw, 42px);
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

.product-showcases {
  display: grid;
  gap: clamp(40px, 5.2vw, 72px);
}
.product-showcase {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, .68fr) minmax(0, 1.72fr);
  grid-template-areas: "copy preview";
  align-items: center;
  gap: clamp(22px, 3.5vw, 48px);
}
.product-showcase:nth-child(even) {
  grid-template-columns: minmax(0, 1.72fr) minmax(0, .68fr);
  grid-template-areas: "preview copy";
}
.product-copy { grid-area: copy; display: grid; align-content: center; justify-items: start; gap: 14px; }
.product-showcase :deep(.product-preview) { grid-area: preview; }
.product-copy h2 {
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
.product-showcase :deep(.preview-trigger img) { width: 100%; height: auto; border-radius: 7px; }
.product-showcase :deep(figcaption) { margin: 8px 0 0; }

.tools-section { border-block: 1px solid var(--workspace-line); background: var(--workspace-canvas); }
.tools-layout {
  display: grid;
  grid-template-columns: minmax(180px, .62fr) minmax(0, 1.38fr);
  align-items: start;
  gap: clamp(20px, 4vw, 58px);
  padding-block: clamp(27px, 4.6vw, 54px);
}
.tools-layout h2, .guide-layout h2 { margin: 0; font-size: clamp(1.4rem, 2.25vw, 1.8rem); font-weight: 680; letter-spacing: -.025em; }
.tool-links { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); column-gap: clamp(14px, 2.4vw, 28px); }
.tool-links a {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  min-width: 0;
  padding: 12px 0;
  color: var(--workspace-ink);
  font-size: 14px;
  text-decoration: none;
  border-bottom: 1px solid var(--workspace-line);
}
.tool-links a:hover { color: var(--workspace-accent); }
.tool-links .anticon { flex: none; color: var(--workspace-muted); font-size: 12px; }
.tool-links a:hover .anticon { color: var(--workspace-accent); }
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
  .tools-layout { grid-template-columns: 1fr; }
}
@media (max-width: 860px) {
  .product-showcases { gap: 38px; }
  .product-showcase, .product-showcase:nth-child(even) {
    grid-template-columns: minmax(0, 1fr);
    grid-template-areas: "copy" "preview";
    gap: 16px;
  }
  .product-copy { gap: 9px; }
  .product-copy p { font-size: 14px; }
}
@media (max-width: 720px) {
  .hero { padding-top: 42px; }
  .hero h1 { max-width: 15ch; }
  .hero-description { margin-block: 16px 20px; }
  .tool-links { grid-template-columns: repeat(2, minmax(0, 1fr)); }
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
