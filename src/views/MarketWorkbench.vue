<template>
  <main class="market-workbench workspace-viewport-page">
    <header class="workspace-page-header workbench-header">
      <div>
        <h1 class="workspace-title">{{ $t('marketWorkbench.title') }}</h1>
        <p>{{ $t('marketWorkbench.eyebrow') }}</p>
      </div>
      <a-auto-complete
        v-model:value="query"
        class="instrument-search"
        :options="stockOptions"
        :placeholder="$t('marketWorkbench.searchPlaceholder')"
        @search="searchStocksDebounced"
        @select="loadOverview"
      >
        <a-input-search size="large" :loading="loading" :aria-label="$t('marketWorkbench.searchPlaceholder')" @search="loadOverview(query)" />
      </a-auto-complete>
    </header>
    <div class="workspace-viewport-scroll viewport-body" role="region" :aria-label="$t('marketWorkbench.title')" tabindex="0">
      <section v-if="recentSearches.length" class="recent-searches" :aria-label="$t('marketWorkbench.recentSearches')">
        <span>{{ $t('marketWorkbench.recentSearches') }}</span>
        <button v-for="stock in recentSearches" :key="stock.thscode" type="button" @click="loadOverview(stock.thscode)">{{ stock.name }} · {{ stock.thscode }}</button>
      </section>

      <section v-if="overview" class="quote-overview" :aria-label="$t('marketWorkbench.quoteOverview')">
        <div class="instrument-identity">
          <h2 :title="overview.instrument.name">{{ overview.instrument.name }}</h2><span>{{ overview.instrument.thscode }}</span>
          <WatchlistAdd :watched="watchedCodes.has(overview.instrument.thscode)" @saved="markWatched" :stock-code="overview.instrument.thscode" :stock-name="overview.instrument.name" />
          <AskChatButton compact :draft="{ question: t('chat.prompts.market', { stock: overview.instrument.name + ' (' + overview.instrument.thscode + ')', days: rangeCount }) }" />
          <small>{{ overview.dataTime || $t('marketWorkbench.timeUnavailable') }}</small>
        </div>
        <div class="latest-price"><span>{{ $t('marketWorkbench.latestPrice') }}</span><strong>{{ formatPrice(overview.quote.lastPrice) }}</strong><em :class="changeClass(overview.quote.changePct)">{{ signedPercent(overview.quote.changePct) }}</em></div>
        <div class="metric-item"><span>{{ $t('marketWorkbench.yearReturn') }}</span><strong :class="changeClass(overview.metrics.yearReturn)">{{ signedPercent(overview.metrics.yearReturn) }}</strong></div>
        <div class="metric-item"><span>{{ $t('marketWorkbench.averageAmount') }}</span><strong>{{ formatAmount(overview.metrics.averageAmount20) }}</strong></div>
        <div class="metric-item drawdown-metrics">
          <span :title="$t('marketWorkbench.drawdownHint')">{{ $t('marketWorkbench.maxDrawdown') }}</span>
          <div class="drawdown-grid">
            <div v-for="window in windows" :key="window.key" class="drawdown-period">
              <span>{{ $t(`marketWorkbench.drawdown${window.key}`) }}</span>
              <strong :class="{negative: overview.metrics[`maxDrawdown${window.key}`] < 0}">{{ formatPercent(overview.metrics[`maxDrawdown${window.key}`]) }}</strong>
            </div>
          </div>
        </div>
        <MarketWorkbenchValuation :thscode="overview.instrument.thscode" :industry="overview.instrument.industry" />
      </section>

      <section class="workbench-layout">
        <section class="workbench-primary">
          <section v-if="error" class="workbench-error" role="alert"><ExclamationCircleOutlined /><div><strong>{{ $t('marketWorkbench.loadFailed') }}</strong><span>{{ error }}</span></div></section>
          <section v-else-if="loading && !overview" class="workbench-loading"><a-skeleton active :paragraph="{rows: 9}" /></section>
          <section v-else-if="!overview" class="workbench-empty"><FundOutlined /><h2>{{ $t('marketWorkbench.emptyTitle') }}</h2><p>{{ $t('marketWorkbench.emptyDescription') }}</p></section>
          <article v-else class="chart-card">
            <div class="card-heading"><div><h2>{{ $t(chartMode === 'intraday' ? 'marketWorkbench.intraday' : 'marketWorkbench.priceTrend') }}</h2><small>{{ $t(chartMode === 'intraday' ? 'marketWorkbench.intradayHint' : 'marketWorkbench.chartHint') }}</small></div><div class="range-tabs" role="group" :aria-label="$t('marketWorkbench.range')"><button type="button" :aria-pressed="chartMode === 'intraday'" @click="chartMode = 'intraday'">{{ $t('marketWorkbench.intraday') }}</button><button v-for="window in windows" :key="window.key" type="button" :aria-pressed="chartMode === 'daily' && selectedWindow === window.key" @click="selectWindow(window)">{{ window.label }}</button></div></div>
            <IntradayChart v-if="chartMode === 'intraday'" :thscode="overview.instrument.thscode" />
            <DailyCandlestickChart
              v-else
              v-model:range-start="rangeStart"
              :bars="bars"
              :range-count="rangeCount"
              :latest-averages="overview.metrics"
              :label="$t('marketWorkbench.chartKeyboardHint')"
              zoomable
              @zoom="zoomChart"
            />
          </article>
          <section v-if="overview" class="data-card" aria-labelledby="recent-data-heading">
            <div class="card-heading">
              <div><h2 id="recent-data-heading">{{ $t('marketWorkbench.recentData') }}</h2><small>{{ $t('marketWorkbench.recentDataHint') }}</small></div>
              <span>{{ $t('marketWorkbench.adjustment') }} · {{ overview.adjustment }}</span>
            </div>
            <div class="data-table-wrap" tabindex="0" role="region" aria-labelledby="recent-data-heading">
              <table>
                <thead>
                  <tr>
                    <th>{{ $t('marketWorkbench.date') }}</th>
                    <th>{{ $t('marketWorkbench.open') }}</th>
                    <th>{{ $t('marketWorkbench.high') }}</th>
                    <th>{{ $t('marketWorkbench.low') }}</th>
                    <th>{{ $t('marketWorkbench.close') }}</th>
                    <th>{{ $t('marketWorkbench.change') }}</th>
                    <th>{{ $t('marketWorkbench.amount') }}</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-for="bar in recentBars" :key="bar.timestamp">
                    <td>{{ bar.date }}</td>
                    <td>{{ formatPrice(bar.open) }}</td>
                    <td>{{ formatPrice(bar.high) }}</td>
                    <td>{{ formatPrice(bar.low) }}</td>
                    <td>{{ formatPrice(bar.close) }}</td>
                    <td :class="changeClass(bar.changePct)">{{ signedPercent(bar.changePct) }}</td>
                    <td>{{ formatAmount(bar.amount) }}</td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>
        </section>
        <aside class="anomaly-column">
          <section class="holding-strip" aria-labelledby="holdings-heading">
            <h2 id="holdings-heading">{{ $t('marketWorkbench.holdings') }}</h2>
            <div v-if="displayedHoldings.length" class="holding-list">
              <button v-for="holding in displayedHoldings" :key="holding.stockCode" type="button" class="holding-chip" :aria-pressed="overview?.instrument.thscode === holding.stockCode" @click="loadOverview(holding.stockCode)">
                <span :title="holding.stockName">{{ holding.stockName }}</span>
                <small>{{ holding.stockCode }}</small>
                <strong :class="changeClass(holding.profitLossPercent)">{{ signedPercent(holding.profitLossPercent) }}</strong>
              </button>
            </div>
            <span v-else class="holding-empty">{{ $t('marketWorkbench.noHoldings') }}</span>
          </section>
          <article v-if="overview" class="structure-card"><div class="card-heading"><div><h2>{{ $t('marketWorkbench.tradeStructure') }}</h2><small>{{ $t('marketWorkbench.tradeStructureHint') }}</small></div></div><dl><div><dt>{{ $t('marketWorkbench.open') }}</dt><dd>{{ formatPrice(overview.quote.open) }}</dd></div><div><dt>{{ $t('marketWorkbench.high') }}</dt><dd>{{ formatPrice(overview.quote.high) }}</dd></div><div><dt>{{ $t('marketWorkbench.low') }}</dt><dd>{{ formatPrice(overview.quote.low) }}</dd></div><div><dt>{{ $t('marketWorkbench.prevClose') }}</dt><dd>{{ formatPrice(overview.quote.prevClose) }}</dd></div><div><dt>{{ $t('marketWorkbench.volume') }}</dt><dd>{{ formatVolume(overview.quote.volume) }}</dd></div><div><dt>{{ $t('marketWorkbench.amount') }}</dt><dd>{{ formatAmount(overview.quote.amount) }}</dd></div><div><dt>{{ $t('marketWorkbench.amplitude') }}</dt><dd>{{ formatPercent(overview.quote.amplitude) }}</dd></div><div><dt>{{ $t('marketWorkbench.changeAmount') }}</dt><dd :class="changeClass(overview.quote.changeAmount)">{{ signedNumber(overview.quote.changeAmount) }}</dd></div></dl></article>
          <section v-if="displayedHoldings.length" class="anomaly-card" aria-labelledby="anomaly-heading">
            <div class="anomaly-heading"><div><h2 id="anomaly-heading">{{ $t('marketWorkbench.anomalyTitle') }}</h2><small>{{ anomalyDataTime || $t('marketWorkbench.anomalyHint') }}</small></div></div>
            <div v-if="anomalyLoading" class="anomaly-state">{{ $t('marketWorkbench.anomalyLoading') }}</div>
            <div v-else-if="anomalyError" class="anomaly-state anomaly-error">{{ anomalyError }}</div>
            <div v-else-if="anomalies.length" class="anomaly-list">
              <button v-for="anomaly in anomalies" :key="`${anomaly.thscode}-${anomaly.tag_name}-${anomaly.analysis_content}`" type="button" class="anomaly-item" @click="loadOverview(anomaly.thscode)">
                <span><strong>{{ anomaly.stock_name || anomaly.thscode }}</strong><small>{{ anomaly.thscode }}</small></span>
                <p>{{ anomaly.analysis_content || anomaly.tag_name }}</p>
                <em v-if="anomalyKeywords(anomaly)">{{ anomalyKeywords(anomaly) }}</em>
              </button>
            </div>
            <div v-else class="anomaly-state">{{ $t('marketWorkbench.noAnomalies') }}</div>
          </section>
        </aside>
      </section>

      <footer v-if="overview" class="data-disclaimer"><span>{{ $t('marketWorkbench.code') }} {{ overview.instrument.thscode }}</span><span>{{ $t('marketWorkbench.source') }} {{ overview.source }}</span><span>{{ $t('marketWorkbench.adjustment') }} {{ overview.adjustment }}</span><span>{{ $t('marketWorkbench.disclaimer') }}</span></footer>
    </div>
  </main>
</template>

<script setup lang="ts">
import { useWatchedStocks } from '../composables/useWatchedStocks'
import WatchlistAdd from '../components/WatchlistAdd.vue'
import AskChatButton from '../components/AskChatButton.vue'
import {computed, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {useRoute} from 'vue-router'
import {ExclamationCircleOutlined, FundOutlined} from '@ant-design/icons-vue'
import {getMarketWorkbenchAnomalies, getMarketWorkbenchHoldings, getMarketWorkbenchOverview, searchStocks} from '../api'

import DailyCandlestickChart from '../components/DailyCandlestickChart.vue'
import IntradayChart from '../components/IntradayChart.vue'
import {changeClass, formatPercent, formatPrice, formatQuoteAmount, signedPercent, withDailyChanges} from '../composables/dailyCandles'
import MarketWorkbenchValuation from '../components/MarketWorkbenchValuation.vue'

const { watchedCodes, markWatched } = useWatchedStocks()
const {t} = useI18n()
const route = useRoute()
const RECENT_SEARCHES_STORAGE_KEY = 'metrix:market-workbench:recent-searches'
const MAX_RECENT_SEARCHES = 8
const chartMode = ref('daily')
const query = ref('')
const overview = ref(null)
const holdingSnapshot = ref([])
const recentSearches = ref(readRecentSearches())
const anomalies = ref([])
const anomalyDataTime = ref('')
const anomalyError = ref('')
const anomalyLoading = ref(false)
const error = ref('')
const loading = ref(false)
const stockOptions = ref([])
const selectedWindow = ref('1Y')
const rangeStart = ref(0)
let searchTimer
let overviewRequest
const windows = computed(() => [{key: '1M', label: t('marketWorkbench.oneMonth'), count: 21}, {key: '3M', label: t('marketWorkbench.threeMonths'), count: 63}, {key: '6M', label: t('marketWorkbench.sixMonths'), count: 126}, {key: '1Y', label: t('marketWorkbench.oneYear'), count: 252}])
const bars = computed(() => withDailyChanges(overview.value?.bars || []))
const displayedHoldings = computed(() => (overview.value?.holdings || holdingSnapshot.value).slice(0, 8))
const rangeCount = computed(() => windows.value.find(window => window.key === selectedWindow.value)?.count || 252)
const visibleBars = computed(() => bars.value.slice(rangeStart.value, Math.min(bars.value.length, rangeStart.value + rangeCount.value)))
const recentBars = computed(() => visibleBars.value.slice(-60).reverse())

const selectWindow = (window, mode = 'daily') => { chartMode.value = mode; selectedWindow.value = window.key; rangeStart.value = Math.max(0, bars.value.length - window.count) }
const searchStocksDebounced = value => { clearTimeout(searchTimer); if (!value?.trim()) { stockOptions.value = []; return } searchTimer = setTimeout(async () => { try { const response = await searchStocks(value); stockOptions.value = (response.data || []).map(stock => ({value: stock.stockCode, label: `${stock.stockName} · ${stock.stockCode}`})) } catch { stockOptions.value = [] } }, 180) }

async function resolveStockCode(value, signal) {
  if (/^[0-9]{6}\.(SH|SZ|BJ)$/.test(value)) return value
  const response = await searchStocks(value, signal)
  const candidates = response.data || []
  const match = candidates.find(stock => stock.stockName === value) || candidates[0]
  if (!match) throw new Error(t('marketWorkbench.notFound'))
  return match.stockCode
}

async function loadOverview(value) {
  const input = String(value || query.value).trim().toUpperCase()
  if (!input) return

  overviewRequest?.abort()
  const request = new AbortController()
  overviewRequest = request
  query.value = input
  loading.value = true
  error.value = ''
  try {
    const thscode = await resolveStockCode(input, request.signal)
    if (request.signal.aborted) return
    query.value = thscode
    const response = await getMarketWorkbenchOverview(thscode, request.signal)
    if (request.signal.aborted) return
    overview.value = response.data
    saveRecentSearch(response.data.instrument)
    selectWindow(windows.value.at(-1), chartMode.value)
  } catch (requestError) {
    if (request.signal.aborted) return
    overview.value = null
    error.value = requestError.message || t('marketWorkbench.loadFailed')
  } finally {
    if (!request.signal.aborted) loading.value = false
  }
}
const anomalyKeywords = anomaly => Array.isArray(anomaly.keyword_list) ? anomaly.keyword_list.join(' · ') : ''
const loadAnomalies = async () => { anomalyLoading.value = true; anomalyError.value = ''; try { const response = await getMarketWorkbenchAnomalies(); anomalies.value = response.data?.items || []; anomalyDataTime.value = response.data?.dataTime || '' } catch (requestError) { anomalies.value = []; anomalyError.value = requestError.message || t('marketWorkbench.anomalyLoadFailed') } finally { anomalyLoading.value = false } }
const signedNumber = value => value == null ? '—' : `${Number(value) >= 0 ? '+' : ''}${Number(value).toFixed(2)}`
const formatAmount = value => formatQuoteAmount(value, t('marketWorkbench.hundredMillion'))
const formatVolume = value => value == null ? '—' : `${(Number(value) / 10000).toFixed(2)}${t('marketWorkbench.tenThousandShares')}`
const zoomChart = direction => {
  const candidates = windows.value
  const current = candidates.findIndex(window => window.key === selectedWindow.value)
  const next = Math.max(0, Math.min(candidates.length - 1, current + direction))
  selectWindow(candidates[next])
}
onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  overviewRequest?.abort()
})
const loadHoldings = async () => {
  try {
    const response = await getMarketWorkbenchHoldings()
    holdingSnapshot.value = (response.data || []).slice(0, 8)
  } catch {
    holdingSnapshot.value = []
  }
}
onMounted(loadHoldings)
watch(() => displayedHoldings.value.length > 0, hasHoldings => {
  if (hasHoldings) loadAnomalies()
})
watch(() => route.query.stock, stock => {
  if (typeof stock === 'string' && stock.trim()) loadOverview(stock)
}, {immediate: true})

function readRecentSearches() { try { const items = JSON.parse(localStorage.getItem(RECENT_SEARCHES_STORAGE_KEY) || '[]'); return Array.isArray(items) ? items.filter(item => item?.thscode && item?.name).slice(0, MAX_RECENT_SEARCHES) : [] } catch { return [] } }
function saveRecentSearch(instrument) { if (!instrument?.thscode || !instrument?.name) return; const next = [{thscode: instrument.thscode, name: instrument.name}, ...recentSearches.value.filter(item => item.thscode !== instrument.thscode)].slice(0, MAX_RECENT_SEARCHES); recentSearches.value = next; try { localStorage.setItem(RECENT_SEARCHES_STORAGE_KEY, JSON.stringify(next)) } catch { /* 浏览器禁用本地存储时仅保留当前会话内容 */ } }
</script>

<style scoped>
.viewport-body { display: grid; align-content: start; gap: var(--workspace-gap); }

.market-workbench {
  display: grid;
  gap: var(--workspace-gap);
  color: var(--workspace-ink);
  container-type: inline-size;
}

.workbench-header { margin-bottom: 0; }
.instrument-search { width: min(100%, 460px); }
.instrument-search :deep(.ant-input-group > .ant-input),
.instrument-search :deep(.ant-input-affix-wrapper),
.instrument-search :deep(.ant-input-search-button) { height: 40px; }
.instrument-search :deep(.ant-input-search-button) { display: inline-flex; align-items: center; justify-content: center; }

.holding-strip h2, .card-heading h2, .anomaly-heading h2 {
  margin: 0;
  font-size: 15px;
  font-weight: 670;
  line-height: 1.35;
}

.quote-overview {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 6px;
  margin: 0;
}

.quote-overview > *, .workbench-primary > *, .anomaly-column > * {
  min-width: 0;
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  box-shadow: var(--workspace-shadow);
}

.metric-item > span, .latest-price > span { color: var(--workspace-muted); font-size: 12px; }
.quote-overview strong, .holding-chip strong, .structure-card dd, .data-card table { font-variant-numeric: tabular-nums; }

.recent-searches { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 12px; color: var(--workspace-muted); }
.recent-searches button {
  padding: 4px 8px;
  color: var(--workspace-accent);
  background: var(--workspace-soft-accent);
  border: 1px solid transparent;
  border-radius: var(--workspace-control-radius);
  cursor: pointer;
  font: inherit;
}

.recent-searches button:hover { border-color: var(--workspace-accent); }

.quote-overview > * { display: grid; align-content: center; gap: 3px; padding: 8px var(--workspace-panel-padding); }
.quote-overview .drawdown-metrics { grid-column: span 1; }
.quote-overview > .valuation-card { grid-column: span 3; }
.quote-overview .latest-price { background: var(--workspace-soft-accent); }
.instrument-identity h2 { margin: 0; font-size: 1rem; }
.instrument-identity span, .instrument-identity small { color: var(--workspace-muted); font-size: .72rem; white-space: nowrap; }
.quote-overview strong { font-size: 1rem; line-height: 1.2; letter-spacing: -.025em; }
.instrument-identity h2, .quote-overview strong, .metric-item > span, .holding-chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.quote-overview .latest-price strong { font-size: clamp(1.15rem, 2vw, 1.5rem); }
.latest-price em { font-size: 13px; font-weight: 680; font-style: normal; }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }
.drawdown-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 7px; }
.drawdown-period { display: grid; gap: 1px; min-width: 0; }
.drawdown-period span { color: var(--workspace-muted); font-size: 11px; }
.quote-overview .drawdown-period strong { font-size: .85rem; }

.workbench-layout { display: grid; grid-template-columns: minmax(0, 2fr) minmax(300px, .8fr); gap: var(--workspace-gap); align-items: start; }
.workbench-primary, .anomaly-column { display: grid; grid-template-columns: minmax(0, 1fr); min-width: 0; gap: var(--workspace-gap); }
.chart-card, .structure-card, .data-card, .holding-strip, .anomaly-card, .workbench-loading { padding: var(--workspace-panel-padding); }
.card-heading, .anomaly-heading { display: flex; align-items: start; justify-content: space-between; flex-wrap: wrap; gap: 5px 8px; padding-bottom: 6px; border-bottom: 1px solid var(--workspace-line); }
.card-heading small, .card-heading > span, .anomaly-heading small { display: block; margin-top: 2px; color: var(--workspace-muted); font-size: .72rem; }
.holding-empty, .anomaly-state { display: block; padding-block: 6px 0; color: var(--workspace-muted); font-size: 13px; }
.holding-strip h2 { padding-bottom: 6px; border-bottom: 1px solid var(--workspace-line); }
.holding-chip, .anomaly-item {
  width: 100%;
  padding: 6px;
  color: var(--workspace-ink);
  background: transparent;
  border: 0;
  cursor: pointer;
  text-align: left;
  font: inherit;
}

.holding-chip + .holding-chip, .anomaly-item + .anomaly-item { border-top: 1px solid var(--workspace-line); }
.holding-chip:hover, .holding-chip[aria-pressed='true'], .anomaly-item:hover {
  background: var(--workspace-soft-accent);
  border-radius: var(--workspace-control-radius);
}

.holding-chip { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(4.5em, auto); align-items: baseline; gap: 6px; }
.holding-chip span { font-size: 13px; font-weight: 630; }
.holding-chip small { color: var(--workspace-muted); font-size: 11px; white-space: nowrap; }
.holding-chip strong { justify-self: end; font-size: 13px; white-space: nowrap; }
.anomaly-list { max-height: none; overflow-y: visible; }
.anomaly-item { display: grid; gap: 5px; font-size: 13px; overflow-wrap: anywhere; }
.anomaly-item span { display: flex; align-items: baseline; flex-wrap: wrap; gap: 3px 8px; }
.anomaly-item small, .anomaly-item em { color: var(--workspace-muted); font-size: 11px; font-style: normal; }
.anomaly-item p { overflow: visible; text-overflow: clip; white-space: normal; }
.anomaly-item p { margin: 0; color: var(--workspace-muted); line-height: 1.55; }
.anomaly-item em { color: var(--workspace-accent); }
.anomaly-error { color: var(--theme-red); }
.workbench-error { display: flex; align-items: start; gap: 10px; padding: 18px; color: var(--theme-red); }
.workbench-error span { display: block; margin-top: 4px; color: var(--workspace-muted); overflow-wrap: anywhere; }

.range-tabs { display: flex; flex-wrap: wrap; gap: 3px; padding: 4px; background: var(--workspace-raised); border-radius: var(--workspace-control-radius); }
.range-tabs button { min-height: 30px; padding: 4px 8px; color: var(--workspace-muted); font: inherit; font-size: 12px; white-space: nowrap; background: transparent; border: 0; border-radius: 6px; cursor: pointer; }
.range-tabs button:hover, .range-tabs button[aria-pressed='true'] { color: var(--workspace-accent); background: var(--workspace-soft-accent); }
.range-tabs button[aria-pressed='true'] { font-weight: 680; }

.structure-card dl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 5px; margin: 6px 0 0; }
.structure-card dl div { min-width: 0; padding: 5px 7px; border-radius: 7px; background: var(--workspace-raised); }
.structure-card dt { color: var(--workspace-muted); font-size: 11px; }
.structure-card dd { margin: 3px 0 0; font-size: 13px; font-weight: 640; white-space: nowrap; }

.data-table-wrap { max-height: 390px; margin-top: 5px; overflow: auto; }
.data-card table { width: 100%; min-width: 520px; border-spacing: 0; font-size: 13px; }
.data-card th, .data-card td { padding: var(--workspace-table-padding-y) var(--workspace-table-padding-x); border-bottom: 1px solid var(--workspace-line); text-align: right; white-space: nowrap; }
.data-card th { position: sticky; top: 0; color: var(--workspace-muted); background: var(--workspace-raised); font-size: 12px; }
.data-card :is(th, td):first-child { text-align: left; }
.data-card tbody tr:hover { background: var(--workspace-raised); }
.data-disclaimer { display: flex; flex-wrap: wrap; gap: 5px 16px; color: var(--workspace-muted); font-size: 12px; }

.workbench-empty { display: grid; justify-items: center; align-content: center; gap: 4px; min-height: 155px; padding: var(--workspace-panel-padding); text-align: center; }
.workbench-empty :deep(.anticon) { display: grid; place-items: center; width: 32px; height: 32px; color: var(--workspace-accent); background: var(--workspace-soft-accent); border-radius: 11px; font-size: 17px; }
.workbench-empty h2 { margin: 3px 0 0; font-size: 1rem; }
.workbench-empty p { margin: 0; color: var(--workspace-muted); font-size: 13px; }

@container (max-width: 830px) {
  .workbench-layout { grid-template-columns: minmax(0, 1fr); }
  .anomaly-column { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .anomaly-card { grid-column: 1 / -1; }
}

@container (max-width: 640px) {
  .quote-overview { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .quote-overview .drawdown-metrics, .quote-overview > .valuation-card { grid-column: 1 / -1; }
  .quote-overview > * { padding: 7px 9px; }
}

@container (max-width: 540px) {
  .instrument-search { width: 100%; }
  .anomaly-column { grid-template-columns: minmax(0, 1fr); }
}
</style>
