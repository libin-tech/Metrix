import {createRouter, createWebHistory} from 'vue-router'

const routes = [
  {
    path: '/',
    name: 'Landing',
    component: () => import('../views/Landing.vue')
  },
  {
    path: '/login',
    name: 'Login',
    component: () => import('../views/Login.vue')
  },
  {
    path: '/workspace',
    name: 'Home',
    component: () => import('../views/Home.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.home' }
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
    meta: { requiresAuth: true, titleKey: 'menu.analysis' }
  },
  {
    path: '/market-workbench',
    name: 'MarketWorkbench',
    component: () => import('../views/MarketWorkbench.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.marketWorkbench' }
  },
  {
    path: '/settings/ai-model',
    name: 'AiModelConfig',
    component: () => import('../views/AiModelConfig.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.aiModel' }
  },
  {
    path: '/settings/notification',
    name: 'NotificationConfig',
    component: () => import('../views/NotificationConfig.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.notification' }
  },
  {
    path: '/settings/news-source',
    name: 'NewsSourceConfig',
    component: () => import('../views/NewsSourceConfig.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.newsSource' }
  },
  {
    path: '/settings/market-data',
    name: 'MarketDataConfig',
    component: () => import('../views/MarketDataConfig.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.marketData' }
  },
  {
    path: '/settings/stock-basic',
    name: 'StockBasic',
    component: () => import('../views/StockBasic.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.stockBasic' }
  },
  {
    path: '/settings/account-management',
    name: 'AccountManagement',
    component: () => import('../views/AccountManagement.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.accountManagement' }
  },
  {
    path: '/portfolio',
    name: 'Portfolio',
    component: () => import('../views/Portfolio.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.portfolio' }
  },
  {
    path: '/chat',
    name: 'Chat',
    component: () => import('../views/Chat.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.chat' }
  },
  {
    path: '/market-review',
    name: 'MarketReview',
    component: () => import('../views/MarketReview.vue'),
    meta: { requiresAuth: true, titleKey: 'menu.marketReview' }
  },
  {
    path: '/admin/users',
    name: 'UserManagement',
    component: () => import('../views/admin/UserManagement.vue'),
    meta: { requiresAuth: true, adminOnly: true, titleKey: 'menu.userManagement' }
  },
  {
    path: '/admin/roles',
    name: 'RoleManagement',
    component: () => import('../views/admin/RoleManagement.vue'),
    meta: { requiresAuth: true, adminOnly: true, titleKey: 'menu.roleManagement' }
  },
  {
    path: '/admin/menus',
    name: 'MenuManagement',
    component: () => import('../views/admin/MenuManagement.vue'),
    meta: { requiresAuth: true, adminOnly: true, titleKey: 'menu.menuManagement' }
  },
  {
    path: '/admin/apis',
    name: 'ApiManagement',
    component: () => import('../views/admin/ApiManagement.vue'),
    meta: { requiresAuth: true, adminOnly: true, titleKey: 'menu.apiManagement' }
  },
  {
    path: '/admin/audit-log',
    name: 'AuditLog',
    component: () => import('../views/admin/AuditLog.vue'),
    meta: { requiresAuth: true, adminOnly: true, titleKey: 'menu.auditLog' }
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

router.beforeEach((to, from, next) => {
  if (to.meta.requiresAuth && !localStorage.getItem('token')) {
    next('/login')
  } else if (to.meta.adminOnly && localStorage.getItem('userRole') !== 'ADMIN') {
    next('/workspace')
  } else {
    next()
  }
})

export default router
