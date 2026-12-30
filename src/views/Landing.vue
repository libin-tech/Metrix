<template>
  <div class="metrix-site page-shell" :class="{dark: isDark}">
    <PublicSiteHeader />
    <main id="top" ref="main">
      <section class="opening">
        <div class="wrap hero">
          <div class="hero-copy">
            <p class="kicker"><FundOutlined aria-hidden="true" />{{ t('landing.kicker') }}</p>
            <h1>{{ t('landing.heroTitle') }}<span>{{ t('landing.heroAccent') }}</span></h1>
            <p class="description">{{ t('landing.description') }}</p>
            <div class="hero-actions">
              <RouterLink class="action primary" to="/workspace">
                {{ t('landing.startNow') }} <ArrowRightOutlined aria-hidden="true" />
              </RouterLink>
              <RouterLink class="action secondary" to="#quant">
                {{ t('landing.explore') }} <ArrowDownOutlined aria-hidden="true" />
              </RouterLink>
            </div>
          </div>
          <BrandCube class="visual" />
        </div>
        <nav class="wrap highlights" :aria-label="t('landing.explore')">
          <RouterLink v-for="(item, id) in siteSections" :key="id" :to="'#' + id">
            <component :is="item.icon" class="highlight-icon" aria-hidden="true" />
            <span><strong>{{ t(item.label) }}</strong><small>{{ t('landing.highlights.' + id) }}</small></span>
            <ArrowRightOutlined class="jump" aria-hidden="true" />
          </RouterLink>
        </nav>
      </section>

      <section v-for="(group,index) in showcaseGroups" :id="group.id" :key="group.id" class="showcase">
        <div class="wrap feature-layout reveal">
          <div class="feature-copy">
            <p class="index"><span>0{{ index + 1 }}</span>{{ t(siteSections[group.id].label) }}</p>
            <h2>{{ t(group.title) }}</h2>
            <p class="intro">{{ t(group.description) }}</p>
            <div class="choices" role="group" :aria-label="t(group.title)">
              <button v-for="feature in group.features" :key="feature.key" type="button"
                :aria-pressed="selected[group.id] === feature" @click="selected[group.id] = feature">
                {{ t(feature.label) }}
              </button>
            </div>
            <div class="detail" aria-live="polite">
              <p>{{ t('landing.quant.' + selected[group.id].key) }}</p>
              <RouterLink class="text-link" :to="selected[group.id].path">
                {{ t('landing.quantShowcase.' + selected[group.id].key + '.action') }}
                <ArrowRightOutlined aria-hidden="true" />
              </RouterLink>
            </div>
          </div>
          <div class="screen">
            <ProductPreview :key="selected[group.id].key" :view="selected[group.id].view" />
          </div>
        </div>
      </section>

      <section id="features" class="showcase">
        <div class="wrap reveal">
          <p class="index"><span>04</span>{{ t('landing.navigationFeatures') }}</p>
          <h2>{{ t('landing.featuresTitle') }}</h2>
          <p class="intro">{{ t('landing.featuresDescription') }}</p>
          <div class="tool-grid">
            <article v-for="tool in otherTools" :key="tool.path">
              <ProductPreview :view="tool.view" compact :show-caption="false" />
              <h3><RouterLink :to="tool.path">{{ t(tool.label) }} <ArrowRightOutlined aria-hidden="true" /></RouterLink></h3>
              <p>{{ t(tool.description) }}</p>
            </article>
          </div>
        </div>
      </section>

      <section id="guide" class="guide">
        <div class="wrap guide-layout reveal">
          <div>
            <h2>{{ t('help.title') }}</h2>
            <p class="intro">{{ t('landing.guideDescription') }}</p>
          </div>
          <RouterLink class="action primary" to="/help">
            {{ t('landing.navigationGuide') }} <ArrowRightOutlined aria-hidden="true" />
          </RouterLink>
        </div>
      </section>
    </main>
    <footer class="page-footer">
      <div class="wrap footer">
        <div>
          <div class="footer-brand"><MetrixBrand to="/about#top" layout="vertical" /><span>{{ t('landing.version', {version}) }}</span></div>
          <p>{{ t('landing.disclaimer') }}</p>
        </div>
        <div class="contact">
          <img src="/Mertix-lab-wx.jpg" width="86" height="86" loading="lazy" :alt="t('landing.wechatQrAlt')" />
          <div><strong>{{ t('landing.contactTitle') }}</strong><p>{{ t('landing.contactDescription') }}</p></div>
        </div>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import {onMounted, onUnmounted, ref, shallowReactive} from 'vue'
import {useI18n} from 'vue-i18n'
import {ArrowDownOutlined, ArrowRightOutlined, FundOutlined} from '@ant-design/icons-vue'
import {version} from '../../package.json'
import BrandCube from '../components/BrandCube.vue'
import ProductPreview from '../components/ProductPreview.vue'
import MetrixBrand from '../components/MetrixBrand.vue'
import PublicSiteHeader from '../components/PublicSiteHeader.vue'
import {useTheme} from '../composables/useTheme'
import {siteSections} from '../data/siteNavigation'

const {t} = useI18n()
const {isDark} = useTheme()
const main = ref<HTMLElement>()
let observer: IntersectionObserver | undefined
onMounted(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
  observer = new IntersectionObserver(entries => {
    for (const entry of entries.filter(item => item.isIntersecting)) {
      entry.target.classList.add('shown')
      observer?.unobserve(entry.target)
    }
  })
  main.value?.querySelectorAll('.reveal').forEach(element => observer?.observe(element))
})
onUnmounted(() => observer?.disconnect())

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

const selected = shallowReactive(Object.fromEntries(showcaseGroups.map(group => [group.id, group.features[0]])))
</script>

<style scoped>
.metrix-site {
  --site-bg: #f7fbff;
  --site-ink: #071936;
  --site-muted: #455e7c;
  --site-tone: #0063c7;
  --site-line: #cddfeb;
  --site-surface: #fff;
  --site-gradient: linear-gradient(100deg,#0064ef,#008691);
  --site-ease: cubic-bezier(.23,1,.32,1);
  color: var(--site-ink);
  background: var(--site-bg);
  font-family: 'Source Sans 3 Variable','Noto Sans SC Variable',sans-serif;
}
.dark {
  --site-bg: #040d1e;
  --site-ink: #f2f8ff;
  --site-muted: #a3b7cf;
  --site-tone: #38e4f5;
  --site-line: #1b334f;
  --site-surface: #08162a;
  --site-gradient: linear-gradient(102deg,#16efda 3%,#00ccff 46%,#3181ff 96%);
}
.wrap {
  width: min(100%,1424px);
  padding-inline: max(min(5vw, 72px),env(safe-area-inset-left)) max(min(5vw, 72px),env(safe-area-inset-right));
  margin-inline: auto;
}
section[id], main { scroll-margin-top: 76px; }
h1, h2, h3, p { color: inherit; margin: 0; }
a { text-decoration: none; }
.opening {
  position: relative;
  isolation: isolate;
  overflow: clip;
  background: radial-gradient(ellipse 45% 65% at 74% 40%, #00d9fc24, transparent),
              radial-gradient(ellipse 55% 85% at 79% 45%, #0d69ff19, transparent);
}
.dark .opening {
  background: radial-gradient(ellipse 36% 58% at 72% 42%, #007dff40, transparent),
              radial-gradient(ellipse 50% 66% at 77% 52%, #00387947, transparent),
              linear-gradient(108deg,#040d1e,#05142b);
}
.opening::before {
  content: '';
  position: absolute; inset: 0; z-index: -1;
  background-image: linear-gradient(to right,var(--site-line) 1px,transparent 1px),
                    linear-gradient(to bottom,var(--site-line) 1px,transparent 1px);
  background-size: 64px 64px;
  opacity: .4;
  mask-image: radial-gradient(ellipse 62% 55% at 78% 36%, black, transparent);
}
.hero {
  display: grid;
  grid-template-columns: 45% 55%;
  align-items: center;
  min-height: clamp(530px, 69svh, 760px);
  padding-block: clamp(52px, 6vw, 100px);
}
.hero-copy { z-index: 1; }
.kicker, .index {
  display: flex;
  align-items: center;
  gap: 12px;
  color: var(--site-tone);
  font-size: 15px;
  font-weight: 580;
  letter-spacing: .1em;
}
.kicker .anticon { font-size: 21px; }
h1 {
  margin-block: 22px 26px;
  font-size: clamp(56px,6vw,90px);
  line-height: 1.17;
  font-weight: 760;
  letter-spacing: -.025em;
}
h1 span {
  display: block;
  width: fit-content;
  background: var(--site-gradient);
  background-clip: text;
  color: transparent;
}
:lang(en) h1 { font-size: clamp(44px,4.85vw,74px); line-height: 1.07; }
.description {
  color: var(--site-muted);
  max-width: 28em;
  font-size: clamp(17px,1.35vw,20px);
  line-height: 1.85;
  text-wrap: pretty;
}
.hero-actions { display: flex; gap: 16px; margin-top: 36px; }
.action, .text-link, h3 a {
  display: inline-flex; align-items: center; justify-content: center; gap: 14px;
  font-weight: 610;
}
.action {
  min-height: 52px; padding: 12px 26px; border-radius: 6px;
  color: var(--site-ink); font-size: 16px;
  transition: transform 160ms var(--site-ease), border-color var(--workspace-response);
}
.primary {
  background: linear-gradient(105deg,#0756df,#0081f7);
  color: white;
  box-shadow: 0 8px 32px #006bff38;
}
.secondary { border: 1px solid color-mix(in srgb,var(--site-muted) 55%,transparent); }
.visual {
  width: 116%; margin: -7% 0 -7% -9%;
  background: radial-gradient(ellipse 37% 48% at 50% 45%,#00dfff2b,transparent);
}
.highlights {
  display: grid; grid-template-columns: repeat(4,1fr);
  position: relative; isolation: isolate;
}
.highlights::before {
  content: ''; position: absolute; inset: 0 calc(50% - 50vw); z-index: -1;
  background: var(--site-bg); border-top: 1px solid var(--site-line);
}
.highlights a {
  display: flex; align-items: center; gap: clamp(12px,1.35vw,22px);
  position: relative; color: var(--site-ink); padding: 38px 10% 38px 0;
}
.highlights a + a { padding-left: 10%; }
.highlights a + a::before {
  content: ''; position: absolute; left: 0; height: 46%; width: 1px; background: var(--site-line);
}
.highlight-icon { font-size: clamp(26px,2.4vw,40px); color: var(--site-tone); }
.highlights strong { font-size: 19px; font-weight: 640; }
.highlights small { display: block; font-size: 14px; color: var(--site-muted); margin-top: 6px; }
.jump { margin-left: auto; color: var(--site-muted); transform: rotate(-45deg); }

.showcase, .guide { border-block-start: 1px solid var(--site-line); padding-block: clamp(68px,7.8vw,120px); }
.showcase:nth-of-type(even) { background: var(--site-surface); }
.feature-layout { display: grid; grid-template-columns: 36% 58%; gap: 6%; align-items: center; }
#trading .feature-layout { grid-template-columns: 58% 36%; }
#trading .screen { order: -1; }
.index { margin-bottom: 18px; font-size: 14px; }
.index span { font: 600 14px ui-monospace, monospace; display: flex; align-items: center; gap: 12px; }
.index span::after { content: ''; display: inline-block; width: 36px; height: 1px; background: currentColor; }
h2 { font-size: clamp(30px,2.75vw,44px); line-height: 1.24; letter-spacing: -.035em; font-weight: 730; text-wrap: balance; }
.intro, .detail p, .tool-grid p { font-size: 16px; line-height: 1.85; color: var(--site-muted); margin-top: 15px; text-wrap: pretty; }
.choices { display: flex; flex-wrap: wrap; gap: 0 20px; margin-top: 24px; border-bottom: 1px solid var(--site-line); }
.choices button {
  border: 0; background: none; color: var(--site-muted); font: inherit; font-size: 16px; font-weight: 600;
  cursor: pointer; padding: 12px 0; position: relative;
}
.choices button[aria-pressed=true] { color: var(--site-tone); }
.choices button[aria-pressed=true]::after { content: ''; position: absolute; inset: auto 0 -1px; height: 2px; background: currentColor; }
.detail { min-height: 190px; }
.text-link { margin-top: 20px; color: var(--site-tone); font-size: 16px; }
.screen { display: grid; align-items: center; min-width: 0; }
.screen :deep(.product-preview) { position: relative; }
.screen :deep(.product-preview)::before {
  content: ''; inset: -18px; position: absolute; pointer-events: none;
  background: linear-gradient(to right,var(--site-tone) 1px,transparent 1px), linear-gradient(var(--site-tone) 1px,transparent 1px);
  background-size: 16px 16px; opacity: .25; mask-image: linear-gradient(135deg,black,transparent 26%,transparent 74%,black);
}
.metrix-site :deep(.preview-trigger) { border: 1px solid var(--site-line); border-radius: 6px; }
.metrix-site :deep(figcaption) { color: var(--site-muted); }
.tool-grid {
  display: grid; grid-template-columns: repeat(3,minmax(0,1fr)); gap: 52px 32px;
  margin-top: 42px;
}
.tool-grid article { min-width: 0; }
h3 { margin-block-start: 18px; font-size: 21px; }
h3 a { color: inherit; }
h3 .anticon { color: var(--site-tone); font-size: 15px; }
.tool-grid p { font-size: 15px; margin-top: 8px; }
.guide {
  padding-block: 62px;
  background: radial-gradient(ellipse 65% 230% at 90% 70%,#008aff26,transparent),var(--site-surface);
}
.guide-layout, .footer-brand, .contact { display: flex; gap: 20px; align-items: center; }
.guide-layout { justify-content: space-between; flex-wrap: wrap; }
.footer {
  display: grid; grid-template-columns: 1.8fr 1fr; gap: 30px 12%;
  align-items: center; padding-block: 8px max(8px, env(safe-area-inset-bottom)); font-size: 14px;
}
.footer p, .footer-brand span { color: var(--site-muted); line-height: 1.75; }
.footer p { margin-top: 12px; }
.contact strong { font-size: 17px; }

@media (hover: hover) and (pointer: fine) {
  .highlights a:hover, .highlights a:hover .jump, h3 a:hover,
  .choices button:hover, .secondary:hover { color: var(--site-tone); border-color: currentColor; }
  .primary:hover { color: white; background: #087aff; }
}
@media (prefers-reduced-motion: no-preference) {
  .hero-copy > *, .shown, .screen :deep(.product-preview) { animation: arrive 600ms var(--site-ease) backwards; }
  .hero-copy h1 { animation-delay: 70ms; }
  .hero-copy .description { animation-delay: 130ms; }
  .hero-actions { animation-delay: 190ms; }
  .action:active { transform: scale(.97); }
  .action .anticon, .text-link .anticon, h3 .anticon, .jump { transition: transform 200ms var(--site-ease); }
}
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .primary:hover .anticon, .text-link:hover .anticon, h3 a:hover .anticon { transform: translateX(4px); }
  .secondary:hover .anticon { transform: translateY(3px); }
  .highlights a:hover .jump { transform: translate(3px,-3px) rotate(-45deg); }
}
@keyframes arrive { from { opacity: 0; transform: translateY(18px); } }
@media (max-width: 1160px) {
  .wrap { padding-inline: 3vw; }
  .jump { display: none; }
  .hero { min-height: 535px; }
  .highlights a { padding-block: 30px; }
  .feature-layout { gap: 5%; grid-template-columns: 40% 55%; }
  #trading .feature-layout { grid-template-columns: 55% 40%; }
}
@media (max-width: 1020px) {
  section[id], main { scroll-margin-top: 108px; }
  .highlights { grid-template-columns: 1fr 1fr; }
  .highlights a:nth-child(odd) { padding-left: 0; }
  .highlights a:nth-child(odd)::before { display: none; }
  .highlights a { padding-block: 22px; }
  .hero-actions { gap: 10px; flex-wrap: wrap; }
  .action { padding-inline: 16px; gap: 10px; font-size: 15px; }
  .tool-grid { grid-template-columns: repeat(2,minmax(0,1fr)); }
}
@media (max-width: 840px) {
  .hero { grid-template-columns: 1fr; padding-block: 52px 0; text-align: center; }
  .kicker, .hero-actions { justify-content: center; }
  .hero-actions { margin-top: 26px; }
  .description, h1 span { margin-inline: auto; }
  .visual { width: min(100%,640px); margin: 0 auto; }
  .feature-layout, #trading .feature-layout { grid-template-columns: minmax(0,1fr); gap: 36px; }
  #trading .screen { order: 0; }
  .detail { min-height: 0; }
  .screen :deep(.product-preview)::before { inset: -8px; }
  .showcase { padding-block: 56px; }
  .footer { grid-template-columns: 1fr; }
}
@media (max-width: 550px) {
  .wrap { padding-inline: 20px; }
  .hero { padding-block-start: 40px; }
  h1, :lang(en) h1 { line-height: 1.16; }
  .kicker { font-size: 13px; }
  h1 { font-size: clamp(42px,12vw,62px); margin-block: 16px; }
  :lang(en) h1 { font-size: 10vw; }
  .description { font-size: 15px; line-height: 1.75; }
  .action { padding-inline: 16px; min-height: 46px; font-size: 14px; }
  .visual { width: 114%; margin-left: -7%; }
  .highlights a, .highlights a + a { padding: 17px 0; gap: 9px; }
  .highlights a:nth-child(even) { padding-left: 12px; }
  .highlights strong { font-size: 16px; }
  .highlights small { font-size: 12px; }
  .highlight-icon { font-size: 21px; }
  .tool-grid { grid-template-columns: minmax(0,1fr); gap: 36px; }
  .tool-grid, .choices { margin-top: 24px; }
  .choices { gap: 14px; }
  .choices button { font-size: 15px; }
  .guide { padding-block: 36px; }
}
@media (max-width: 370px) {
  .action { padding-inline: 8px; font-size: 13px; gap: 6px; }
  .highlight-icon { display: none; }
  .choices { column-gap: 10px; }
  .choices button { font-size: 14px; }
}
</style>
