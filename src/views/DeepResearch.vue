<template>
  <div class="research-page workspace-viewport-page">
    <h1 class="workspace-title">{{ t('menu.deepResearch') }}</h1>
    <section class="research-search" :aria-label="t('deepResearch.searchHint')">
      <form class="search-form" @submit.prevent="submit">
        <a-auto-complete
          ref="searchInput"
          v-model:value="query"
          :open="suggestionsOpen && options.length > 0"
          :options="options"
          :placeholder="t('deepResearch.searchPlaceholder')"
          :aria-label="t('deepResearch.searchHint')"
          :maxlength="80"
          allow-clear
          @focus="inputFocused = true"
          @blur="inputFocused = false"
          @search="search"
          @select="selectOption"
          @dropdown-visible-change="suggestionsOpen = $event"
        />
        <a-button type="primary" html-type="submit" :loading="searching" :disabled="!query.trim()">
          <template #icon><SearchOutlined /></template>{{ t('deepResearch.search') }}
        </a-button>
      </form>
      <div class="recent">
        <h2 :title="t('deepResearch.recent')">{{ t('deepResearch.recentTitle') }}</h2>
        <div v-if="recent.length" ref="recentStrip" class="recent-strip">
          <a-button v-if="recentOverflow" class="recent-arrow" type="text" size="small"
            :aria-label="t('deepResearch.recentScrollLeft')" :title="t('deepResearch.recentScrollLeft')"
            :disabled="!canScrollRecentLeft" aria-controls="recent-stock-list" @click="scrollRecent(-1)">
            <template #icon><LeftOutlined /></template>
          </a-button>
          <div id="recent-stock-list" ref="recentList" class="recent-list" role="region"
            :aria-label="t('deepResearch.recent')" tabindex="0" @scroll="updateRecentScroll"
            @scrollend="finishRecentScroll" @wheel.passive="finishRecentScroll"
            @pointerdown="finishRecentScroll" @keydown="finishRecentScroll">
            <div ref="recentTrack" class="recent-track">
              <button v-for="(item, index) in recent" :key="item.stockCode" type="button"
                :class="{ 'recent-page-start': recentPageStarts.includes(index) }"
                :style="{ marginInlineEnd: `${recentPageMargins[index] ?? 0}px` }"
                :title="`${item.stockName} ${item.stockCode}`"
                :aria-pressed="stock?.stockCode === item.stockCode" @click="select(item)">
                <strong>{{ item.stockName }}</strong><span>{{ item.stockCode }}</span>
              </button>
            </div>
          </div>
          <a-button v-if="recentOverflow" class="recent-arrow" type="text" size="small"
            :aria-label="t('deepResearch.recentScrollRight')" :title="t('deepResearch.recentScrollRight')"
            :disabled="!canScrollRecentRight" aria-controls="recent-stock-list" @click="scrollRecent(1)">
            <template #icon><RightOutlined /></template>
          </a-button>
        </div>
        <span v-else class="search-notice">{{ t('deepResearch.noRecent') }}</span>
      </div>
      <p v-if="notice" class="search-notice" role="status">{{ t(notice) }}</p>
    </section>

    <div v-if="stock" class="research-layout">
      <nav ref="directory" class="directory" :aria-label="t('deepResearch.directory')">
        <RouterLink v-for="item in sections" :key="item"
          :to="{ query: { ...route.query, section: item === 'overview' ? undefined : item } }" custom
          v-slot="{ href, navigate }">
          <a :href="href" :aria-current="section === item ? 'page' : undefined" @click="navigate">
            <component :is="sectionIcons[item]" aria-hidden="true" />
            {{ sectionTitle(item) }}
          </a>
        </RouterLink>
      </nav>
      <section class="research-panel" :aria-labelledby="'research-section-title'">
        <header class="section-heading">
          <div>
            <div class="instrument"><strong>{{ stock.stockName }}</strong><span>{{ stock.stockCode }}</span></div>
            <h2 id="research-section-title">{{ sectionTitle(section) }}</h2>
          </div>
          <AskChatButton :draft="{ question: t('chat.prompts.research', { stock: stock.stockName + ' (' + code + ')', section: sectionTitle(section), metric: t('chat.panels.' + chatMetric) }) }" />
        </header>
        <div ref="sectionBody" class="workspace-viewport-scroll" role="region"
          aria-labelledby="research-section-title" tabindex="0">
          <FinancialAnalysis v-if="section === 'financialAnalysis' || section === 'ai'" :key="section + code" :stock-code="code" :full="section === 'ai'" />
          <ResearchFinancialBreakdown v-else-if="section === 'cashFlows' || section === 'assetStructure'"
            :key="section + code" :mode="section === 'cashFlows' ? 'cash' : 'assets'" :code="code" />
          <component v-else :is="panelBySection[section]" :key="section + code" :code="code" />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import AskChatButton from '../components/AskChatButton.vue'
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  ApartmentOutlined, BankOutlined, BarChartOutlined, CalendarOutlined, FileTextOutlined, OrderedListOutlined, PieChartOutlined,
  DollarOutlined, FundOutlined, LeftOutlined, LineChartOutlined, RadarChartOutlined, RightOutlined, RiseOutlined, RobotOutlined, SearchOutlined, StockOutlined, TeamOutlined, WalletOutlined,
} from '@ant-design/icons-vue'
import type { ResearchStock } from '../../shared/research'
import { searchResearchStocks } from '../api'
import FinancialAnalysis from '../components/FinancialAnalysis.vue'
import ResearchOverview from '../components/ResearchOverview.vue'
import ResearchExecutives from '../components/ResearchExecutives.vue'
import ResearchHolders from '../components/ResearchHolders.vue'
import ResearchShareholderAnalysis from '../components/ResearchShareholderAnalysis.vue'
import ResearchEvents from '../components/ResearchEvents.vue'
import ResearchValuation from '../components/ResearchValuation.vue'
import ResearchFinancials from '../components/ResearchFinancials.vue'
import ResearchGrowth from '../components/ResearchGrowth.vue'
import ResearchInstitutions from '../components/ResearchInstitutions.vue'
import ResearchFinancialBreakdown from '../components/ResearchFinancialBreakdown.vue'
import ResearchScoring from '../components/ResearchScoring.vue'
import ResearchDividends from '../components/ResearchDividends.vue'
import ResearchFunding from '../components/ResearchFunding.vue'
import ResearchProfitability from '../components/ResearchProfitability.vue'
import ResearchBusinessComposition from '../components/ResearchBusinessComposition.vue'
import ResearchIndustryPosition from '../components/ResearchIndustryPosition.vue'
import ResearchExpenses from '../components/ResearchExpenses.vue'

const { t } = useI18n()
const route = useRoute()
const sectionIcons = {
  overview: BankOutlined, businessComposition: PieChartOutlined, industryPosition: BarChartOutlined,
  executives: TeamOutlined, shareholders: ApartmentOutlined,
  topFreeShareholders: OrderedListOutlined, events: CalendarOutlined,
  institutionReports: StockOutlined, scoring: RadarChartOutlined, valuation: LineChartOutlined,
  dividendAbility: DollarOutlined, dividendFundingRatio: FundOutlined,
  dashboard: BarChartOutlined, growth: RiseOutlined, profitability: LineChartOutlined, expenses: BarChartOutlined,
  cashFlows: WalletOutlined, assetStructure: ApartmentOutlined,
  financialAnalysis: FileTextOutlined, ai: RobotOutlined,
}
const sections = Object.keys(sectionIcons) as (keyof typeof sectionIcons)[]
const sectionTitle = (item: keyof typeof sectionIcons) => t('deepResearch.' + (item === 'topFreeShareholders' ? 'shareholderAnalysis' : item))
const section = computed(() => sections.find((item) => item === route.query.section) ?? 'overview')
const chatMetric = computed(() => ({ overview: 'quote', valuation: 'valuation', scoring: 'quote' }[section.value] ?? 'financial'))
const panelBySection = {
  overview: ResearchOverview, businessComposition: ResearchBusinessComposition, industryPosition: ResearchIndustryPosition,
  executives: ResearchExecutives, shareholders: ResearchHolders,
  topFreeShareholders: ResearchShareholderAnalysis,
  events: ResearchEvents, institutionReports: ResearchInstitutions, scoring: ResearchScoring,
  valuation: ResearchValuation, dividendAbility: ResearchDividends, dividendFundingRatio: ResearchFunding,
  dashboard: ResearchFinancials, growth: ResearchGrowth, profitability: ResearchProfitability, expenses: ResearchExpenses,
}
const storageKey = 'metrix:deep-research:recent'
const recent = ref(readRecent())
const recentStrip = ref<HTMLDivElement>()
const recentList = ref<HTMLDivElement>()
const recentTrack = ref<HTMLDivElement>()
const recentOverflow = ref(false)
const recentPageStarts = ref([0])
const recentPageMargins = ref<Record<number, number>>({})
const canScrollRecentLeft = ref(false)
const canScrollRecentRight = ref(false)
let recentScrollTarget: number | undefined
watch([recentStrip, recentList, recentTrack], ([strip, list, track], _, onCleanup) => {
  if (!strip || !list || !track) return
  updateRecentPages()
  if (typeof ResizeObserver === 'undefined') return
  const observer = new ResizeObserver(updateRecentPages)
  observer.observe(strip)
  observer.observe(list)
  observer.observe(track)
  onCleanup(() => observer.disconnect())
}, { flush: 'post' })
watch(recent, () => {
  recentList.value?.scrollTo(0, 0)
  updateRecentPages()
}, { flush: 'post' })
const stock = ref<ResearchStock>()
const code = computed(() => stock.value?.stockCode ?? '')
const sectionBody = ref<HTMLDivElement>()
const directory = ref<HTMLElement>()
watch([directory,section],()=>directory.value?.querySelector('[aria-current="page"]')?.scrollIntoView({block:'nearest',inline:'nearest'}),{flush:'post'})
watch([section, code], () => sectionBody.value?.scrollTo(0, 0), { flush: 'post' })
const query = ref('')
const searchInput = ref<{ focus(): void }>()
const suggestionsOpen = ref(false)
const inputFocused = ref(false)
const options = ref<{ value: string; label: string; stock: ResearchStock }[]>([])
const searching = ref(false)
const notice = ref('')
let timer: ReturnType<typeof setTimeout> | undefined
let request: AbortController | undefined

function readRecent(): ResearchStock[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(storageKey) ?? '[]')
    if (!Array.isArray(list)) return []
    return list.filter((item) => item && /^\d{6}\.(SH|SZ|BJ)$/.test(item.stockCode)
      && typeof item.stockName === 'string').slice(0, 20)
  } catch {
    return []
  }
}

function updateRecentPages() {
  const strip = recentStrip.value
  const list = recentList.value
  const track = recentTrack.value
  if (!strip || !list || !track) return
  const pageWidth = list.getBoundingClientRect().width
  if (pageWidth <= 0) return
  const gap = parseFloat(getComputedStyle(track).columnGap)
  const widths = Array.from(track.children, (item) => item.getBoundingClientRect().width)
  const naturalWidth = widths.reduce((total, width) => total + width, 0) + gap * Math.max(0, widths.length - 1)
  recentOverflow.value = naturalWidth > strip.getBoundingClientRect().width

  const starts = [0]
  const margins: Record<number, number> = {}
  let usedWidth = 0
  widths.forEach((width, index) => {
    const nextWidth = usedWidth + gap + width
    if (usedWidth && nextWidth > pageWidth) {
      // Keep the next page aligned to the viewport, accounting for the existing flex gap.
      margins[index - 1] = pageWidth - usedWidth - gap
      starts.push(index)
      usedWidth = width
      return
    }
    usedWidth = usedWidth ? nextWidth : width
  })
  // Leave enough trailing space for the final page to align at its start.
  if (starts.length > 1) margins[widths.length - 1] = pageWidth - usedWidth
  recentPageStarts.value = starts
  recentPageMargins.value = margins
  finishRecentScroll()
}

function updateRecentScroll() {
  const list = recentList.value
  if (!list) return
  if (recentScrollTarget !== undefined && Math.abs(list.scrollLeft - recentScrollTarget) <= 1) {
    recentScrollTarget = undefined
  }
  const position = recentScrollTarget ?? list.scrollLeft
  canScrollRecentLeft.value = position > 1
  canScrollRecentRight.value = position + list.clientWidth < list.scrollWidth - 1
}

function finishRecentScroll() {
  recentScrollTarget = undefined
  updateRecentScroll()
}

function scrollRecent(direction: -1 | 1) {
  const list = recentList.value
  if (!list) return
  const pageWidth = list.getBoundingClientRect().width
  const page = Math.round((recentScrollTarget ?? list.scrollLeft) / pageWidth) + direction
  const nextPage = Math.max(0, Math.min(page, recentPageStarts.value.length - 1))
  recentScrollTarget = nextPage * pageWidth
  list.scrollTo({
    left: recentScrollTarget,
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  })
  updateRecentScroll()
}

function cancelSearch() {
  clearTimeout(timer)
  request?.abort()
  searching.value = false
}

function select(item: ResearchStock) {
  cancelSearch()
  suggestionsOpen.value = false
  stock.value = item
  query.value = item.stockName
  options.value = []
  notice.value = ''
  recent.value = [item, ...recent.value.filter((entry) => entry.stockCode !== item.stockCode)].slice(0, 20)
  try {
    localStorage.setItem(storageKey, JSON.stringify(recent.value))
  } catch {
    // Keep the current session's history available.
  }
}

function selectOption(_value: string, option: { stock: ResearchStock }) {
  select(option.stock)
}

async function runSearch(term: string, submitted: boolean) {
  const controller = new AbortController()
  request = controller
  searching.value = true
  try {
    const { data } = await searchResearchStocks(term, controller.signal)
    if (controller.signal.aborted) return
    options.value = data.map((item) => ({
      value: item.stockCode, label: `${item.stockName} · ${item.stockCode}`, stock: item,
    }))
    const upper = term.toUpperCase()
    const exact = data.filter((item) => item.stockCode === upper || item.stockCode.slice(0, 6) === upper || item.stockName === term)
    const match = exact.length === 1 ? exact[0] : data.length === 1 ? data[0] : undefined
    if (submitted && match) return select(match)
    if (!data.length) {
      notice.value = 'deepResearch.noMatches'
      return
    }
    if (submitted) {
      notice.value = 'deepResearch.chooseMatch'
      searchInput.value?.focus()
    }
    suggestionsOpen.value = submitted || inputFocused.value
  } catch {
    if (!controller.signal.aborted) notice.value = 'deepResearch.searchFailed'
  } finally {
    if (!controller.signal.aborted) searching.value = false
  }
}

function search(value: string) {
  cancelSearch()
  options.value = []
  suggestionsOpen.value = false
  notice.value = ''
  if (value?.trim()) timer = setTimeout(() => runSearch(value.trim(), false), 220)
}

function submit() {
  const term = query.value.trim()
  if (!term) return
  cancelSearch()
  if (stock.value && [stock.value.stockName, code.value].includes(term)) return
  const recentStock = recent.value.find((item) => item.stockCode === term.toUpperCase())
  if (recentStock) return select(recentStock)
  notice.value = ''
  void runSearch(term, true)
}

watch(() => route.query.stock, (value) => {
  if (typeof value !== 'string' || !value.trim()) return
  query.value = value.trim()
  submit()
}, { immediate: true })
onUnmounted(cancelSearch)
</script>

<style scoped>
.research-page { grid-template-rows: auto auto minmax(0, 1fr); gap: var(--workspace-gap); }
.research-search, .research-panel, .directory {
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  box-shadow: var(--workspace-shadow);
}
.research-search { display: grid; grid-template-columns: minmax(0, 22rem) minmax(0, 1fr); align-items: center; gap: 6px 12px; padding: 8px var(--workspace-panel-padding); }
.search-form { display: flex; gap: 6px; align-items: stretch; min-width: 0; }
.search-form :deep(.ant-select) { flex: 1; min-width: 0; }
.recent { display: flex; min-width: 0; align-items: center; gap: 8px; border-inline-start: 1px solid var(--workspace-line); padding-inline-start: 12px; }
.recent h2 { flex: none; margin: 0; font-size: .875rem; font-weight: 600; color: var(--workspace-muted); }
.section-heading h2 { margin: 0; font-size: 1rem; }
.recent-strip { display: flex; flex: 1; min-width: 0; align-items: center; gap: 4px; }
.recent-arrow { flex: none; }
.recent-list { flex: 1; min-width: 0; container-type: inline-size; overflow-x: auto; scrollbar-width: none; scroll-snap-type: x mandatory; }
.recent-list::-webkit-scrollbar { display: none; }
.recent-track { display: flex; width: max-content; gap: 4px; }
.recent-list:focus-visible, .recent-list button:focus-visible { outline-offset: -2px; }
.recent-list button { display: flex; flex: none; max-width: 100cqi; align-items: baseline; gap: 4px; padding: 2px 7px; border: 1px solid var(--workspace-line); border-radius: 6px; background: var(--workspace-raised); color: var(--workspace-ink); font: inherit; font-size: .8125rem; line-height: 20px; white-space: nowrap; cursor: pointer; }
.recent-list button.recent-page-start { scroll-snap-align: start; }
.recent-list strong { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.recent-list button[aria-pressed=true], .recent-list button:hover { border-color: var(--workspace-accent); }
.recent-list span { flex: none; color: var(--workspace-muted); font-size: .75rem; }
.instrument span, .search-notice { color: var(--workspace-muted); font-size: .85rem; }
.search-notice { display: block; margin: 0; }
.research-search > .search-notice { grid-column: 1 / -1; }
.research-layout { display: grid; grid-template-columns: minmax(17rem, max-content) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); min-height: 0; gap: 16px; }
.directory { align-self: start; max-height: 100%; min-height: 0; display: grid; gap: 4px; padding: 7px; overflow-y: auto; scrollbar-width: thin; scrollbar-gutter: stable; }
.directory a { display: flex; gap: 9px; align-items: center; min-height: 40px; padding: 6px 9px; border-radius: 6px; color: var(--workspace-muted); font-weight: 600; text-decoration: none; white-space: nowrap; }
.directory :deep(.anticon) { flex: none; }
.directory a[aria-current=page], .directory a:hover { background: var(--workspace-raised); color: var(--workspace-accent); }
.research-panel { display: grid; grid-template-rows: auto minmax(0, 1fr); min-width: 0; min-height: 0; }
.section-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; border-bottom: 1px solid var(--workspace-line); padding: 10px clamp(12px, 2vw, 25px); }
.research-panel .workspace-viewport-scroll { padding: clamp(12px, 2vw, 25px); }
.instrument { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 3px; }
.instrument strong { font-size: 1.5rem; }
@media (max-width: 48rem) {
  .research-search { grid-template-columns: minmax(0, 1fr); }
  .recent { border-inline-start: 0; padding-inline-start: 0; }
  .research-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); gap: 10px; }
  .directory { display: flex; overflow: auto hidden; scrollbar-gutter: auto; }
  .directory a { flex: none; }
  .search-form :deep(.ant-select-selection-placeholder) { font-size: 13px; }
}
</style>
