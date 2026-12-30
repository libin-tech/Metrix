import { onBeforeUnmount, onMounted, ref } from 'vue'
import { watchlistApi } from '../api'

export function useWatchedStocks() {
  const watchedCodes = ref(new Set<string>())
  let request: AbortController | undefined

  async function refresh() {
    request?.abort()
    const current = new AbortController()
    request = current
    try {
      const { data } = await watchlistApi.list({ signal: current.signal, silent: true })
      if (!current.signal.aborted) watchedCodes.value = new Set(data.stocks.map(stock => stock.stockCode))
    } catch {
      // Keep the last confirmed membership until the next refresh.
    } finally {
      if (request === current) request = undefined
    }
  }

  function markWatched(stockCode: string) {
    watchedCodes.value.add(stockCode)
    if (request) void refresh()
  }

  onMounted(() => {
    void refresh()
    window.addEventListener('focus', refresh)
  })
  onBeforeUnmount(() => {
    window.removeEventListener('focus', refresh)
    request?.abort()
    request = undefined
  })
  return { watchedCodes, markWatched }
}
