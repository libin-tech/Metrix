import { computed, shallowRef, watch, type Ref, type ShallowRef } from 'vue'
import { getResearchSnapshot, marketDataRevision } from '../api'
import type { ResearchData, ResearchSnapshot, ResearchSnapshotFeed } from '../../shared/research'

type SnapshotState<T> =
  | { status: 'checking' | 'loading' | 'failed' }
  | { status: 'ready'; snapshot: ResearchSnapshot<T> }

const maxStocks = 64

export function researchSnapshot<K extends ResearchSnapshotFeed>(feed: K) {
  type Entry = ShallowRef<SnapshotState<ResearchData[K]>>
  const entries = new Map<string, Entry>()

  async function read(code: string, entry: Entry, period?: string) {
    try {
      const { data } = await getResearchSnapshot(feed, code, 'only', period)
      if (data) {
        entry.value = { status: 'ready', snapshot: data }
        return
      }
      entry.value = { status: 'loading' }
      const { data: snapshot } = await getResearchSnapshot(feed, code, 'load', period)
      entry.value = snapshot ? { status: 'ready', snapshot } : { status: 'failed' }
    } catch {
      entry.value = { status: 'failed' }
    }
  }

  function entryFor(code: string, period?: string) {
    const key = period ? code + ':' + period : code
    const entry = entries.get(key)
    const state = entry?.value
    if (state?.status === 'checking' || state?.status === 'loading') return entry
    if (state?.status === 'ready' && state.snapshot.expiresAt > Date.now()) return entry
    entries.delete(key)
    if (entries.size >= maxStocks) entries.delete(entries.keys().next().value!)
    const fresh = shallowRef<SnapshotState<ResearchData[K]>>({ status: 'checking' })
    entries.set(key, fresh)
    void read(code, fresh, period)
    return fresh
  }

  const usesMarketConfig = feed === 'financials' || feed === 'quote'
  if (usesMarketConfig) watch(marketDataRevision, () => entries.clear(), { flush: 'sync' })
  return (code: Ref<string>, period?: Ref<string>) => {
    const active = shallowRef<Entry>()
    function select() {
      active.value = code.value && (!period || period.value) ? entryFor(code.value, period?.value) : undefined
    }
    const sources = [code]
    if (period) sources.push(period)
    watch(usesMarketConfig ? [...sources, marketDataRevision] : sources, select, { immediate: true })
    const state = computed(() => active.value?.value)
    return {
      result: computed(() => state.value?.status === 'ready' ? state.value.snapshot.data : undefined),
      checking: computed(() => state.value?.status === 'checking'),
      pending: computed(() => state.value?.status === 'loading'),
      failed: computed(() => state.value?.status === 'failed'),
      reload: select,
    }
  }
}

export const useResearchFinancials = researchSnapshot('financials')
export const useResearchQuote = researchSnapshot('quote')
export const useResearchStrengthHistory = researchSnapshot('strengthHistory')
export const useResearchValuation = researchSnapshot('valuation')
export const useResearchDividendHistory = researchSnapshot('dividendHistory')
