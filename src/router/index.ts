import {createRouter, createWebHistory, type RouteRecordRaw} from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/workspace'
  },
  {
    path: '/about',
    name: 'Landing',
    component: () => import('../views/Landing.vue')
  },
  {
    path: '/workspace',
    name: 'Home',
    component: () => import('../views/Home.vue'),
    meta: { titleKey: 'menu.home' }
  },
  {
    path: '/home',
    redirect: '/workspace'
  },
  {
    path: '/dashboard',
    redirect: '/workspace'
  },
  {
    path: '/analysis',
    name: 'Analysis',
    component: () => import('../views/Analysis.vue'),
    meta: { titleKey: 'menu.analysis' }
  },
  {
    path: '/deep-research',
    name: 'DeepResearch',
    component: () => import('../views/DeepResearch.vue'),
    meta: { titleKey: 'menu.deepResearch' }
  },
  {
    path: '/financial-analysis',
    redirect: (to) => ({ name: 'DeepResearch', query: { ...to.query, section: 'financialAnalysis' } })
  },
  {
    path: '/sector-rotation',
    name: 'SectorRotation',
    component: () => import('../views/SectorRotation.vue'),
    meta: { titleKey: 'menu.sectorRotation' }
  },
  {
    path: '/market-workbench',
    name: 'MarketWorkbench',
    component: () => import('../views/MarketWorkbench.vue'),
    meta: { titleKey: 'menu.marketWorkbench' }
  },
  {
    path: '/settings/ai-model',
    name: 'AiModelConfig',
    component: () => import('../views/AiModelConfig.vue'),
    meta: { titleKey: 'menu.aiModel' }
  },
  {
    path: '/settings/notification',
    name: 'NotificationConfig',
    component: () => import('../views/NotificationConfig.vue'),
    meta: { titleKey: 'menu.notification' }
  },
  {
    path: '/settings/news-source',
    name: 'NewsSourceConfig',
    component: () => import('../views/NewsSourceConfig.vue'),
    meta: { titleKey: 'menu.newsSource' }
  },
  {
    path: '/settings/market-data',
    name: 'MarketDataConfig',
    component: () => import('../views/MarketDataConfig.vue'),
    meta: { titleKey: 'menu.marketData' }
  },
  {
    path: '/settings/stock-basic',
    name: 'StockBasic',
    component: () => import('../views/StockBasic.vue'),
    meta: { titleKey: 'menu.stockBasic' }
  },
  {
    path: '/settings/account-management',
    name: 'AccountManagement',
    component: () => import('../views/AccountManagement.vue'),
    meta: { titleKey: 'menu.accountManagement' }
  },
  {
    path: '/settings/logs',
    name: 'LogManagement',
    component: () => import('../views/LogManagement.vue'),
    meta: { titleKey: 'settingsHub.entries.logs.title' }
  },
  {
    path: '/portfolio',
    name: 'Portfolio',
    component: () => import('../views/Portfolio.vue'),
    meta: { titleKey: 'menu.portfolio' }
  },
  {
    path: '/chat',
    name: 'Chat',
    component: () => import('../views/Chat.vue'),
    meta: { titleKey: 'menu.chat' }
  },
  {
    path: '/market-review',
    name: 'MarketReview',
    component: () => import('../views/MarketReview.vue'),
    meta: { titleKey: 'menu.marketReview' }
  },
  {
    path: '/:pathMatch(.*)*',
    redirect: '/workspace'
  }
]

const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) return savedPosition
    const target = to.hash && document.getElementById(to.hash.slice(1))
    if (target) return {el: target, top: parseFloat(getComputedStyle(target).scrollMarginTop) || 0}
    if (to.path !== from.path) return {top: 0}
  }
})

export default router
