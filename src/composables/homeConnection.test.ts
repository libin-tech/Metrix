import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import ts from 'typescript'
import { readHomeSection, saveHomeSection, readClosingSession, readKnownClosingSession, savePausedSession, clearHomeCache, loadIndexHistory, readIndexHistory } from './homeCache.ts'
import { homeIndexHistoryRefreshMs, mergeHomeSection } from '../../shared/home.ts'
import { useTheme } from './useTheme.ts'
import { withDailyChanges } from './dailyCandles.ts'

// Execute Home's real setup/lifecycle with only browser and rendering boundaries stubbed.
const homeScript = readFileSync(new URL('../views/Home.vue', import.meta.url), 'utf8')
  .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)![1]
  .replace(/^import .*$/gm, '')

type Callback = () => void
const mountHome = () => {
  const mounted: Callback[] = []
  const unmounted: Callback[] = []
  const timers = new Map<number, Callback>()
  const sockets: Socket[] = []
  let timerId = 0
  class Socket {
    onopen!: Callback
    onmessage!: (message: { data: string }) => void
    closed = false
    onclose?: Callback
    constructor(readonly url: string) {
      sockets.push(this)
    }
    close() {
      this.closed = true
      this.onclose?.()
    }
  }
  const context = vm.createContext({
    Date,
    readHomeSection,
    saveHomeSection,
    readClosingSession,
    readKnownClosingSession,
    savePausedSession,
    clearHomeCache,
    mergeHomeSection,
    useTheme,
    computed,
    ref,
    watch: () => {},
    nextTick: (callback: Callback) => callback(),
    onMounted: (callback: Callback) => mounted.push(callback),
    onUnmounted: (callback: Callback) => unmounted.push(callback),
    useRouter: () => ({}),
    useI18n: () => ({ t: (key: string) => key }),
    Empty: {},
    use: () => {},
    BarChart: {},
    LineChart: {},
    CanvasRenderer: {},
    GridComponent: {},
    LegendComponent: {},
    TooltipComponent: {},
    WebSocket: Socket,
    window: {
      location: { protocol: 'http:', host: 'localhost' },
      setTimeout: (callback: Callback) => {
        timers.set(++timerId, callback)
        return timerId
      },
      clearTimeout: (id: number) => timers.delete(id),
      addEventListener: () => {},
      removeEventListener: () => {},
    },
  })
  vm.runInContext(homeScript, context)
  mounted.forEach((callback) => callback())
  return {
    sockets,
    timers,
    unmount: () => unmounted.forEach((callback) => callback()),
    reconnect: () => {
      const [id, callback] = timers.entries().next().value!
      timers.delete(id)
      callback()
    },
    closeDay: () => vm.runInContext('closeDay.value', context),
    insights: () => vm.runInContext('marketInsights.value', context),
    loadingFund: () => vm.runInContext("isLoadingInsight('fundFlow')", context),
    loadingPool: () => vm.runInContext("isLoadingInsight('limitUp')", context),
    up: () => vm.runInContext('marketActivity.value?.up', context),
    state: () => vm.runInContext('marketDashboardConnectionState.value', context),
  }
}

test('Home connects, reconnects after interruption and stops retrying on unmount', () => {
  const home = mountHome()
  assert.equal(home.sockets.length, 1)
  assert.equal(home.sockets[0].url, 'ws://localhost/api/ws/market-dashboard')
  home.sockets[0].onopen()
  assert.equal(home.state(), 'Connected')
  home.sockets[0].close()
  assert.equal(home.state(), 'Reconnecting')
  assert.equal(home.timers.size, 1)
  home.reconnect()
  assert.equal(home.sockets.length, 2)
  assert.equal(home.sockets[1].url, home.sockets[0].url)
  home.unmount()
  assert.equal(home.timers.size, 0)
})

test('Home waits for both closing messages, restores on reload and reconnects at open', async (t) => {
  const storage = new Map<string, string>()
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => storage.get(key),
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
  })
  t.after(() => {
    if (original) Object.defineProperty(globalThis, 'localStorage', original)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const day = '2026-12-18'
  const resumeAt = Date.parse('2026-12-21T09:30:00+08:00')
  let now = Date.parse(day + 'T14:59:00+08:00')
  t.mock.method(Date, 'now', () => now)
  const home = mountHome()
  const socket = home.sockets[0]
  socket.onopen()
  const send = (type: string, data: object, close: object | null) =>
    socket.onmessage({ data: JSON.stringify({ type, data, close, cacheable: !!close }) })
  send('overview', { marketActivity: { up: 10 } }, null)
  assert.equal(home.closeDay(), '')
  const liveReload = mountHome()
  assert.equal(liveReload.up(), 10, 'live overview is visible before a new WebSocket message')
  assert.equal(liveReload.sockets.length, 1)
  liveReload.unmount()
  send('overview', { marketActivity: { up: 11 } }, null)
  assert.equal(home.up(), 11)
  assert.equal(readHomeSection('overview')?.data.marketActivity.up, 11)
  assert.equal(socket.closed, false)
  now += 60000
  socket.onmessage({ data: JSON.stringify({ type: 'insights', data: { fundFlow: [{ code: '600000' }], limitPools: { limitUp: [] } }, close: { day, resumeAt }, cacheable: false }) })
  const partialReload = mountHome()
  assert.equal(partialReload.up(), 11)
  assert.equal(partialReload.insights().fundFlow[0].code, '600000')
  assert.equal(partialReload.loadingFund(), false)
  assert.equal(partialReload.loadingPool(), false)
  const partialSocket = partialReload.sockets[0]
  const update = (data: object, preview = false) => partialSocket.onmessage({ data: JSON.stringify({ type: 'insights', data, preview }) })
  update({ fundFlow: [{ code: 'old' }], popularityRank: [{ code: 'new' }] }, true)
  assert.equal(partialReload.insights().fundFlow[0].code, '600000')
  assert.equal(partialReload.insights().popularityRank[0].code, 'new')
  update({ fundFlow: [], limitPools: { limitUp: [{ code: 'new' }] }, unavailable: ['fundFlow'] })
  assert.equal(partialReload.insights().fundFlow[0].code, '600000')
  assert.equal(partialReload.insights().limitPools.limitUp[0].code, 'new')
  update({ fundFlow: [] })
  assert.equal(partialReload.insights().fundFlow.length, 0)
  assert.equal(partialSocket.closed, false)
  partialReload.unmount()
  send('insights', { fundFlow: [{ code: '600000' }] }, { day, resumeAt })
  assert.equal(readClosingSession(), null)
  assert.equal(socket.closed, false)
  send('overview', { marketActivity: { up: 20 } }, { day, resumeAt })
  assert.equal(socket.closed, true)
  assert.equal(home.state(), 'Closed')
  assert.equal(home.timers.size, 1)
  home.unmount()
  assert.equal(home.timers.size, 0)
  const reload = mountHome()
  assert.equal(reload.sockets.length, 0)
  assert.equal(reload.up(), 20)
  assert.equal(reload.closeDay(), day)
  const bars = { sh000001: [{ date: day }] }
  const request = t.mock.fn(async () => bars)
  await loadIndexHistory(day, ['sh000001', 'sz399001'], request)
  assert.deepEqual(readIndexHistory(), bars)
  await loadIndexHistory(day, ['sh000001'], request)
  assert.equal(request.mock.callCount(), 2)
  assert.deepEqual(await loadIndexHistory(day, ['sh000001'], request), bars)
  assert.equal(request.mock.callCount(), 2)
  await loadIndexHistory('', ['sh000001'], request)
  assert.equal(request.mock.callCount(), 3)
  assert.deepEqual(readIndexHistory(), bars)
  assert.deepEqual(await loadIndexHistory('', ['sh000001'], async () => ({})), bars)
  const chartScript = readFileSync(new URL('../components/HomeIndexCharts.vue', import.meta.url), 'utf8')
    .match(/<script setup lang="ts">([\s\S]*?)<\/script>/)![1]
    .replace(/^import .*$/gm, '')
  const chartsMounted: (() => Promise<void>)[] = []
  const chartsUnmounted: Callback[] = []
  const chartProps = reactive({ closeDay: null as string | null, visibleSessions: 63, enabled: true })
  const chartTimers = new Map<number, { callback: () => Promise<void>; delay: number }>()
  let chartTimerId = 0
  let chartAttempts = 0
  const getMarketIndexHistory = t.mock.fn(async () => {
    if (++chartAttempts === 1) throw new Error('offline')
    return { data: { sh000001: [{ date: day, close: 3210 }] } }
  })
  const chartContext = vm.createContext({
    AbortController, computed, ref, watch, loadIndexHistory, readIndexHistory, withDailyChanges, getMarketIndexHistory,
    homeIndexHistoryRefreshMs,
    defineProps: () => chartProps,
    useI18n: () => ({ t: (key: string) => key }),
    onMounted: (callback: () => Promise<void>) => chartsMounted.push(callback),
    onBeforeUnmount: (callback: Callback) => chartsUnmounted.push(callback),
    setTimeout: (callback: () => Promise<void>, delay: number) => {
      chartTimers.set(++chartTimerId, { callback, delay })
      return chartTimerId
    },
    clearTimeout: (id: number) => chartTimers.delete(id),
  })
  const scope = effectScope()
  t.after(() => scope.stop())
  scope.run(() => vm.runInContext(ts.transpileModule(chartScript, {
    compilerOptions: { target: ts.ScriptTarget.ES2023 },
  }).outputText, chartContext))
  assert.equal(vm.runInContext('charts.value[0].bars.length', chartContext), 1)
  await chartsMounted[0]()
  assert.equal(getMarketIndexHistory.mock.callCount(), 1, 'index history refreshes independently of the dashboard socket')
  assert.equal(vm.runInContext('charts.value[0].bars.length', chartContext), 1)
  assert.equal(vm.runInContext('loading.value', chartContext), false)
  assert.equal(chartTimers.size, 1, 'live charts schedule a background refresh')
  const [chartTimer, scheduled] = chartTimers.entries().next().value!
  assert.equal(scheduled.delay, 600000)
  chartTimers.delete(chartTimer)
  await scheduled.callback()
  assert.equal(vm.runInContext('charts.value[0].latest.close', chartContext), 3210)
  assert.equal((readIndexHistory().sh000001[0] as { close?: number }).close, 3210)
  assert.equal(chartTimers.size, 1)
  chartProps.closeDay = day
  await nextTick()
  assert.equal(chartTimers.size, 0, 'closing stops live chart polling')
  chartProps.closeDay = ''
  await nextTick()
  await new Promise<void>(resolve => setImmediate(resolve))
  assert.equal(chartTimers.size, 1, 'opening resumes live chart polling')
  chartsUnmounted.forEach(callback => callback())
  assert.equal(chartTimers.size, 0)
  now = resumeAt
  reload.reconnect()
  assert.equal(reload.sockets.length, 1)
  assert.equal(readClosingSession(), null)
  const reopened = mountHome()
  assert.equal(reopened.up(), 20)
  assert.equal(reopened.loadingFund(), false)
  reopened.unmount()
  reload.unmount()
  clearHomeCache()
  assert.equal(storage.size, 0)
  storage.set('metrix:home:dashboard', JSON.stringify({
    day, resumeAt, overview: { marketActivity: { up: 12 } }, insights: { fundFlow: [] },
  }))
  const legacy = mountHome()
  assert.equal(legacy.up(), 12)
  assert.equal(legacy.loadingFund(), false)
  assert.equal(legacy.sockets.length, 1)
  legacy.unmount()
  clearHomeCache()
  now = Date.parse(day + 'T15:00:00+08:00')
  const partial = mountHome()
  const partialClosingSocket = partial.sockets[0]
  partialClosingSocket.onmessage({ data: JSON.stringify({
    type: 'overview', data: { marketActivity: { up: 12 } }, close: { day, resumeAt }, cacheable: true, retryAt: null
  }) })
  partialClosingSocket.onmessage({ data: JSON.stringify({
    type: 'insights', data: { fundFlow: [{ code: '600001' }] }, close: { day, resumeAt }, cacheable: false, retryAt: now + 60000
  }) })
  assert.equal(partialClosingSocket.closed, false)
  partialClosingSocket.onmessage({ data: JSON.stringify({
    type: 'insights', data: {}, fallback: true, close: { day, resumeAt }, cacheable: false, retryAt: null
  }) })
  assert.equal(partialClosingSocket.closed, true)
  assert.equal(partial.state(), 'Closed')
  assert.equal(partial.insights().fundFlow[0].code, '600001')
  partial.unmount()
  const pausedReload = mountHome()
  assert.equal(pausedReload.sockets.length, 0)
  assert.equal(pausedReload.state(), 'Closed')
  assert.equal(pausedReload.insights().fundFlow[0].code, '600001')
  now = resumeAt
  pausedReload.reconnect()
  assert.equal(pausedReload.sockets.length, 1)
  assert.equal(readClosingSession(), null)
  assert.equal(pausedReload.closeDay(), day, 'chart stays on the closing day until the server confirms trading')
  const holiday = { day, resumeAt: resumeAt + 86400000 }
  const holidaySocket = pausedReload.sockets[0]
  for (const type of ['overview', 'insights']) holidaySocket.onmessage({ data: JSON.stringify({
    type, data: {}, close: holiday, fallback: true, retryAt: null, cacheable: false
  }) })
  assert.equal(pausedReload.state(), 'Closed')
  assert.equal(pausedReload.closeDay(), day)
  assert.equal(holidaySocket.closed, true)
  now = holiday.resumeAt
  pausedReload.reconnect()
  pausedReload.sockets[1].onmessage({ data: JSON.stringify({
    type: 'overview', data: { marketActivity: { up: 25 } }, close: null, cacheable: false
  }) })
  assert.equal(pausedReload.closeDay(), '')
  assert.equal(pausedReload.up(), 25)
  pausedReload.unmount()
  clearHomeCache()
})
