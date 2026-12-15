import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
import { computed, ref } from 'vue'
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
    onclose?: Callback
    constructor(readonly url: string) {
      sockets.push(this)
    }
    close() {
      this.onclose?.()
    }
  }
  const context = vm.createContext({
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
