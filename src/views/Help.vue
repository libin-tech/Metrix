<template>
  <div class="page-shell">
    <PublicSiteHeader />
    <main class="help-page">
      <template v-if="!articleId">
        <section class="help-hero">
          <div class="help-wrap hero-content">
            <h1>{{ t('help.title') }}</h1>
            <p>{{ t('help.description') }}</p>
            <a-input
              v-model:value="search"
              class="help-search"
              size="large"
              allow-clear
              :aria-label="t('help.search')"
              :placeholder="t('help.search')"
            ><template #prefix><SearchOutlined aria-hidden="true" /></template></a-input>
          </div>
        </section>

        <section class="help-wrap help-library">
          <div class="library-controls">
            <div class="category-buttons" :aria-label="t('help.title')">
              <button v-for="category in categories" :key="category" type="button"
                :aria-pressed="activeCategory === category" @click="activeCategory = category">
                {{ category === 'all' ? t('help.all') : t('help.categories.' + category) }}
              </button>
            </div>
            <span class="result-count" aria-live="polite">{{ t('help.results', {count: filteredArticles.length}) }}</span>
          </div>
          <template v-for="group in groups" :key="group.category">
            <section v-if="group.articles.length" class="article-group">
              <h2>{{ t('help.categories.' + group.category) }}</h2>
              <div class="article-grid">
                <RouterLink v-for="item in group.articles" :key="item.id" class="article-card" :to="'/help/' + item.id">
                  <span class="article-icon"><component :is="item.icon" aria-hidden="true" /></span>
                  <h3>{{ title(item.id) }}</h3>
                  <p>{{ summary(item.id) }}</p>
                  <span class="read-link">{{ t('help.read') }} <ArrowRightOutlined aria-hidden="true" /></span>
                </RouterLink>
              </div>
            </section>
          </template>
          <a-empty v-if="!filteredArticles.length" :description="t('help.empty')">
            <a-button @click="clearFilters">{{ t('help.clear') }}</a-button>
          </a-empty>
        </section>
      </template>

      <div v-else-if="article" class="help-wrap reader">
        <aside class="reader-sidebar">
          <RouterLink class="back-link" to="/help"><ArrowLeftOutlined aria-hidden="true" /> {{ t('help.title') }}</RouterLink>
          <nav :aria-label="t('help.title')">
            <section v-for="category in helpCategories" :key="category" class="sidebar-group">
              <h2>{{ t('help.categories.' + category) }}</h2>
              <RouterLink v-for="item in articlesByCategory[category]" :key="item.id" :to="'/help/' + item.id"
                :class="{'current-guide': item.id === article.id}" :aria-current="item.id === article.id ? 'page' : undefined">
                {{ title(item.id) }}
              </RouterLink>
            </section>
          </nav>
        </aside>

        <article class="guide-article">
          <div class="breadcrumbs">
            <RouterLink to="/help">{{ t('help.title') }}</RouterLink>
            <RightOutlined aria-hidden="true" />
            <span>{{ t('help.categories.' + article.category) }}</span>
          </div>
          <span class="article-icon article-feature-icon"><component :is="article.icon" aria-hidden="true" /></span>
          <h1>{{ title(article.id) }}</h1>
          <p class="article-lead">{{ summary(article.id) }}</p>
          <RouterLink class="tool-link" :to="article.tool">{{ t('help.openTool') }} <ArrowRightOutlined aria-hidden="true" /></RouterLink>
          <details :key="article.id" class="mobile-contents">
            <summary>{{ t('help.contents') }}</summary>
            <RouterLink v-for="(section, index) in sections" :key="index" :to="{hash: '#section-' + index}">
              {{ rt(section.heading) }}
            </RouterLink>
          </details>
          <div class="article-sections">
            <section v-for="(section, index) in sections" :id="'section-' + index" :key="index">
              <template v-for="(block, blockIndex) in sectionBlocks(section)" :key="blockIndex">
                <h3 v-if="blockIndex">{{ rt(block.heading) }}</h3>
                <h2 v-else>{{ rt(block.heading) }}</h2>
                <div v-if="block.formulas?.length" class="article-formulas">
                  <p v-for="(formula, formulaIndex) in block.formulas" :key="formulaIndex">{{ rt(formula) }}</p>
                </div>
                <p v-for="(paragraph, paragraphIndex) in block.paragraphs" :key="paragraphIndex">{{ rt(paragraph) }}</p>
                <ul v-if="block.bullets">
                  <li v-for="(bullet, bulletIndex) in block.bullets" :key="bulletIndex">{{ rt(bullet) }}</li>
                </ul>
                <div v-if="block.table" class="article-table-wrap" tabindex="0" role="region" :aria-label="rt(block.heading)">
                  <table class="article-table">
                    <thead>
                      <tr><th v-for="(heading, columnIndex) in block.table.headers" :key="columnIndex" scope="col">{{ rt(heading) }}</th></tr>
                    </thead>
                    <tbody>
                      <tr v-for="(row, rowIndex) in block.table.rows" :key="rowIndex">
                        <td v-for="(cell, columnIndex) in row" :key="columnIndex">{{ rt(cell) }}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
                <ol v-if="block.steps">
                  <li v-for="(step, stepIndex) in block.steps" :key="stepIndex">{{ rt(step) }}</li>
                </ol>
                <ProductPreview v-if="block.figure" class="article-figure" :illustration="block.figure" detailed-caption />
              </template>
              <div v-if="helpSectionPreviews[article.id]?.[index]?.length" class="section-previews">
                <ProductPreview
                  v-for="view in helpSectionPreviews[article.id]?.[index]"
                  :key="view"
                  :view="view"
                  detailed-caption
                />
              </div>
            </section>
          </div>
          <p class="article-disclaimer">{{ t('landing.disclaimer') }}</p>
          <section class="related-guides">
            <h2>{{ t('help.next') }}</h2>
            <RouterLink v-for="id in relatedArticles" :key="id" :to="'/help/' + id">
              <span>{{ title(id) }}</span><ArrowRightOutlined aria-hidden="true" />
            </RouterLink>
          </section>
          <RouterLink class="back-link reader-back" to="/help"><ArrowLeftOutlined aria-hidden="true" /> {{ t('help.back') }}</RouterLink>
        </article>

        <aside class="article-contents">
          <h2>{{ t('help.contents') }}</h2>
          <RouterLink v-for="(section, index) in sections" :key="index" :to="{hash: '#section-' + index}">
            {{ rt(section.heading) }}
          </RouterLink>
        </aside>
      </div>

      <div v-else class="help-wrap missing-guide">
        <a-empty :description="t('help.notFound')">
          <RouterLink to="/help">{{ t('help.back') }}</RouterLink>
        </a-empty>
      </div>
    </main>
    <footer class="page-footer">
      <div class="help-footer help-wrap">
        <MetrixBrand to="/about" layout="vertical" />
        <RouterLink to="/about">{{ t('layout.about') }}</RouterLink>
        <RouterLink to="/workspace">{{ t('landing.openWorkspace') }}</RouterLink>
        <span>{{ t('common.copyright', {year: new Date().getFullYear()}) }}</span>
      </div>
    </footer>
  </div>
</template>

<script setup lang="ts">
import {computed, ref} from 'vue'
import {useRoute} from 'vue-router'
import {useI18n} from 'vue-i18n'
import {ArrowLeftOutlined, ArrowRightOutlined, RightOutlined, SearchOutlined} from '@ant-design/icons-vue'
import PublicSiteHeader from '../components/PublicSiteHeader.vue'
import MetrixBrand from '../components/MetrixBrand.vue'
import ProductPreview from '../components/ProductPreview.vue'
import {helpArticleAliases, helpArticles, helpCategories, helpRelatedArticles, helpSectionPreviews, type HelpCategory, type HelpArticleId} from '../data/helpArticles'
import type {HelpArticleContent, HelpSection} from '../i18n/help'

const {t, tm, rt} = useI18n()
const route = useRoute()
const search = ref('')
const categories = ['all', ...helpCategories] as const
const activeCategory = ref<typeof categories[number]>('all')
const articleId = computed(() => String(route.params.articleId || ''))
const article = computed(() => helpArticles.find(item => item.id === articleId.value || helpArticleAliases[item.id] === articleId.value))
const title = (id: HelpArticleId) => t('help.articles.' + id + '.title')
const summary = (id: HelpArticleId) => t('help.articles.' + id + '.summary')
const content = (id: HelpArticleId) => tm('help.articles.' + id) as HelpArticleContent
const sections = computed(() => article.value ? content(article.value.id).sections : [])
const sectionBlocks = (section: HelpSection) => [section, ...(section.subsections ?? [])]
const articlesByCategory = Object.fromEntries(helpCategories.map(category => [
  category, helpArticles.filter(item => item.category === category)
])) as Record<HelpCategory, (typeof helpArticles[number])[]>
const filteredArticles = computed(() => {
  const terms = search.value.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean)
  return helpArticles.filter(item => {
    if (activeCategory.value !== 'all' && item.category !== activeCategory.value) return false
    if (!terms.length) return true
    const body = content(item.id).sections.flatMap(sectionBlocks).flatMap(section => [
      section.heading, ...(section.figure ? [section.figure.caption] : []),
      ...(section.paragraphs ?? []), ...(section.steps ?? []), ...(section.bullets ?? []),
      ...(section.formulas ?? []), ...(section.table?.headers ?? []), ...(section.table?.rows.flat() ?? []),
    ]).map(text => rt(text))
    const searchable = [title(item.id), summary(item.id), t('help.categories.' + item.category), ...body].join(' ').toLocaleLowerCase()
    return terms.every(term => searchable.includes(term))
  })
})
const groups = computed(() => helpCategories.map(category => ({
  category,
  articles: filteredArticles.value.filter(item => item.category === category)
})))
const relatedArticles = computed(() => {
  const current = article.value
  if (!current) return []
  const related = helpRelatedArticles[current.id]
  if (related) return related
  const otherArticles = helpArticles.filter(item => item.id !== current.id)
  return [
    ...otherArticles.filter(item => item.category === current.category),
    ...otherArticles.filter(item => item.category !== current.category),
  ].slice(0, 3).map(item => item.id)
})
function clearFilters() {
  search.value = ''
  activeCategory.value = 'all'
}
</script>

<style scoped>
.help-page { color: var(--workspace-ink); }
.help-wrap { width: min(100%, 1250px); margin-inline: auto; padding-inline: var(--workspace-gutter); }
.help-hero { background: radial-gradient(ellipse at 50% 0, var(--workspace-halo-cool), transparent 80%), var(--workspace-surface); border-bottom: 1px solid var(--workspace-line); }
.hero-content { display: grid; justify-items: center; gap: 14px; padding-block: clamp(28px, 4vw, 48px); text-align: center; }
.hero-content h1, .guide-article h1 { font-size: clamp(2rem, 4vw, 3.5rem); font-weight: 730; letter-spacing: -.045em; line-height: 1.15; margin: 0; text-wrap: balance; }
.hero-content p { margin: 0; color: var(--workspace-muted); font-size: clamp(1rem, 1.4vw, 1.15rem); max-width: 57ch; line-height: 1.7; }
.help-search { max-width: 560px; margin-top: 10px; height: 52px; border-radius: 12px; box-shadow: var(--workspace-shadow); text-align: left; }
.help-search :deep(.ant-input-prefix) { color: var(--workspace-muted); margin-inline-end: 10px; }
.help-library { padding-block: 26px 64px; }
.library-controls { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; padding-bottom: 20px; border-bottom: 1px solid var(--workspace-line); }
.category-buttons { display: flex; flex-wrap: wrap; gap: 8px; }
.category-buttons button { color: var(--workspace-muted); background: transparent; border: 1px solid transparent; padding: 8px 14px; border-radius: 8px; font: inherit; font-weight: 570; cursor: pointer; }
.category-buttons button:hover { background: var(--workspace-raised); color: var(--workspace-ink); }
.category-buttons button[aria-pressed='true'] { background: var(--workspace-soft-accent); color: var(--workspace-accent); border-color: var(--workspace-line); }
.result-count { color: var(--workspace-muted); font-size: 14px; }
.article-group { margin-top: 30px; }
.article-group h2, .related-guides h2 { font-size: 1.25rem; font-weight: 650; margin: 0 0 16px; }
.article-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; }
.article-card { display: grid; grid-template-rows: auto auto 1fr auto; align-content: start; gap: 12px; padding: clamp(16px, 2vw, 24px); background: var(--workspace-surface); border: 1px solid var(--workspace-line); color: var(--workspace-ink); border-radius: 14px; text-decoration: none; transition: border-color var(--workspace-response), box-shadow var(--workspace-response); }
.article-card:hover { color: var(--workspace-ink); border-color: var(--workspace-accent); box-shadow: var(--workspace-shadow); }
.article-icon { display: grid; place-items: center; width: 42px; height: 42px; border-radius: 11px; color: var(--workspace-accent); background: var(--workspace-soft-accent); font-size: 21px; }
.article-card h3 { margin: 0; font-size: 18px; line-height: 1.4; font-weight: 650; }
.article-card p { margin: 0; color: var(--workspace-muted); line-height: 1.7; font-size: 14px; }
.read-link { color: var(--workspace-accent); font-size: 13px; font-weight: 600; display: flex; gap: 8px; align-items: center; margin-top: 6px; }
.help-library :deep(.ant-empty) { padding-block: 52px; }
.reader { display: grid; grid-template-columns: minmax(185px, 235px) minmax(0, 1fr) minmax(135px, 180px); gap: clamp(18px, 3.5vw, 50px); padding-block: 36px 64px; align-items: start; }
.reader-sidebar, .article-contents { position: sticky; top: 96px; max-height: calc(100dvh - 118px); overflow: auto; scrollbar-width: thin; }
.back-link, .breadcrumbs a { color: var(--workspace-accent); text-decoration: none; font-weight: 570; }
.back-link { display: inline-flex; align-items: center; gap: 8px; margin-bottom: 18px; }
.sidebar-group { margin-block: 0 17px; }
.sidebar-group h2, .article-contents h2 { font-size: 13px; font-weight: 670; color: var(--workspace-muted); margin: 0 0 7px; }
.sidebar-group a, .article-contents a { display: block; font-size: 13px; line-height: 1.55; padding: 7px 9px; border-radius: 7px; color: var(--workspace-muted); text-decoration: none; }
.sidebar-group a:hover, .article-contents a:hover { color: var(--workspace-ink); background: var(--workspace-raised); }
.sidebar-group a.current-guide { color: var(--workspace-accent); background: var(--workspace-soft-accent); font-weight: 650; }
.guide-article { min-width: 0; }
.breadcrumbs { display: flex; align-items: center; gap: 9px; color: var(--workspace-muted); font-size: 13px; margin-bottom: 26px; flex-wrap: wrap; }
.breadcrumbs .anticon { font-size: 10px; }
.article-feature-icon { margin-bottom: 16px; width: 48px; height: 48px; font-size: 24px; }
.guide-article h1 { font-size: clamp(1.9rem, 3.3vw, 2.8rem); }
.article-lead { font-size: 1.1rem; color: var(--workspace-muted); line-height: 1.7; margin: 15px 0 18px; }
.tool-link { display: inline-flex; gap: 10px; align-items: center; padding: 10px 15px; border-radius: 8px; background: var(--workspace-primary); color: var(--workspace-on-primary); font-weight: 620; text-decoration: none; }
.tool-link:hover { color: var(--workspace-on-primary); background: var(--workspace-primary-hover); }
.mobile-contents { display: none; }
.article-sections { margin-top: 28px; border-top: 1px solid var(--workspace-line); }
.article-sections section { margin-top: 28px; scroll-margin-top: 118px; }
.article-sections h2 { font-size: 1.35rem; font-weight: 680; margin: 0 0 10px; }
.article-sections h3 { font-size: 1.08rem; font-weight: 650; margin: 22px 0 10px; }
.article-figure { margin-block: 16px 26px; }
.article-sections p, .article-sections li { font-size: 15px; line-height: 1.85; margin: 0 0 12px; }
.article-formulas { background: var(--workspace-raised); border: 1px solid var(--workspace-line); border-radius: 10px; padding: 14px 16px; margin: 14px 0 18px; }
.article-formulas p { font-weight: 620; font-variant-numeric: tabular-nums; overflow-wrap: anywhere; margin: 0; }
.article-formulas p + p { margin-top: 8px; }
.article-table-wrap { overflow-x: auto; margin: 16px 0 22px; border: 1px solid var(--workspace-line); border-radius: 10px; background: var(--workspace-surface); }
.article-table { width: 100%; border-collapse: collapse; text-align: start; font-size: 14px; line-height: 1.65; font-variant-numeric: tabular-nums; }
.article-table th, .article-table td { padding: 11px 14px; text-align: start; vertical-align: top; overflow-wrap: break-word; }
.article-table th { background: var(--workspace-raised); font-weight: 650; }
.article-table th:first-child, .article-table td:first-child { min-width: 6em; }
.article-table td { border-top: 1px solid var(--workspace-line); }
.article-table td:first-child { font-weight: 570; }
.article-table-wrap:focus-visible { outline: 2px solid var(--workspace-accent); outline-offset: 2px; }
.section-previews { display: grid; gap: 18px; margin-block: 20px 26px; }
.section-previews :deep(.product-preview) { min-width: 0; }
.article-sections ol, .article-sections ul { padding-inline-start: 22px; margin: 10px 0; }
.article-disclaimer { margin-block: 30px; padding: 12px 16px; border-left: 3px solid var(--workspace-line); background: var(--workspace-raised); color: var(--workspace-muted); font-size: 13px; line-height: 1.7; }
.article-contents { border-inline-start: 1px solid var(--workspace-line); padding-inline-start: 18px; }
.article-contents a { padding-inline: 0; }
.related-guides { border-top: 1px solid var(--workspace-line); padding-top: 22px; }
.related-guides a { display: flex; align-items: center; justify-content: space-between; gap: 10px; text-decoration: none; padding: 12px 14px; margin-bottom: 8px; background: var(--workspace-surface); border: 1px solid var(--workspace-line); border-radius: 8px; }
.related-guides a:hover { border-color: var(--workspace-accent); }
.reader-back { margin-top: 16px; }
.missing-guide { padding-block: 60px; }
.help-footer { display: flex; align-items: center; flex-wrap: wrap; gap: 12px 24px; padding-block: 6px max(6px, env(safe-area-inset-bottom)); color: var(--workspace-muted); border-top: 1px solid var(--workspace-line); font-size: 13px; }
.help-footer span:last-child { margin-inline-start: auto; }
@media (max-width: 960px) {
  .reader { grid-template-columns: 205px minmax(0, 1fr); }
  .article-contents { display: none; }
  .mobile-contents { display: block; margin-top: 24px; padding: 12px 14px; border: 1px solid var(--workspace-line); border-radius: 10px; background: var(--workspace-surface); }
  .mobile-contents summary { cursor: pointer; font-weight: 650; }
  .mobile-contents a { display: block; color: var(--workspace-muted); padding: 8px 0 0 16px; text-decoration: none; }
  .reader-sidebar { top: 116px; max-height: calc(100dvh - 136px); }
  .article-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 660px) {
  .reader { grid-template-columns: 1fr; padding-top: 22px; }
  .reader-sidebar { display: none; }
  .article-sections section { scroll-margin-top: 145px; }
  .article-grid { grid-template-columns: 1fr; }
  .library-controls { align-items: flex-start; }
  .category-buttons { gap: 3px; }
  .category-buttons button { padding-inline: 10px; font-size: 13px; }
  .help-footer span:last-child { margin-inline-start: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .article-card { transition: none; }
}
</style>
