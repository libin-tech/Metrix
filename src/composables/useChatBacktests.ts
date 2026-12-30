import { computed, onBeforeUnmount, ref, watch } from 'vue'
import type { BacktestParams, BacktestResult } from '../../shared/quant'
import { quantApi } from '../api'

export type ChatJob = {
  id: number
  params: BacktestParams & { chatRevision?: string; variant?: string; batchId?: string }
  status: string
  progress?: number
  total?: number
  coverage?: BacktestResult['coverage']
  incompleteDays?: number
  metrics?: BacktestResult['metrics']
  error?: string
}
export function running(job?: ChatJob) {
  return job?.status === 'queued' || job?.status === 'running'
}

// All strategy cards in the open conversation share one request and polling timer.
export function useChatBacktests(revisions: () => string[]) {
  const jobs = ref<ChatJob[]>([])
  const latest = computed(() => {
    const result = new Map<string, ChatJob>()
    for (const job of jobs.value) {
      const key = job.params.chatRevision
      if (key && (result.get(key)?.id ?? 0) < job.id) result.set(key, job)
    }
    return result
  })
  let version = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  function stop() {
    version++
    clearTimeout(timer)
  }
  async function reload() {
    stop()
    const request = version
    const keys = new Set(revisions())
    if (!keys.size) return
    try {
      const { data } = await quantApi.tasks('backtest')
      if (request !== version) return
      jobs.value = data
      if (
        jobs.value.some((job) => job.params.chatRevision && keys.has(job.params.chatRevision) && running(job))
      )
        timer = setTimeout(reload, 2000)
    } catch {
      /* Errors are reported by the API interceptor. */
    }
  }
  watch(() => revisions().join(','), reload, { immediate: true })
  onBeforeUnmount(stop)
  return { jobs, latest, reload }
}
