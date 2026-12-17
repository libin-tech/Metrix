import { onUnmounted, ref } from 'vue'
import { searchStocks } from '../api'

interface StockMatch {
  stockCode: string
  stockName: string
  market: string
}

export function useStockSearch() {
  const stockOptions = ref<{ value: string; label: string }[]>([])
  let timer: ReturnType<typeof setTimeout>
  let request: AbortController | undefined

  function cancel() {
    clearTimeout(timer)
    request?.abort()
  }

  function handleStockSearch(value: string) {
    cancel()
    stockOptions.value = []
    if (!value?.trim()) return
    timer = setTimeout(async () => {
      const controller = new AbortController()
      request = controller
      try {
        const { data } = await searchStocks(value, controller.signal)
        if (controller.signal.aborted) return
        stockOptions.value = data.map((s: StockMatch) => ({
          value: s.stockCode,
          label: `${s.stockCode} - ${s.stockName} (${s.market})`,
        }))
      } catch {
        // The API interceptor reports search failures.
      }
    }, 200)
  }

  onUnmounted(cancel)
  return { stockOptions, handleStockSearch }
}
