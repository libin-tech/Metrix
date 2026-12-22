<template>
  <main class="quant-page">
    <header class="workspace-page-header">
      <h1 class="workspace-title">{{ t('quant.title') }}</h1>
      <a-space>
        <RouterLink :to="helpPathForTool(route.path)" class="quant-help"><QuestionCircleOutlined aria-hidden="true" /> {{ t('help.menu') }}</RouterLink>
        <a-button @click="router.push('/settings/quant-data')"
          ><DatabaseOutlined /> {{ t('quant.dataManagement') }}</a-button
        >
      </a-space>
    </header>
    <nav class="quant-nav" :aria-label="t('quant.title')">
      <RouterLink v-for="item in tabs" :key="item.path" :to="'/quant/' + item.path">
        <component :is="item.icon" /> {{ t('quant.' + item.label) }}
      </RouterLink>
    </nav>
    <router-view />
  </main>
</template>
<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import {
  DatabaseOutlined,
  QuestionCircleOutlined,
  FilterOutlined,
  BookOutlined,
  LineChartOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  ClockCircleOutlined,
  SwapOutlined,
  DollarOutlined,
  StockOutlined,
} from '@ant-design/icons-vue'
import { helpPathForTool } from '../../data/helpArticles'
const { t } = useI18n(),
  router = useRouter(),
  route = useRoute()
const tabs = [
  { path: 'factor-filter', label: 'filter', icon: FilterOutlined },
  { path: 'strategy-library', label: 'strategyLibrary', icon: BookOutlined },
  { path: 'backtest', label: 'backtest', icon: LineChartOutlined },
  { path: 'price-diff', label: 'priceSpread', icon: SwapOutlined },
  { path: 'wyckoff', label: 'wyckoffTitle', icon: StockOutlined },
  { path: 'capital-flows', label: 'capitalFlows', icon: DollarOutlined },
  { path: 'holders', label: 'holders', icon: TeamOutlined },
  { path: 'short-term', label: 'short', icon: ThunderboltOutlined },
  { path: 'tail-selection', label: 'tail', icon: ClockCircleOutlined },
]
</script>
<style src="./quant.css"></style>
<style scoped>
.quant-help { display: inline-flex; align-items: center; gap: 6px; padding: 6px 8px; }
</style>
