<template>
  <main class="quant-page">
    <header class="workspace-page-header">
      <h1 class="workspace-title">{{ t('quant.title') }}</h1>
      <a-button @click="router.push('/settings/quant-data')"
        ><DatabaseOutlined /> {{ t('quant.dataManagement') }}</a-button
      >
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
import { useRouter } from 'vue-router'
import {
  DatabaseOutlined,
  FilterOutlined,
  LineChartOutlined,
  TeamOutlined,
  ThunderboltOutlined,
  ClockCircleOutlined,
} from '@ant-design/icons-vue'
const { t } = useI18n(),
  router = useRouter()
const tabs = [
  { path: 'factor-filter', label: 'filter', icon: FilterOutlined },
  { path: 'backtest', label: 'backtest', icon: LineChartOutlined },
  { path: 'holders', label: 'holders', icon: TeamOutlined },
  { path: 'short-term', label: 'short', icon: ThunderboltOutlined },
  { path: 'tail-selection', label: 'tail', icon: ClockCircleOutlined },
]
</script>
<style src="./quant.css"></style>
