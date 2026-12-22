<template>
  <main class="research-desk">
    <section class="market-pulse" :aria-label="$t('homeDesk.marketPulse')">
      <div class="home-layout">
        <header class="pulse-heading">
          <h1 class="workspace-title">{{ $t('homeDesk.marketPulse') }}</h1>
          <span role="status" class="connection-status" :class="marketDashboardConnectionState" :title="$t(`homeDesk.connection${marketDashboardConnectionState}`)">
            <span v-if="showingCachedOverview || showingCachedInsights">{{ $t('homeDesk.cachedSnapshot') }} · </span>
            <span>{{ $t(`homeDesk.connection${marketDashboardConnectionState}`) }}</span>
          </span>
        </header>
        <a-alert v-if="needsMarketConfig" type="info" show-icon>
          <template #message><router-link to="/settings/market-data">{{ $t('rotation.configurationRequired') }}</router-link></template>
        </a-alert>
        <div class="market-main">
          <div class="market-dashboard">
            <div class="overview-grid">
              <article class="pulse-card turnover-card">
                <div class="card-heading turnover-heading">
                  <div class="turnover-meta">
                    <p>{{ $t('homeDesk.marketTurnover') }}</p>
                    <small v-if="marketTurnoverAsOf">{{ $t('homeDesk.asOf', {date: formatTurnoverDate(marketTurnoverAsOf)}) }}</small>
                  </div>
                  <div v-if="marketTurnoverHistory.length" class="turnover-summary">
                    <strong>{{ formatTurnover(marketTurnover?.amount) }}</strong>
                    <small :title="`${$t('homeDesk.turnoverComparedPrevious')}${turnoverDifferenceText}`">{{ $t('homeDesk.turnoverComparedPrevious') }}<span :class="{'positive': marketTurnoverDifference > 0, 'negative': marketTurnoverDifference < 0}">{{ turnoverDifferenceText }}</span></small>
                  </div>
                </div>
                <div v-if="marketTurnoverHistory.length" ref="marketTurnoverChartRef" class="market-turnover-chart" />
                <a-skeleton v-else-if="isLoadingOverview" :paragraph="{rows: 2}" active />
                <p v-else class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
              </article>
              <article class="pulse-card index-card">
                <div class="card-heading"><div><p>{{ $t('homeDesk.marketSnapshot') }}</p></div></div>
                <div v-if="marketIndexList.length" class="quick-index-list">
                  <div v-for="index in marketIndexList" :key="index.symbol" class="index-quote" :class="{'index-quote-up': index.changePct > 0, 'index-quote-down': index.changePct < 0}">
                    <span class="index-quote-name" :title="index.name">{{ index.name }}</span>
                    <strong class="index-quote-value">{{ index.value }}</strong>
                    <em class="index-quote-change"><span aria-hidden="true" class="index-quote-direction" />{{ formatChange(index.changePct) }}</em>
                  </div>
                </div>
                <a-skeleton v-else-if="isLoadingOverview" :paragraph="{rows: 3}" active />
                <p v-else class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
              </article>
              <article class="pulse-card breadth-card">
                <div class="card-heading"><div><p>{{ $t('homeDesk.marketBreadth') }}</p></div></div>
                <div class="breadth-values">
                  <div class="breadth-metric breadth-positive"><span>{{ $t('home.up') }}</span><strong>{{ marketActivity?.up ?? '--' }}</strong></div>
                  <div class="breadth-metric breadth-negative"><span>{{ $t('home.down') }}</span><strong>{{ marketActivity?.down ?? '--' }}</strong></div>
                  <div class="breadth-metric breadth-positive"><span>{{ $t('home.limitUp') }}</span><strong>{{ marketActivity?.limitUp ?? '--' }}</strong></div>
                  <div class="breadth-metric breadth-negative"><span>{{ $t('home.limitDown') }}</span><strong>{{ marketActivity?.limitDown ?? '--' }}</strong></div>
                </div>
                <div class="market-breadth-bar" :aria-label="$t('homeDesk.marketBreadth')"><i class="breadth-up" :style="{width: `${marketUpRatio}%`}" /><i class="breadth-down" :style="{width: `${marketDownRatio}%`}" /></div>
                <small v-if="marketActivity?.stale" class="breadth-cache-note">{{ $t('homeDesk.marketBreadthCached') }}</small>
              </article>
            </div>
            <article class="pulse-card sector-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.industrySectors') }}</p></div><span class="sector-sort-label">{{ $t('homeDesk.industrySortByChange') }}</span></div>
              <div v-if="sectorPulse.length" class="sector-grid" tabindex="0" role="region" :aria-label="$t('homeDesk.industrySectors')">
                <div v-for="sector in sectorPulse" :key="sector.name" :title="`${sector.name} · ${formatChange(sector.changePct)}`" class="sector-tile" :class="{'sector-up': sector.changePct > 0, 'sector-down': sector.changePct < 0}">
                  <strong>{{ sector.name }}</strong>
                  <span class="sector-change">{{ formatChange(sector.changePct) }}</span>
                </div>
              </div>
              <a-skeleton v-else-if="isLoadingInsight('industrySectors')" :paragraph="{rows: 2}" active />
              <p v-else class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
          </div>
          <div class="signals-grid">
            <article class="market-data-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.fundFlow') }}</p><small :title="$t('homeDesk.fundFlowHint')">{{ $t('homeDesk.fundFlowHint') }}</small></div><span>{{ $t('homeDesk.mainNetInflow') }}</span></div>
              <a-skeleton v-if="isLoadingInsight('fundFlow')" :paragraph="{rows: 2}" active />
              <div v-else-if="fundFlowList.length" class="market-data-list"><div v-for="item in pagedFundFlowList" :key="item.code" class="market-data-row"><div :title="`${item.name} · ${item.code}${item.sector ? ` · ${item.sector}` : ''}`"><router-link class="stock-link" :to="stockRoute(item)" :title="item.name">{{ item.name || item.code }}</router-link><small>{{ item.code }}{{ item.sector ? ` · ${item.sector}` : '' }}</small></div><p>{{ $t('homeDesk.latestPrice') }} {{ formatPrice(item.price) }}</p><b :class="item.netAmount >= 0 ? 'positive' : 'negative'">{{ formatAmount(item.netAmount) }}</b></div></div>
              <a-pagination v-if="fundFlowList.length > insightPageSize" v-model:current="fundFlowPage" simple size="small" :page-size="insightPageSize" :total="fundFlowList.length" :show-size-changer="false" />
              <p v-if="!fundFlowList.length && !isLoadingInsight('fundFlow')" class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
            <article class="market-data-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.limitUpPool') }}</p><small :title="$t('homeDesk.limitPoolHint')">{{ $t('homeDesk.limitPoolHint') }}</small></div></div>
              <a-skeleton v-if="isLoadingInsight('limitUp')" :paragraph="{rows: 2}" active />
              <div v-else-if="limitUpPoolList.length" class="market-data-list"><div v-for="item in pagedLimitUpPoolList" :key="item.code" class="market-data-row"><div><router-link class="stock-link" :to="stockRoute(item)" :title="item.name">{{ item.name || item.code }}</router-link><small>{{ item.code }}{{ item.industry ? ` · ${item.industry}` : '' }}</small></div><p :title="item.detail">{{ item.detail || '–' }}</p><b class="positive">{{ formatChange(item.changePct) }}</b></div></div>
              <a-pagination v-if="limitUpPoolList.length > insightPageSize" v-model:current="limitUpPoolPage" simple size="small" :page-size="insightPageSize" :total="limitUpPoolList.length" :show-size-changer="false" />
              <p v-if="!limitUpPoolList.length && !isLoadingInsight('limitUp')" class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
            <article class="market-data-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.strongPool') }}</p><small :title="$t('homeDesk.limitPoolHint')">{{ $t('homeDesk.limitPoolHint') }}</small></div></div>
              <a-skeleton v-if="isLoadingInsight('strong')" :paragraph="{rows: 2}" active />
              <div v-else-if="strongPoolList.length" class="market-data-list"><div v-for="item in pagedStrongPoolList" :key="item.code" class="market-data-row"><div><router-link class="stock-link" :to="stockRoute(item)" :title="item.name">{{ item.name || item.code }}</router-link><small>{{ item.code }}{{ item.industry ? ` · ${item.industry}` : '' }}</small></div><p :title="item.detail">{{ item.detail || '–' }}</p><b :class="item.changePct >= 0 ? 'positive' : 'negative'">{{ formatChange(item.changePct) }}</b></div></div>
              <a-pagination v-if="strongPoolList.length > insightPageSize" v-model:current="strongPoolPage" simple size="small" :page-size="insightPageSize" :total="strongPoolList.length" :show-size-changer="false" />
              <p v-if="!strongPoolList.length && !isLoadingInsight('strong')" class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
            <article class="market-data-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.brokenPool') }}</p><small :title="$t('homeDesk.limitPoolHint')">{{ $t('homeDesk.limitPoolHint') }}</small></div></div>
              <a-skeleton v-if="isLoadingInsight('broken')" :paragraph="{rows: 2}" active />
              <div v-else-if="brokenPoolList.length" class="market-data-list"><div v-for="item in pagedBrokenPoolList" :key="item.code" class="market-data-row"><div><router-link class="stock-link" :to="stockRoute(item)" :title="item.name">{{ item.name || item.code }}</router-link><small>{{ item.code }}{{ item.industry ? ` · ${item.industry}` : '' }}</small></div><p :title="item.detail">{{ item.detail || '–' }}</p><b :class="item.changePct >= 0 ? 'positive' : 'negative'">{{ formatChange(item.changePct) }}</b></div></div>
              <a-pagination v-if="brokenPoolList.length > insightPageSize" v-model:current="brokenPoolPage" simple size="small" :page-size="insightPageSize" :total="brokenPoolList.length" :show-size-changer="false" />
              <p v-if="!brokenPoolList.length && !isLoadingInsight('broken')" class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
            <article class="market-data-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.dragonTiger') }}</p><small :title="$t('homeDesk.dragonTigerHint')">{{ $t('homeDesk.dragonTigerHint') }}</small></div><span>{{ $t('homeDesk.netBuy') }}</span></div>
              <a-skeleton v-if="isLoadingInsight('dragonTiger')" :paragraph="{rows: 2}" active />
              <div v-else-if="dragonTigerList.length" class="market-data-list"><div v-for="(item, rowIndex) in pagedDragonTigerList" :key="`${item.code}-${item.listedDate}-${rowIndex}`" class="market-data-row"><div :title="`${item.name} · ${item.code} · ${item.listedDate}`"><router-link class="stock-link" :to="stockRoute(item)" :title="item.name">{{ item.name || item.code }}</router-link><small>{{ item.code }} · {{ item.listedDate }}</small></div><p :title="item.reason">{{ item.reason || '–' }}</p><b :class="item.netAmount >= 0 ? 'positive' : 'negative'">{{ formatAmount(item.netAmount) }}</b></div></div>
              <a-pagination v-if="dragonTigerList.length > insightPageSize" v-model:current="dragonTigerPage" simple size="small" :page-size="insightPageSize" :total="dragonTigerList.length" :show-size-changer="false" />
              <p v-if="!dragonTigerList.length && !isLoadingInsight('dragonTiger')" class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
            <article class="market-data-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.limitDownPool') }}</p><small :title="$t('homeDesk.limitPoolHint')">{{ $t('homeDesk.limitPoolHint') }}</small></div></div>
              <a-skeleton v-if="isLoadingInsight('limitDown')" :paragraph="{rows: 2}" active />
              <div v-else-if="limitDownPoolList.length" class="market-data-list"><div v-for="item in pagedLimitDownPoolList" :key="item.code" class="market-data-row"><div><router-link class="stock-link" :to="stockRoute(item)" :title="item.name">{{ item.name || item.code }}</router-link><small>{{ item.code }}{{ item.industry ? ` · ${item.industry}` : '' }}</small></div><p :title="item.detail">{{ item.detail || '–' }}</p><b class="negative">{{ formatChange(item.changePct) }}</b></div></div>
              <a-pagination v-if="limitDownPoolList.length > insightPageSize" v-model:current="limitDownPoolPage" simple size="small" :page-size="insightPageSize" :total="limitDownPoolList.length" :show-size-changer="false" />
              <p v-if="!limitDownPoolList.length && !isLoadingInsight('limitDown')" class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
            <article class="market-data-card">
              <div class="card-heading"><div><p>{{ $t('homeDesk.popularityRank') }}</p><small :title="$t('homeDesk.popularityRankHint')">{{ $t('homeDesk.popularityRankHint') }}</small></div><span>{{ $t('homeDesk.currentRank') }}</span></div>
              <a-skeleton v-if="isLoadingInsight('popularityRank')" :paragraph="{rows: 2}" active />
              <div v-else-if="popularityRankList.length" class="market-data-list"><div v-for="item in pagedPopularityRankList" :key="item.code" class="market-data-row popularity-row"><span class="rank-number">{{ item.rank }}</span><div><router-link class="stock-link" :to="stockRoute(item)" :title="item.name">{{ item.name || item.code }}</router-link><small>{{ item.code }}</small></div><b :class="item.changePct >= 0 ? 'positive' : 'negative'">{{ formatChange(item.changePct) }}</b></div></div>
              <a-pagination v-if="popularityRankList.length > insightPageSize" v-model:current="popularityRankPage" simple size="small" :page-size="insightPageSize" :total="popularityRankList.length" :show-size-changer="false" />
              <p v-if="!popularityRankList.length && !isLoadingInsight('popularityRank')" class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
            <article class="market-data-card">
              <div class="card-heading">
                <div><p>{{ $t('homeDesk.limitUpLadder') }}</p><small>{{ $t('homeDesk.limitPoolHint') }}</small></div>
              </div>
              <a-skeleton v-if="isLoadingInsight('limitUp')" :paragraph="{rows: 2}" active />
              <div v-else-if="limitUpLadder.length" class="ladder-list" tabindex="0" role="region" :aria-label="$t('homeDesk.limitUpLadder')">
                <div v-for="[streak, stocks] in limitUpLadder" :key="streak" class="ladder-level">
                  <header>
                    <strong>{{ streak === 1 ? $t('homeDesk.firstLimitUp') : $t('homeDesk.limitUpStreak', {count: streak}) }}</strong>
                    <small>{{ $t('homeDesk.ladderStockCount', stocks.length) }}</small>
                  </header>
                  <ul class="ladder-stocks">
                    <li v-for="stock in stocks" :key="stock.code">
                      <router-link class="stock-link" :to="stockRoute(stock)" :title="`${stock.name} · ${stock.code}`">{{ stock.name || stock.code }}</router-link>
                    </li>
                  </ul>
                </div>
              </div>
              <p v-else class="market-empty">{{ $t('homeDesk.noMarketData') }}</p>
            </article>
          </div>
        </div>
        <div class="index-range" role="group" :aria-label="$t('marketWorkbench.range')">
          <button v-for="range in indexRanges" :key="range.sessions" type="button"
                  :aria-pressed="indexSessions === range.sessions" @click="indexSessions = range.sessions">
            {{ $t(range.label) }}
          </button>
        </div>
        <HomeIndexCharts :close-day="closeDay" :enabled="!needsMarketConfig" class="home-index-charts" :visible-sessions="indexSessions" />
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import HomeIndexCharts from '../components/HomeIndexCharts.vue'
import {readHomeSection, saveHomeSection, readClosingSession, readKnownClosingSession, savePausedSession, clearHomeCache} from '../composables/homeCache'
import {mergeHomeSection} from '../../shared/home'
import {useTheme} from '../composables/useTheme'
import {computed, nextTick, onMounted, onUnmounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {init, use} from 'echarts/core'
import {BarChart, LineChart} from 'echarts/charts'
import {GridComponent, LegendComponent, TooltipComponent} from 'echarts/components'
import {CanvasRenderer} from 'echarts/renderers'
import {calculateMarketTurnoverAverage, getLatestTurnoverItem, groupLimitUpStreaks, normalizeAStockCode, MARKET_TURNOVER_THRESHOLD} from '../composables/marketData'

use([BarChart, LineChart, CanvasRenderer, GridComponent, LegendComponent, TooltipComponent])

const {isDark} = useTheme()
const {t} = useI18n()
const indexRanges = [
  {sessions: 21, label: 'marketWorkbench.oneMonth'},
  {sessions: 63, label: 'marketWorkbench.threeMonths'},
  {sessions: 252, label: 'marketWorkbench.oneYear'}
]
const indexSessions = ref(indexRanges[1].sessions)
const needsMarketConfig = ref(false)
const overview = ref(readHomeSection('overview')?.data ?? {})
const marketActivity = computed(() => overview.value.marketActivity)
const marketIndex = computed(() => overview.value.marketIndex)
const marketTurnover = computed(() => overview.value.marketTurnover)
const marketInsights = ref(readHomeSection('insights')?.data ?? {})
const isLoadingOverview = ref(true)
const showingCachedOverview = ref(Object.keys(overview.value).length > 0)
const showingCachedInsights = ref(Object.keys(marketInsights.value).length > 0)
const marketDashboardWebSocketPath = '/api/ws/market-dashboard'
const marketDashboardWebSocketReconnectInterval = 5 * 1000
const knownClose = readKnownClosingSession()
const closeDay = ref(knownClose?.day ?? null)
let closeResumeAt = knownClose?.resumeAt ?? 0
const marketDashboardConnectionState = ref('Connecting')
let marketDashboardSocket = null
let marketDashboardTimer = null
let isMarketDashboardSocketActive = false
const isLoadingMarketInsights = ref(true)
let marketTurnoverChart = null
let marketTurnoverObserver = null
const marketTurnoverChartRef = ref(null)
const insightPageSize = 8
const dragonTigerPage = ref(1)
const fundFlowPage = ref(1)
const popularityRankPage = ref(1)
const limitUpPoolPage = ref(1)
const limitDownPoolPage = ref(1)
const strongPoolPage = ref(1)
const brokenPoolPage = ref(1)

const indexLabels = computed(() => ({sh000001: t('homeDesk.shanghaiIndex'), sz399001: t('homeDesk.shenzhenIndex'), sz399006: t('homeDesk.chinextIndex'), sh000688: t('homeDesk.star50Index')}))
const marketIndexList = computed(() => Object.entries(marketIndex.value || {}).map(([symbol, data]) => ({symbol, name: indexLabels.value[symbol] || data.name || symbol, value: data.current?.toFixed(2) || '-', changePct: data.changePct || 0})))
const marketUpCount = computed(() => Number(marketActivity.value?.up) || 0)
const marketDownCount = computed(() => Number(marketActivity.value?.down) || 0)
const marketBreadthTotal = computed(() => marketUpCount.value + marketDownCount.value)
const marketUpRatio = computed(() => marketBreadthTotal.value ? marketUpCount.value / marketBreadthTotal.value * 100 : 0)
const marketDownRatio = computed(() => marketBreadthTotal.value ? marketDownCount.value / marketBreadthTotal.value * 100 : 0)
const marketTurnoverHistory = computed(() => Array.isArray(marketTurnover.value?.history) ? marketTurnover.value.history : [])
const marketTurnoverAsOf = computed(() => getLatestTurnoverItem(marketTurnover.value)?.date || '')
const marketTurnoverDifference = computed(() => {
  const history = marketTurnoverHistory.value
  if (history.length < 2) return null
  const current = marketTurnover.value?.amount
  const previous = history[history.length - 2]?.amount
  if (current == null || previous == null || !Number.isFinite(Number(current)) || !Number.isFinite(Number(previous))) return null
  return Number(current) - Number(previous)
})
const turnoverDifferenceText = computed(() => {
  const difference = marketTurnoverDifference.value
  if (difference == null) return '--'
  const labels = {'-1': 'homeDesk.turnoverDecreased', '0': 'homeDesk.turnoverUnchanged', '1': 'homeDesk.turnoverIncreased'}
  return t(labels[Math.sign(difference)], {amount: formatTurnoverDetail(Math.abs(difference))})
})
const dragonTigerList = computed(() => marketInsights.value?.dragonTiger || [])
const fundFlowList = computed(() => marketInsights.value?.fundFlow || [])
const industrySectorsList = computed(() => marketInsights.value?.industrySectors || [])
const sectorPulse = computed(() => [...industrySectorsList.value].sort((left, right) => Number(right.changePct) - Number(left.changePct)))
const popularityRankList = computed(() => marketInsights.value?.popularityRank || [])
const limitPools = computed(() => marketInsights.value?.limitPools || {})
const limitUpPoolList = computed(() => limitPools.value.limitUp || [])
const limitUpLadder = computed(() => groupLimitUpStreaks(limitUpPoolList.value))
const limitDownPoolList = computed(() => limitPools.value.limitDown || [])
const strongPoolList = computed(() => limitPools.value.strong || [])
const brokenPoolList = computed(() => limitPools.value.broken || [])
const pageItems = (items, currentPage) => items.slice((currentPage - 1) * insightPageSize, currentPage * insightPageSize)
const pagedDragonTigerList = computed(() => pageItems(dragonTigerList.value, dragonTigerPage.value))
const pagedFundFlowList = computed(() => pageItems(fundFlowList.value, fundFlowPage.value))
const pagedPopularityRankList = computed(() => pageItems(popularityRankList.value, popularityRankPage.value))
const pagedLimitUpPoolList = computed(() => pageItems(limitUpPoolList.value, limitUpPoolPage.value))
const pagedLimitDownPoolList = computed(() => pageItems(limitDownPoolList.value, limitDownPoolPage.value))
const pagedStrongPoolList = computed(() => pageItems(strongPoolList.value, strongPoolPage.value))
const pagedBrokenPoolList = computed(() => pageItems(brokenPoolList.value, brokenPoolPage.value))

const getMarketDashboardWebSocketUrl = () => {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${protocol}//${window.location.host}${marketDashboardWebSocketPath}`
}
const sectionState = {
  overview: {data: overview, loading: isLoadingOverview, cached: showingCachedOverview},
  insights: {data: marketInsights, loading: isLoadingMarketInsights, cached: showingCachedInsights}
}
const isLoadingInsight = field => isLoadingMarketInsights.value && !Array.isArray(marketInsights.value[field] ?? limitPools.value[field])
const applyDashboardSection = (type, data, close, cacheable, preview, fallback) => {
  const state = sectionState[type]
  state.data.value = mergeHomeSection(type, state.data.value, data, preview || fallback)
  if (preview || fallback) {
    if (fallback) state.loading.value = false
    state.cached.value = Object.keys(state.data.value).length > 0
    return saveHomeSection(type, data, undefined, true)
  }
  state.loading.value = false
  const incomplete = type === 'overview'
    ? !data.marketActivity || state.data.value.marketActivity?.stale || !Object.keys(data.marketIndex ?? {}).length || !data.marketTurnover?.history?.length
    : !!data.unavailable?.length || !!data.stale || !Object.keys(data).length
  state.cached.value = !!incomplete && Object.keys(state.data.value).length > 0
  saveHomeSection(type, data, cacheable ? close : undefined)
}

const scheduleConnection = delay => {
  if (!isMarketDashboardSocketActive || marketDashboardTimer) return
  marketDashboardTimer = window.setTimeout(() => {
    marketDashboardTimer = null
    connectMarketDashboardSocket()
  }, delay)
}
const pauseUntilOpen = snapshot => {
  marketDashboardConnectionState.value = 'Closed'
  closeDay.value = snapshot.day
  closeResumeAt = snapshot.resumeAt
  const socket = marketDashboardSocket
  marketDashboardSocket = null
  socket?.close()
  scheduleConnection(Math.max(0, snapshot.resumeAt - Date.now()))
}
const connectMarketDashboardSocket = () => {
  if (!isMarketDashboardSocketActive) return
  const saved = readClosingSession()
  if (saved) {
    const savedOverview = readHomeSection('overview')
    const savedInsights = readHomeSection('insights')
    overview.value = savedOverview?.data ?? {}
    marketInsights.value = savedInsights?.data ?? {}
    isLoadingOverview.value = false
    isLoadingMarketInsights.value = false
    showingCachedOverview.value = !!savedOverview && savedOverview.close?.day !== saved.day
    showingCachedInsights.value = !!savedInsights && savedInsights.close?.day !== saved.day
    return pauseUntilOpen(saved)
  }
  if (closeResumeAt && Date.now() >= closeResumeAt) {
    closeDay.value = ''
    closeResumeAt = 0
  }
  const socket = new WebSocket(getMarketDashboardWebSocketUrl())
  marketDashboardSocket = socket
  const closing = {}
  marketDashboardConnectionState.value = 'Connecting'
  socket.onopen = () => { marketDashboardConnectionState.value = 'Connected' }
  socket.onmessage = event => {
    if (socket !== marketDashboardSocket) return
    try {
      const {type, data, close, cacheable, preview, fallback, retryAt} = JSON.parse(event.data)
      if (!Object.hasOwn(sectionState, type) || !data) return
      if (data.configurationRequired) {
        needsMarketConfig.value = true
        clearHomeCache()
        overview.value = {}
        marketInsights.value = {}
      } else if (type === 'overview' && !preview) {
        needsMarketConfig.value = false
      }
      applyDashboardSection(type, data, close, cacheable, preview, fallback)
      if (preview) return
      closeDay.value = close?.day ?? ''
      closeResumeAt = close?.resumeAt ?? 0
      closing[type] = cacheable || retryAt === null ? close?.day : undefined
      if (close && closing.overview === close.day && closing.insights === close.day) {
        savePausedSession(close)
        pauseUntilOpen(close)
      }
    } catch (error) {
      console.warn('Unable to apply market dashboard update', error)
    }
  }
  socket.onerror = () => socket.close()
  socket.onclose = () => {
    if (socket !== marketDashboardSocket || !isMarketDashboardSocketActive) return
    marketDashboardSocket = null
    closeDay.value ??= ''
    marketDashboardConnectionState.value = 'Reconnecting'
    scheduleConnection(marketDashboardWebSocketReconnectInterval)
  }
}
const formatChange = value => `${Number(value || 0) >= 0 ? '+' : ''}${Number(value || 0).toFixed(2)}%`
const formatAmount = value => `${Number(value || 0) >= 0 ? '+' : ''}${(Number(value || 0) / 100000000).toFixed(2)}${t('homeDesk.hundredMillion')}`
const formatTurnover = value => {
  const amount = Number(value || 0)
  if (!amount) return '--'
  return amount >= 1000000000000 ? `${(amount / 1000000000000).toFixed(2)}${t('homeDesk.trillion')}` : `${(amount / 100000000).toFixed(0)}${t('homeDesk.hundredMillion')}`
}
const formatTurnoverDetail = value => `${(Number(value || 0) / 100000000).toFixed(2)}${t('homeDesk.hundredMillion')}`
const formatTurnoverDate = date => String(date || '').replace(/-/g, '/')
const formatPrice = value => Number(value || 0).toFixed(2)
const renderMarketTurnoverChart = () => {
  if (!marketTurnoverChartRef.value || !marketTurnoverHistory.value.length) return
  if (!marketTurnoverChart) {
    marketTurnoverChart = init(marketTurnoverChartRef.value)
    marketTurnoverObserver = new ResizeObserver(() => marketTurnoverChart?.resize())
    marketTurnoverObserver.observe(marketTurnoverChartRef.value)
  }
  const history = marketTurnoverHistory.value
  const marketTurnoverAverage = calculateMarketTurnoverAverage(history)
  const referenceSeries = value => history.map(() => value)
  const styles = getComputedStyle(document.documentElement)
  const color = name => styles.getPropertyValue(name).trim()
  marketTurnoverChart.setOption({
    animation: false,
    grid: {top: 22, right: 8, bottom: 17, left: 10},
    legend: {data: [t('homeDesk.turnoverThreshold'), t('homeDesk.turnoverAverage60')], top: 0, right: 0, itemWidth: 14, itemHeight: 2, textStyle: {color: color('--workspace-muted'), fontSize: 10}},
    tooltip: {trigger: 'axis', axisPointer: {type: 'shadow'}, backgroundColor: color('--workspace-surface'), borderColor: color('--workspace-line'), borderWidth: 1, padding: [8, 10], textStyle: {color: color('--workspace-ink'), fontSize: 12}, formatter: params => {
      const bar = params.find(param => param.seriesType === 'bar')
      const item = history[bar?.dataIndex]
      if (!item) return ''
      const averageText = marketTurnoverAverage == null ? '--' : formatTurnoverDetail(marketTurnoverAverage)
      return `${formatTurnoverDate(item.date)}<br/>${t('homeDesk.marketTurnover')}：${formatTurnoverDetail(item.amount)}<br/>${t('homeDesk.turnoverThreshold')}：${formatTurnoverDetail(MARKET_TURNOVER_THRESHOLD)}<br/>${t('homeDesk.turnoverAverage60')}：${averageText}`
    }},
    xAxis: {type: 'category', data: history.map(item => formatTurnoverDate(item.date).slice(5)), axisLine: {lineStyle: {color: color('--workspace-line')}}, axisTick: {show: false}, axisLabel: {color: color('--workspace-muted'), fontSize: 10, interval: Math.max(0, Math.ceil(history.length / 5) - 1)}},
    yAxis: {type: 'value', show: false},
    series: [
      {type: 'bar', data: history.map(item => Number(item.amount) || 0), barMaxWidth: 12, itemStyle: {color: color('--workspace-chart'), borderRadius: [3, 3, 0, 0]}, emphasis: {itemStyle: {color: color('--workspace-accent')}}},
      {name: t('homeDesk.turnoverThreshold'), type: 'line', data: referenceSeries(MARKET_TURNOVER_THRESHOLD), showSymbol: false, silent: true, z: 3, lineStyle: {color: color('--theme-amber'), type: 'dashed', width: 1.5}},
      {name: t('homeDesk.turnoverAverage60'), type: 'line', data: marketTurnoverAverage == null ? [] : referenceSeries(marketTurnoverAverage), showSymbol: false, silent: true, z: 3, lineStyle: {color: color('--theme-green'), width: 1.5}}
    ]
  }, {notMerge: true, lazyUpdate: true, silent: true})
}
const stockRoute = stock => ({name: 'MarketWorkbench', query: {stock: normalizeAStockCode(stock.code) || stock.code || stock.name}})

watch(isDark, () => nextTick(renderMarketTurnoverChart))
watch(marketTurnoverHistory, () => { nextTick(renderMarketTurnoverChart) }, {flush: 'post'})
for (const [list, page] of [
  [dragonTigerList, dragonTigerPage],
  [fundFlowList, fundFlowPage],
  [popularityRankList, popularityRankPage],
  [limitUpPoolList, limitUpPoolPage],
  [limitDownPoolList, limitDownPoolPage],
  [strongPoolList, strongPoolPage],
  [brokenPoolList, brokenPoolPage]
]) {
  watch(list, items => { page.value = Math.min(page.value, Math.max(1, Math.ceil(items.length / insightPageSize))) })
}
onMounted(() => { nextTick(renderMarketTurnoverChart); isMarketDashboardSocketActive = true; connectMarketDashboardSocket() })
onUnmounted(() => {
  isMarketDashboardSocketActive = false
  if (marketDashboardTimer) window.clearTimeout(marketDashboardTimer)
  marketDashboardSocket?.close()
  marketTurnoverObserver?.disconnect()
  marketTurnoverChart?.dispose()
  marketTurnoverChart = null
})
</script>

<style scoped>
.research-desk {
  --home-card-padding: var(--workspace-panel-padding);
  --home-card-gap: var(--workspace-gap);
  --home-card-radius: var(--workspace-radius);
  color: var(--workspace-ink);
  container: home / inline-size;
}

.home-layout, .market-main, .market-pulse, .market-dashboard, .overview-grid {
  display: grid;
  min-width: 0;
  gap: var(--home-card-gap);
}

.home-layout, .market-main, .market-pulse, .market-dashboard { grid-template-columns: minmax(0, 1fr); }
.home-layout { grid-template-areas: 'header' 'main' 'range' 'charts'; }
.pulse-heading { grid-area: header; }
.market-main { grid-area: main; grid-template-rows: auto 1fr; container-type: inline-size; }
.home-index-charts { grid-area: charts; }

@container home (min-width: 76rem) {
  .home-layout {
    grid-template-columns: minmax(0, 1fr) minmax(20rem, 30%);
    grid-template-areas: 'header range' 'main charts';
  }
}

.index-range {
  grid-area: range;
  align-self: center;
  justify-self: end;
  display: flex;
  flex-wrap: wrap;
  gap: 3px;
  padding: 4px;
  background: var(--workspace-raised);
  border-radius: var(--workspace-control-radius);
}
.index-range button { min-height: 28px; padding: 4px 10px; color: var(--workspace-muted); background: transparent; border: 0; border-radius: 6px; cursor: pointer; font: inherit; font-size: .75rem; }
.index-range button:hover, .index-range button[aria-pressed='true'] { color: var(--workspace-accent); background: var(--workspace-soft-accent); }
.index-range button[aria-pressed='true'] { font-weight: 670; }

.pulse-heading, .card-heading {
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  gap: 8px;
}

.pulse-heading h1 {
  min-width: 0;
  margin: 0;
  font-size: clamp(1.35rem, 2.2cqi, 1.95rem);
  white-space: nowrap;
}

.connection-status { display: inline-flex; align-items: center; gap: 5px; color: var(--workspace-muted); font-size: .75rem; white-space: nowrap; }
.connection-status::before { content: ''; flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--theme-amber); }
.connection-status.Connected::before { background: var(--theme-green); }

.overview-grid { grid-template-columns: minmax(0, 1.55fr) minmax(0, 1fr) minmax(0, .8fr); }

.pulse-card, .market-data-card {
  min-width: 0;
  padding: var(--home-card-padding);
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--home-card-radius);
  box-shadow: var(--workspace-shadow);
}

.card-heading { min-height: 26px; padding-bottom: 5px; border-bottom: 1px solid var(--workspace-line); }
.card-heading > div { display: flex; align-items: baseline; gap: 6px; min-width: 0; }
.card-heading p { margin: 0; font-size: .875rem; font-weight: 670; white-space: nowrap; }
.card-heading small, .card-heading > span { color: var(--workspace-muted); font-size: .7rem; }
.card-heading small, .card-heading > span, .index-quote-name, .sector-tile strong,
.market-data-row .stock-link, .market-data-row small, .market-data-row p {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.turnover-heading .turnover-meta, .turnover-heading .turnover-summary { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1px; }
.turnover-summary { justify-items: end; text-align: end; }
.turnover-summary strong { font-size: clamp(1.15rem, 2cqi, 1.65rem); font-weight: 690; line-height: 1.1; letter-spacing: -.035em; font-variant-numeric: tabular-nums; white-space: nowrap; }
.turnover-summary small { max-width: 100%; }
.market-turnover-chart { width: 100%; height: clamp(99px, 9cqi, 114px); margin-top: 4px; }
.turnover-card > :deep(.ant-skeleton), .index-card > :deep(.ant-skeleton) { margin-top: 8px; }

.quick-index-list, .breadth-values { display: grid; margin-top: 2px; }
.index-quote, .breadth-metric { min-height: 30px; padding: 3px 0; }
.index-quote + .index-quote, .breadth-metric + .breadth-metric { border-top: 1px solid var(--workspace-line); }

.index-quote {
  --quote-color: var(--workspace-muted);
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto;
  align-items: center;
  gap: 8px;
}

.index-quote-up { --quote-color: var(--theme-red); }
.index-quote-down { --quote-color: var(--theme-green); }
.index-quote-name, .breadth-metric span { color: var(--workspace-muted); font-size: .75rem; }
.index-quote-value, .breadth-metric strong { font-size: .875rem; font-weight: 680; font-variant-numeric: tabular-nums; white-space: nowrap; }
.index-quote-change { display: inline-flex; align-items: center; justify-content: flex-end; gap: 4px; min-width: 4.45em; color: var(--quote-color); font-size: .75rem; font-style: normal; font-weight: 620; font-variant-numeric: tabular-nums; white-space: nowrap; }
.index-quote-direction { width: 6px; height: 2px; background: currentColor; }
.index-quote-up .index-quote-direction, .index-quote-down .index-quote-direction { width: 0; height: 0; border-inline: 3px solid transparent; background: transparent; }
.index-quote-up .index-quote-direction { border-bottom: 5px solid currentColor; }
.index-quote-down .index-quote-direction { border-top: 5px solid currentColor; }

.breadth-metric { display: flex; align-items: center; justify-content: space-between; gap: 6px; color: var(--breadth-color); }
.breadth-positive { --breadth-color: var(--theme-red); }
.breadth-negative { --breadth-color: var(--theme-green); }
.breadth-metric span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
.breadth-metric span::before { content: ''; flex: none; width: 5px; height: 5px; border-radius: 50%; background: var(--breadth-color); }
.market-breadth-bar { display: flex; height: 5px; overflow: hidden; margin-top: 5px; background: var(--workspace-raised); border-radius: 999px; }
.market-breadth-bar i { flex: none; min-width: 0; transition: width var(--workspace-response); }
@media (prefers-reduced-motion: reduce) { .market-breadth-bar i { transition: none; } }
.breadth-up { background: var(--theme-red); }
.breadth-down { background: var(--theme-green); }
.breadth-cache-note { display: block; margin-top: 4px; color: var(--workspace-muted); font-size: .68rem; }

.sector-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 135px), 1fr));
  gap: 5px;
  max-height: 155px;
  padding: 1px;
  margin-top: 7px;
  overflow-y: auto;
  scrollbar-width: thin;
  scrollbar-color: var(--workspace-line) transparent;
  overscroll-behavior-y: contain;
}

.sector-grid:focus-visible { outline: 2px solid var(--workspace-accent); outline-offset: 3px; border-radius: 7px; }
.sector-tile {
  --sector-color: var(--workspace-muted);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 5px;
  min-width: 0;
  min-height: 27px;
  padding: 3px 6px;
  color: var(--sector-color);
  background: var(--workspace-raised);
  border: 1px solid var(--workspace-line);
  border-radius: 7px;
}
.sector-up { --sector-color: var(--theme-red); }
.sector-down { --sector-color: var(--theme-green); }
.sector-tile strong { color: var(--workspace-ink); font-size: .73rem; font-weight: 550; }
.sector-change { flex: none; font-size: .73rem; font-weight: 660; font-variant-numeric: tabular-nums; white-space: nowrap; }
@media (hover: hover) and (pointer: fine) { .sector-tile:hover { border-color: var(--sector-color); } }

.signals-grid { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--home-card-gap); }
@container (min-width: 32rem) {
  .signals-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@container (min-width: 48rem) {
  .signals-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@container (min-width: 60rem) {
  .signals-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
.market-data-card { display: flex; flex-direction: column; }
.market-data-card :deep(.ant-pagination) { display: flex; justify-content: end; margin: auto 0 0; padding-top: 6px; }
.market-data-card > :deep(.ant-skeleton) { margin-top: 7px; }
.market-empty { margin: 5px 0 0; color: var(--workspace-muted); font-size: .75rem; }

.ladder-list { max-height: 230px; margin-top: 4px; overflow-y: auto; scrollbar-width: thin; scrollbar-color: var(--workspace-line) transparent; }
.ladder-level { display: grid; grid-template-columns: minmax(3.1em, auto) minmax(0, 1fr); gap: 8px; padding: 6px 0; font-size: .75rem; }
.ladder-level + .ladder-level { border-top: 1px solid var(--workspace-line); }
.ladder-level header { display: grid; align-content: start; color: var(--theme-red); }
.ladder-level small { color: var(--workspace-muted); font-size: .67rem; }
.ladder-stocks { display: flex; align-items: baseline; flex-wrap: wrap; gap: 4px; margin: 0; padding: 0; list-style: none; }
.ladder-stocks li { max-width: 100%; overflow: hidden; padding: 2px 5px; border-radius: 5px; background: var(--workspace-raised); text-overflow: ellipsis; white-space: nowrap; }

.market-data-row {
  display: grid;
  grid-template-columns: minmax(0, 1.4fr) minmax(0, .9fr) auto;
  align-items: baseline;
  gap: 6px;
  padding: 6px 0;
  border-bottom: 1px solid var(--workspace-line);
}

.market-data-row:last-child { padding-bottom: 0; border-bottom: 0; }
.market-data-row > div { display: flex; align-items: baseline; gap: 5px; min-width: 0; }
.market-data-row .stock-link { flex: none; max-width: 68%; font-size: .8rem; font-weight: 670; }
.stock-link { color: var(--workspace-ink); text-underline-offset: .17em; }
.stock-link:hover, .stock-link:focus-visible { color: var(--workspace-accent); text-decoration: underline; }
.market-data-row small, .market-data-row p { margin: 0; color: var(--workspace-muted); font-size: .72rem; }
.market-data-row b { justify-self: end; font-size: .75rem; font-variant-numeric: tabular-nums; white-space: nowrap; }
.popularity-row { grid-template-columns: 22px minmax(0, 1fr) auto; }
.rank-number { display: grid; place-items: center; width: 21px; height: 21px; color: var(--workspace-muted); background: var(--workspace-raised); border-radius: 50%; font-size: .7rem; font-weight: 650; }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }

@container (max-width: 880px) {
  .overview-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .turnover-card { grid-column: 1 / -1; }
}

@container (max-width: 500px) {
  .overview-grid { grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr); }
  .connection-status span { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
  .card-heading > div { gap: 4px; }
  .index-quote { gap: 4px; }
  .index-quote-change { min-width: 0; }
  .index-quote-direction { display: none; }
}

@container (max-width: 350px) {
  .overview-grid { grid-template-columns: minmax(0, 1fr); }
}
</style>
