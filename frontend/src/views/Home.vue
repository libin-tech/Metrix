<template>
  <!-- PROTOTYPE: Three dashboard directions on /dashboard, switchable through ?variant=. -->
  <TerminalVariant
    v-if="variant === 'terminal'"
    :market-index-list="marketIndexList"
    :market-activity="marketActivity"
    :counts="counts"
    :recent-analysis="recentAnalysis"
    :up-ratio="upRatio"
    :down-ratio="downRatio"
    :limit-down-ratio="limitDownRatio"
    :format-time="formatTime"
    @analyse="goToAnalysis"
    @review="goToMarketReview"
    @portfolio="goToPortfolio"
    @open-analysis="goToAnalysisDetail"
  />
  <ResearchDeskVariant
    v-else-if="variant === 'research'"
    :market-index-list="marketIndexList"
    :market-activity="marketActivity"
    :counts="counts"
    :recent-analysis="recentAnalysis"
    :format-time="formatTime"
    @analyse="goToAnalysis"
    @review="goToMarketReview"
    @portfolio="goToPortfolio"
    @chat="goToChat"
    @open-analysis="goToAnalysisDetail"
  />
  <PortfolioBriefVariant
    v-else
    :market-index-list="marketIndexList"
    :market-activity="marketActivity"
    :counts="counts"
    :recent-analysis="recentAnalysis"
    :format-time="formatTime"
    @analyse="goToAnalysis"
    @review="goToMarketReview"
    @portfolio="goToPortfolio"
    @open-analysis="goToAnalysisDetail"
  />
  <PrototypeSwitcher :options="variantOptions" :current="variant" />
</template>

<script setup>
import {computed, onMounted, onUnmounted, ref} from 'vue'
import {useRoute, useRouter} from 'vue-router'
import {useI18n} from 'vue-i18n'
import PrototypeSwitcher from '../components/PrototypeSwitcher.vue'
import TerminalVariant from './home-prototype/TerminalVariant.vue'
import ResearchDeskVariant from './home-prototype/ResearchDeskVariant.vue'
import PortfolioBriefVariant from './home-prototype/PortfolioBriefVariant.vue'
import {
  getAiModelConfigs,
  getAllAnalysis,
  getBrokerAccounts,
  getMarketActivity,
  getMarketIndex,
  getMarketReviews,
  getPortfolioHoldings
} from '../api'

const router = useRouter()
const route = useRoute()
const {t} = useI18n()

const analysisCount = ref(0)
const modelCount = ref(0)
const reviewCount = ref(0)
const accountCount = ref(0)
const holdingCount = ref(0)
const recentAnalysis = ref([])
const marketActivity = ref(null)
const marketIndex = ref(null)
let marketTimer = null

const variantOptions = computed(() => [
  {key: 'terminal', label: t('homePrototype.terminalVariant')},
  {key: 'research', label: t('homePrototype.researchVariant')},
  {key: 'brief', label: t('homePrototype.briefVariant')}
])
const variant = computed(() => variantOptions.value.some(option => option.key === route.query.variant)
  ? route.query.variant
  : 'terminal')
const counts = computed(() => ({
  analysis: analysisCount.value,
  model: modelCount.value,
  review: reviewCount.value,
  account: accountCount.value,
  holding: holdingCount.value
}))

const INDEX_MAP = {
  sh000001: '上证指数',
  sz399001: '深证成指',
  sz399006: '创业板指',
  sh000688: '科创50'
}
const marketIndexList = computed(() => Object.entries(marketIndex.value || {}).map(([symbol, data]) => ({
  symbol,
  name: INDEX_MAP[symbol] || data.name || symbol,
  value: data.current?.toFixed(2) || '-',
  changePct: data.changePct || 0
})))
const activityTotal = computed(() => (marketActivity.value?.up || 0) + (marketActivity.value?.down || 0))
const upRatio = computed(() => Math.round((marketActivity.value?.up || 0) / (activityTotal.value || 1) * 100))
const downRatio = computed(() => 100 - upRatio.value)
const limitDownRatio = computed(() => {
  const up = marketActivity.value?.limitUp || 0
  const down = marketActivity.value?.limitDown || 0
  return Math.round(down / (up + down || 1) * 100)
})

const loadDashboard = async () => {
  try {
    const [analysisResponse, modelResponse, reviewResponse, accountResponse, holdingResponse, activityResponse, indexResponse] = await Promise.all([
      getAllAnalysis(), getAiModelConfigs(), getMarketReviews(), getBrokerAccounts(), getPortfolioHoldings(), getMarketActivity(), getMarketIndex()
    ])
    recentAnalysis.value = analysisResponse.data?.slice(0, 8) || []
    analysisCount.value = analysisResponse.data?.length || 0
    modelCount.value = modelResponse.data?.length || 0
    reviewCount.value = reviewResponse.data?.length || 0
    accountCount.value = accountResponse.data?.length || 0
    holdingCount.value = holdingResponse.data?.holdings?.length || 0
    marketActivity.value = activityResponse.data?.data || null
    marketIndex.value = indexResponse.data?.data || null
  } catch (error) {
    console.error(t('home.loadFailed'), error)
  }
}

const isTradingTime = () => {
  const date = new Date()
  if ([0, 6].includes(date.getDay())) return false
  const time = date.getHours() * 100 + date.getMinutes()
  return (time >= 930 && time < 1130) || (time >= 1300 && time < 1500)
}
const formatTime = value => value ? new Date(value).toLocaleString() : '-'
const goToAnalysis = () => router.push('/analysis')
const goToAnalysisDetail = record => router.push({path: '/analysis', query: {id: record.id}})
const goToPortfolio = () => router.push('/portfolio')
const goToMarketReview = () => router.push('/market-review')
const goToChat = () => router.push('/chat')

onMounted(() => {
  loadDashboard()
  if (isTradingTime()) marketTimer = window.setInterval(loadDashboard, 20000)
})
onUnmounted(() => {
  if (marketTimer) window.clearInterval(marketTimer)
})
</script>
