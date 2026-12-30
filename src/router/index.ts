import {createRouter, createWebHistory, type RouteRecordRaw} from 'vue-router'

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    redirect: '/workspace'
  },
  {
    path: '/about',
    name: 'Landing',
    component: () => import('../views/Landing.vue'),
    meta: { publicSite: true, defaultTheme: 'dark' }
  },
  {
    path: '/help/:articleId?',
    name: 'Help',
    component: () => import('../views/Help.vue'),
    meta: { publicSite: true, titleKey: 'help.title' }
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
    path: '/quant',
    component: () => import('../views/quant/QuantAnalysis.vue'),
    redirect: '/quant/factor-filter',
    meta: { titleKey: 'menu.quant' },
    children: [
      { path: 'factor-filter', component: () => import('../views/quant/FactorFilter.vue') },
      { path: 'strategy-library', component: () => import('../views/quant/StrategyLibrary.vue') },
      { path: 'backtest', component: () => import('../views/quant/Backtest.vue') },
      { path: 'price-diff', component: () => import('../views/quant/PriceSpread.vue') },
      { path: 'wyckoff', component: () => import('../views/quant/Wyckoff.vue') },
      { path: 'capital-flows', component: () => import('../views/quant/CapitalFlows.vue') },
      { path: 'holders', component: () => import('../views/quant/Holders.vue') },
      { path: 'short-term', component: () => import('../views/quant/ShortTerm.vue') },
      { path: 'tail-selection', component: () => import('../views/quant/TailSelection.vue') },
    ],
  },
  {
    path: '/settings/quant-data',
    component: () => import('../views/quant/QuantData.vue'),
    meta: { titleKey: 'quant.dataManagement' },
  },
  {
    path: '/sector-rotation',
    name: 'SectorRotation',
    component: () => import('../views/SectorRotation.vue'),
    meta: { titleKey: 'menu.sectorRotation', defaultTheme: 'dark' }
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
    path: '/watchlist',
    name: 'Watchlist',
    component: () => import('../views/Watchlist.vue'),
    meta: { titleKey: 'watchlist.title' }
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
    if (target) {
      const smooth = to.name === 'Landing' && to.path === from.path && matchMedia('(prefers-reduced-motion: no-preference)').matches
      return {el: target, top: parseFloat(getComputedStyle(target).scrollMarginTop) || 0, behavior: smooth ? 'smooth' : 'auto'}
    }
    if (to.path !== from.path) return {top: 0}
  }
})

export default router
