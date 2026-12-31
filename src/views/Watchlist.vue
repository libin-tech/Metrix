<template>
  <main class="quant-page">
    <header class="workspace-page-header">
      <h1 class="workspace-title">{{ t('watchlist.title') }}</h1>
      <div class="quant-actions">
        <a-button :loading="loading || quotesLoading" @click="refresh"><ReloadOutlined />{{ t('marketWorkbench.refresh') }}</a-button>
        <WatchlistAdd :group-options="destinations" :group-id="Math.max(0, activeGroup)" @saved="loadList" />
      </div>
    </header>
    <section class="quant-panel">
      <header>
        <RadioGroup v-model:value="activeGroup" :aria-label="t('watchlist.group')" size="small" class="groups">
          <RadioButton v-for="group in filters" :key="group.value" :value="group.value">
            {{ group.label }} <span class="count">{{ counts.get(group.value) || 0 }}</span>
          </RadioButton>
        </RadioGroup>
        <div class="quant-actions">
          <a-button size="small" @click="editGroup()"><FolderAddOutlined />{{ t('watchlist.newGroup') }}</a-button>
          <template v-if="currentGroup">
            <a-button size="small" @click="editGroup(currentGroup)">{{ t('watchlist.rename') }}</a-button>
            <a-popconfirm :title="t('watchlist.confirmGroup', { name: currentGroup.name })" @confirm="deleteGroup(currentGroup.id)">
              <a-button size="small" danger>{{ t('watchlist.deleteGroup') }}</a-button>
            </a-popconfirm>
          </template>
        </div>
      </header>
      <a-alert v-if="listFailed || quotesFailed" type="warning" show-icon
        :message="t(listFailed ? 'watchlist.listFailed' : 'watchlist.quotesFailed')" />
      <a-table size="small" row-key="stockCode" :columns="columns" :data-source="pageRows" :loading="loading || sortingValuations"
        :sort-directions="['descend', 'ascend', 'descend']" @change="changeSort"
        :pagination="false" :scroll="{ x: 'max-content' }" :locale="{ emptyText: t('watchlist.empty') }">
        <template #headerCell="{ column }">
          <span v-if="column.key === 'returnPct'" :title="t('watchlist.returnHint')">{{ column.title }}</span>
          <span v-else-if="column.key === 'tier'" :title="t('marketWorkbench.valuation.method')">{{ column.title }}</span>
        </template>
        <template #bodyCell="{ column, record }">
          <RouterLink v-if="column.key === 'stock'" class="stock-link" target="_blank" rel="noopener noreferrer"
            :to="{ name: 'MarketWorkbench', query: { stock: record.stockCode } }">
            <strong>{{ record.stockName }}</strong><small>{{ record.stockCode }}</small>
          </RouterLink>
          <template v-else-if="column.key === 'lastPrice'">
            <span :title="[record.quote?.provider, record.quote?.asOf].filter(Boolean).join(' · ') || t('watchlist.noQuote')">{{ formatPrice(record.lastPrice) }}</span>
            <small v-if="record.quote?.source === 'daily'">{{ t('watchlist.daily', { date: record.quote.asOf }) }}</small>
          </template>
          <span v-else-if="column.key === 'returnPct' || column.key === 'changePct'" :class="changeClass(record[column.key])">
            {{ signedPercent(record[column.key]) }}
          </span>
          <span v-else-if="column.key === 'addedPrice'" :title="record.addedPriceTime">{{ formatPrice(record.addedPrice) }}</span>
          <template v-else-if="column.key === 'addedOn'">{{ record.addedOn }}</template>
          <template v-else-if="quoteFields.includes(column.key)">{{ formatPrice(record[column.key]) }}</template>
          <template v-else-if="column.key === 'group'">
            <a-dropdown :trigger="['click']">
              <a-button type="text" size="small" class="group-action" :aria-label="t('watchlist.move', { name: record.stockName })">
                <span>{{ record.group }}</span><DownOutlined />
              </a-button>
              <template #overlay>
                <a-menu :selected-keys="[String(record.groupId || 0)]" @click="rowAction(record, $event.key)">
                  <a-menu-item v-for="group in destinations" :key="String(group.value)">{{ group.label }}</a-menu-item>
                  <a-menu-divider /><a-menu-item key="remove" danger>{{ t('watchlist.remove') }}</a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
          </template>
          <span v-else :title="record.valuation?.date && t('marketWorkbench.valuation.source', { source: record.valuation.source, date: record.valuation.date })">
            <template v-if="column.key === 'tier'">{{ record.tier == null ? '—' : t('marketWorkbench.valuation.' + valuationTiers[record.tier]) }}</template>
            <template v-else-if="column.key === 'marketCap'">{{ record.marketCap == null ? '—' : currency.format(record.marketCap) }}</template>
            <template v-else>{{ formatPrice(record[column.key]) }}</template>
          </span>
        </template>
      </a-table>
      <a-pagination v-if="filtered.length > pageSize" v-model:current="page" :total="filtered.length"
        :page-size="pageSize" :show-size-changer="false" size="small" class="pagination" />
    </section>

    <a-modal v-model:open="groupOpen" :title="t(editingId ? 'watchlist.rename' : 'watchlist.newGroup')"
      :confirm-loading="saving" :ok-text="t('watchlist.save')" :ok-button-props="{ disabled: !groupName.trim() }" @ok="saveGroup">
      <a-input v-model:value="groupName" :maxlength="40" :placeholder="t('watchlist.groupName')"
        :aria-label="t('watchlist.groupName')" @press-enter="saveGroup" />
    </a-modal>
    <a-modal :open="!!removing" :title="t('watchlist.confirmRemove', { name: removing?.stockName })"
      :ok-text="t('watchlist.remove')" :ok-button-props="{ danger: true }" :confirm-loading="saving"
      @cancel="removing = undefined" @ok="removeStock" />
  </main>
</template>

<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RadioButton, RadioGroup } from 'ant-design-vue'
import { DownOutlined, FolderAddOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { watchlistApi, getMarketWorkbenchValuation } from '../api'
import WatchlistAdd from '../components/WatchlistAdd.vue'
import { readStoredJson, writeStoredJson } from '../composables/browserStorage'
import { changeClass, formatPrice, priceChangePct, signedPercent } from '../composables/dailyCandles'
import { priceTier, valuationTiers, type WatchGroup, type WatchQuote, type WatchStock, type StockValuation } from '../../shared/watchlist'

const { t, locale } = useI18n()
const stocks = ref<WatchStock[]>([])
const groups = ref<WatchGroup[]>([])
const quotes = ref<Record<string, WatchQuote>>({})
const valuations = ref<Record<string, StockValuation | null>>({})
const groupStorageKey = 'metrix:watchlist:active-group'
const savedGroup = readStoredJson<unknown>(groupStorageKey)
const activeGroup = ref(typeof savedGroup === 'number' && Number.isSafeInteger(savedGroup) && savedGroup >= -1 ? savedGroup : -1)
const currentGroup = computed(() => groups.value.find(group => group.id === activeGroup.value))
const destinations = computed(() => [
  { value: 0, label: t('watchlist.ungrouped') },
  ...groups.value.map(group => ({ value: group.id, label: group.name })),
])
const filters = computed(() => [{ value: -1, label: t('watchlist.all') }, ...destinations.value])
const groupNames = computed(() => new Map(destinations.value.map(group => [group.value, group.label])))
const counts = computed(() => {
  const totals = new Map([[-1, stocks.value.length]])
  for (const stock of stocks.value) {
    const key = stock.groupId || 0
    totals.set(key, (totals.get(key) || 0) + 1)
  }
  return totals
})
const filtered = computed(() => stocks.value.filter(stock => activeGroup.value < 0 || (stock.groupId || 0) === activeGroup.value))
const page = ref(1)
const pageSize = 20
watch(activeGroup, groupId => {
  page.value = 1
  writeStoredJson(groupStorageKey, groupId)
}, { flush: 'sync' })
watch(() => filtered.value.length, count => { page.value = Math.min(page.value, Math.max(1, Math.ceil(count / pageSize))) })
const currency = computed(() => new Intl.NumberFormat(locale.value, {
  style: 'currency', currency: 'CNY', currencyDisplay: 'narrowSymbol', notation: 'compact', maximumFractionDigits: 2,
}))
const rows = computed(() => filtered.value.map(stock => {
  const quote = quotes.value[stock.stockCode]
  const valuation = valuations.value[stock.stockCode]
  const tier = priceTier(quote?.lastPrice, valuation?.priceCutoffs)
  return {
    ...stock, quote, valuation, stock: stock.stockName, group: groupNames.value.get(stock.groupId || 0),
    changePct: quote?.changePct, returnPct: priceChangePct(quote?.lastPrice, stock.addedPrice),
    lastPrice: quote?.lastPrice, open: quote?.open, high: quote?.high, low: quote?.low,
    tier: tier == null ? null : valuationTiers.indexOf(tier),
    peTtm: valuation?.peTtm, pb: valuation?.pb, marketCap: valuation?.marketCap,
  }
}))
const quoteFields = ['open', 'high', 'low'] as const
const columnLabels = {
  stock: 'quant.stock', lastPrice: 'marketWorkbench.latestPrice', changePct: 'marketWorkbench.change',
  addedOn: 'watchlist.addedOn', addedPrice: 'watchlist.addedPrice', returnPct: 'watchlist.returnPct',
  open: 'marketWorkbench.open', high: 'marketWorkbench.high', low: 'marketWorkbench.low',
  pb: 'watchlist.pb', peTtm: 'marketWorkbench.valuation.peTtm', marketCap: 'marketWorkbench.valuation.marketCap',
  tier: 'watchlist.tier', group: 'watchlist.group',
} as const
type SortKey = keyof typeof columnLabels
type SortState = { columnKey: SortKey; order: 'ascend' | 'descend' }
const sortStorageKey = 'metrix:watchlist:sort'
const savedSort = readStoredJson<Partial<SortState>>(sortStorageKey)
const sorting = ref<SortState>()
if (typeof savedSort?.columnKey === 'string' && Object.hasOwn(columnLabels, savedSort.columnKey)
    && (savedSort.order === 'ascend' || savedSort.order === 'descend')) {
  sorting.value = { columnKey: savedSort.columnKey, order: savedSort.order }
}
const collator = computed(() => new Intl.Collator(locale.value, { numeric: true }))
const columns = computed(() => (Object.keys(columnLabels) as SortKey[]).map(key => ({
  key, title: t(columnLabels[key]), sorter: true,
  sortOrder: sorting.value?.columnKey === key ? sorting.value.order : null,
  ...(key === 'stock' ? { fixed: 'left' as const } : { align: 'right' as const }),
})))
function changeSort(_pagination: unknown, _filters: unknown, sorter: SortState) {
  sorting.value = { columnKey: sorter.columnKey, order: sorter.order }
  writeStoredJson(sortStorageKey, sorting.value)
  page.value = 1
}
const pageRows = computed(() => {
  const sort = sorting.value
  const ordered = sort ? [...rows.value].sort((a, b) => {
    const left = a[sort.columnKey]
    const right = b[sort.columnKey]
    if (left == null || right == null) return Number(left == null) - Number(right == null)
    const diff = typeof left === 'number' && typeof right === 'number'
      ? left - right : collator.value.compare(String(left), String(right))
    return sort.order === 'descend' ? -diff : diff
  }) : rows.value
  return ordered.slice((page.value - 1) * pageSize, page.value * pageSize)
})
const byValuation = computed(() => ['pb', 'peTtm', 'marketCap', 'tier'].includes(sorting.value?.columnKey ?? ''))
const valuationCodes = computed(() => (byValuation.value ? filtered.value : pageRows.value)
  .map(stock => stock.stockCode).sort().join(','))
const sortingValuations = computed(() => byValuation.value && filtered.value.some(stock => !(stock.stockCode in valuations.value)))

const loading = ref(false)
const listFailed = ref(false)
const quotesLoading = ref(false)
const quotesFailed = ref(false)
const revision = ref(0)
let listRequest = 0
async function loadList() {
  const request = ++listRequest
  loading.value = true
  try {
    const { data } = await watchlistApi.list()
    if (request !== listRequest) return
    groups.value = data.groups
    stocks.value = data.stocks
    if (activeGroup.value > 0 && !currentGroup.value) activeGroup.value = -1
    listFailed.value = false
  } catch {
    if (request === listRequest) listFailed.value = true
  } finally {
    if (request === listRequest) loading.value = false
  }
}
function refresh() {
  valuations.value = {}
  revision.value++
  return loadList()
}
onMounted(loadList)
onBeforeUnmount(() => { listRequest++ })
watch([() => stocks.value.map(row => row.stockCode).join(','), revision], async ([codes], _, onCleanup) => {
  quotes.value = {}
  quotesFailed.value = false
  quotesLoading.value = Boolean(codes)
  if (!codes) return
  const request = new AbortController()
  onCleanup(() => request.abort())
  try {
    const { data } = await watchlistApi.quotes(request.signal)
    if (!request.signal.aborted) quotes.value = data
  } catch {
    if (!request.signal.aborted) quotesFailed.value = true
  } finally {
    if (!request.signal.aborted) quotesLoading.value = false
  }
})
watch([valuationCodes, revision], async ([codes], _, onCleanup) => {
  const request = new AbortController()
  onCleanup(() => request.abort())
  const queue = String(codes).split(',').filter(code => code && !(code in valuations.value))
  async function worker() {
    while (queue.length && !request.signal.aborted) {
      const code = queue.shift()!
      const response = await getMarketWorkbenchValuation(code, request.signal).catch(() => null)
      if (!request.signal.aborted) valuations.value[code] = response?.data ?? null
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, queue.length) }, worker))
})

const groupOpen = ref(false)
const groupName = ref('')
const editingId = ref<number>()
const removing = ref<WatchStock>()
const saving = ref(false)
function editGroup(group?: WatchGroup) {
  editingId.value = group?.id
  groupName.value = group?.name ?? ''
  groupOpen.value = true
}
async function mutate(action: () => Promise<unknown>) {
  if (saving.value) return
  saving.value = true
  try {
    await action()
    await loadList()
  } catch {
    // The API interceptor displays the request error.
  } finally {
    saving.value = false
  }
}
function saveGroup() {
  const name = groupName.value.trim()
  if (!name) return
  return mutate(async () => {
    const result = editingId.value
      ? await watchlistApi.groups.update(editingId.value, { name })
      : await watchlistApi.groups.create({ name })
    activeGroup.value = result.data.id
    groupOpen.value = false
  })
}
function deleteGroup(id: number) {
  return mutate(() => watchlistApi.groups.remove(id))
}
function rowAction(stock: WatchStock, key: string) {
  if (key === 'remove') { removing.value = stock; return }
  return mutate(() => watchlistApi.move(stock.id, Number(key) || null))
}
function removeStock() {
  const stock = removing.value
  if (!stock) return
  return mutate(async () => {
    await watchlistApi.remove(stock.id)
    removing.value = undefined
  })
}
</script>

<style src="./quant/quant.css"></style>
<style scoped>
.groups { display: flex; flex-wrap: wrap; row-gap: 4px; max-width: 100%; }
.count, small { color: var(--workspace-muted); font-variant-numeric: tabular-nums; }
.count { font-size: .85em; margin-inline-start: 3px; }
.ant-table-wrapper { min-width: 0; }
:deep(.ant-table-cell) { white-space: nowrap; font-variant-numeric: tabular-nums; }
.stock-link { display: block; line-height: 1.3; }
small { display: block; font-size: 11px; }
.group-action { display: inline-flex; align-items: center; gap: 4px; max-width: 9em; }
.group-action span:first-child { overflow: hidden; text-overflow: ellipsis; }
.group-action .anticon { font-size: 9px; }
.pagination { margin-top: 12px; text-align: end; }
.positive { color: var(--theme-red); }
.negative { color: var(--theme-green); }
</style>
