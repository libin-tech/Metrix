import { shallowRef, watch, type Ref } from 'vue'
import { getResearchFeed } from '../api'
import type { ResearchData, ResearchFeed } from '../../shared/research'

export function useResearchFeed<K extends ResearchFeed>(feed: Ref<K>, code: Ref<string>) {
  const result = shallowRef<ResearchData[K]>()
  const pending = shallowRef(false)
  const failed = shallowRef(false)
  const revision = shallowRef(0)
  watch([feed, code, revision], async ([source, ticker], _, onCleanup) => {
    result.value = undefined
    failed.value = false
    pending.value = false
    if (!ticker) return

    const request = new AbortController()
    onCleanup(() => request.abort())
    pending.value = true
    try {
      const { data } = await getResearchFeed(source, ticker, request.signal)
      if (request.signal.aborted) return
      result.value = data
    } catch {
      if (!request.signal.aborted) failed.value = true
    } finally {
      if (!request.signal.aborted) pending.value = false
    }
  }, { immediate: true })

  return { result, pending, failed, reload: () => revision.value++ }
}
