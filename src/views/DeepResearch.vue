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
          :placeholder="t('deepResearch.searchHint')"
          :aria-label="t('deepResearch.searchHint')"
          :maxlength="80"
          size="large"
          allow-clear
          @focus="inputFocused = true"
          @blur="inputFocused = false"
          @search="search"
          @select="selectOption"
          @dropdown-visible-change="suggestionsOpen = $event"
        />
        <a-button type="primary" html-type="submit" size="large" :loading="searching" :disabled="!query.trim()">
          <template #icon><SearchOutlined /></template>{{ t('deepResearch.search') }}
        </a-button>
      </form>
      <p v-if="notice" class="search-notice" role="status">{{ t(notice) }}</p>
      <div class="recent">
        <h2>{{ t('deepResearch.recent') }}</h2>
        <div v-if="recent.length" class="recent-list" role="region" :aria-label="t('deepResearch.recent')" tabindex="0">
          <button v-for="item in recent" :key="item.stockCode" type="button"
            :aria-pressed="stock?.stockCode === item.stockCode" @click="select(item)">
            <strong>{{ item.stockName }}</strong><span>{{ item.stockCode }}</span>
          </button>
        </div>
        <span v-else class="search-notice">{{ t('deepResearch.noRecent') }}</span>
      </div>
    </section>

    <div v-if="stock" class="research-layout">
      <nav class="directory" :aria-label="t('deepResearch.directory')">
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
        </header>
        <div ref="sectionBody" class="workspace-viewport-scroll" role="region"
          aria-labelledby="research-section-title" tabindex="0">
          <div v-if="section === 'ai'" class="start-state">{{ t('deepResearch.aiEmpty') }}</div>
          <FinancialAnalysis v-else-if="section === 'financialAnalysis'" :key="code" :stock-code="code" />
          <ResearchFinancialBreakdown v-else-if="section === 'cashFlows' || section === 'assetStructure'"
            :key="section + code" :mode="section === 'cashFlows' ? 'cash' : 'assets'" :code="code" />
          <component v-else :is="panelBySection[section]" :key="section + code" :code="code" />
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import {
  ApartmentOutlined, BankOutlined, BarChartOutlined, CalendarOutlined, FileTextOutlined, OrderedListOutlined, PieChartOutlined,
  DollarOutlined, FundOutlined, LineChartOutlined, RadarChartOutlined, RiseOutlined, RobotOutlined, SearchOutlined, StockOutlined, TeamOutlined, WalletOutlined,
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
const stock = ref<ResearchStock>()
const code = computed(() => stock.value?.stockCode ?? '')
const sectionBody = ref<HTMLDivElement>()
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

onUnmounted(cancelSearch)
</script>

<style scoped>
.research-page { grid-template-rows: auto auto minmax(0, 1fr); gap: clamp(10px, 1.5vw, 18px); }
.research-search, .research-panel, .directory {
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  box-shadow: var(--workspace-shadow);
}
.research-search { padding: clamp(14px, 2.4vw, 32px); }
.search-form { display: flex; gap: 10px; align-items: stretch; }
.search-form :deep(.ant-select) { flex: 1; min-width: 0; }
.search-form :deep(.ant-select-selector),
.search-form :deep(.ant-select-selection-search-input),
.search-form :deep(.ant-btn) { min-height: 54px; font-size: 16px; }
.search-form :deep(.ant-select-selection-placeholder),
.search-form :deep(.ant-select-selection-item) { line-height: 52px; }
.recent { border-top: 1px solid var(--workspace-line); margin-top: 18px; padding-top: 14px; }
.recent h2, .section-heading h2 { margin: 0; font-size: 1rem; }
.recent-list { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; max-height: min(6.5rem, 18dvh); overflow: auto; scrollbar-width: thin; }
.recent-list:focus-visible { outline-offset: -2px; }
.recent-list button { display: flex; align-items: baseline; gap: 6px; max-width: 100%; padding: 5px 9px; border: 1px solid var(--workspace-line); border-radius: 6px; background: var(--workspace-raised); color: var(--workspace-ink); cursor: pointer; }
.recent-list button[aria-pressed=true], .recent-list button:hover { border-color: var(--workspace-accent); }
.recent-list span, .instrument span, .search-notice { color: var(--workspace-muted); font-size: .85rem; }
.search-notice { display: block; margin: 6px 0 0; }
.research-layout { display: grid; grid-template-columns: minmax(17rem, max-content) minmax(0, 1fr); grid-template-rows: minmax(0, 1fr); min-height: 0; gap: 16px; }
.directory { align-self: start; max-height: 100%; min-height: 0; display: grid; gap: 4px; padding: 7px; overflow-y: auto; scrollbar-width: thin; scrollbar-gutter: stable; }
.directory a { display: flex; gap: 9px; align-items: center; min-height: 40px; padding: 6px 9px; border-radius: 6px; color: var(--workspace-muted); font-weight: 600; text-decoration: none; white-space: nowrap; }
.directory :deep(.anticon) { flex: none; }
.directory a[aria-current=page], .directory a:hover { background: var(--workspace-raised); color: var(--workspace-accent); }
.research-panel { display: grid; grid-template-rows: auto minmax(0, 1fr); min-width: 0; min-height: 0; }
.section-heading { border-bottom: 1px solid var(--workspace-line); padding: 10px clamp(12px, 2vw, 25px); }
.research-panel .workspace-viewport-scroll { padding: clamp(12px, 2vw, 25px); }
.instrument { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; margin-bottom: 3px; }
.instrument strong { font-size: 1.5rem; }
.start-state { display: grid; min-height: 200px; align-content: center; justify-items: center; gap: 10px; color: var(--workspace-muted); text-align: center; }
@media (max-width: 48rem) {
  .research-search { padding: 12px; }
  .recent { margin-top: 10px; padding-top: 8px; }
  .recent-list { max-height: 3.6rem; }
  .research-layout { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); gap: 10px; }
  .directory { display: flex; overflow: auto hidden; scrollbar-gutter: auto; }
  .directory a { flex: none; }
  .search-form :deep(.ant-select-selection-placeholder) { font-size: 13px; }
}
</style>
