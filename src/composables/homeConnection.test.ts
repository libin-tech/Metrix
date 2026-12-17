import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { computed, ref } from 'vue'
import { readDashboard, saveDashboard, clearHomeCache, loadIndexHistory } from './homeCache.ts'
import { getUpdatedMarketTurnover } from './marketData.ts'
import { useTheme } from './useTheme.ts'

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
    readDashboard,
    saveDashboard,
    getUpdatedMarketTurnover,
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
  now += 60000
  send('insights', { fundFlow: [{ code: '600000' }] }, { day, resumeAt })
  assert.equal(readDashboard(), null)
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
  await loadIndexHistory(day, ['sh000001'], request)
  assert.equal(request.mock.callCount(), 2)
  assert.deepEqual(await loadIndexHistory(day, ['sh000001'], request), bars)
  assert.equal(request.mock.callCount(), 2)
  await loadIndexHistory('', ['sh000001'], request)
  assert.equal(request.mock.callCount(), 3)
  now = resumeAt
  reload.reconnect()
  assert.equal(reload.sockets.length, 1)
  assert.equal(readDashboard(), null)
  reload.unmount()
  clearHomeCache()
  assert.equal(storage.size, 0)
})
