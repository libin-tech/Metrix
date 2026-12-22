<template>
  <div class="quant-stack">
    <a-alert type="info" show-icon :message="t('quant.holderNote')" />
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.holders') }}</h2>
        <a-select
          v-model:value="query.period"
          :options="periods"
          style="min-width: 150px"
          :placeholder="t('quant.period')"
          @change="load"
        />
      </header>
      <a-tabs v-model:active-key="tab">
        <a-tab-pane key="lookup" :tab="t('quant.holderQuery')">
          <div class="quant-actions">
            <a-input-search
              v-model:value="query.keyword"
              :placeholder="t('quant.holderSearch')"
              style="max-width: 300px"
              allow-clear
              @search="load"
            />
            <a-button
              v-for="record in watches"
              :key="record.id"
              size="small"
              @click="openHolder(record.name)"
              >{{ record.alias || record.name }}</a-button
            >
            <a-select
              v-model:value="query.type"
              allow-clear
              :placeholder="t('quant.holderType')"
              :options="types"
              style="min-width: 160px"
              @change="load"
            />
            <a-checkbox v-model:checked="performanceEnabled" @change="load">{{
              t('quant.holderPerformance')
            }}</a-checkbox>
          </div>
          <a-table
            :data-source="data?.holders ?? []"
            :columns="holderColumns"
            :loading="loading"
            row-key="name"
            size="small"
            :scroll="{ x: 'max-content' }"
            :pagination="{ pageSize: 20 }"
          >
            <template #bodyCell="{ column, record }">
              <a-button v-if="column.key === 'name'" type="link" @click="openHolder(record.name)">{{
                record.name
              }}</a-button>
              <template v-else-if="column.key === 'type'">{{
                t('quant.typeLabels.' + record.type)
              }}</template>
              <template v-else-if="['marketValue', 'winRate', 'samples'].includes(column.key)">{{
                fmt(record[column.key])
              }}</template>
            </template>
          </a-table>
        </a-tab-pane>
        <a-tab-pane key="rankings" :tab="t('quant.smartMoney')">
          <div class="quant-actions">
            <a-checkbox v-model:checked="individualOnly" @change="load">{{
              t('quant.individualOnly')
            }}</a-checkbox>
            <a-checkbox v-model:checked="performanceEnabled" @change="load">{{
              t('quant.holderPerformance')
            }}</a-checkbox>
          </div>
          <div class="quant-two">
            <section v-for="(rows, key) in data?.rankings ?? {}" :key="key" class="quant-panel">
              <header>
                <h3>{{ t('quant.rankings.' + key) }}</h3>
              </header>
              <a-table
                size="small"
                :data-source="rows"
                :columns="rankColumns"
                row-key="code"
                :pagination="{ pageSize: 8 }"
                :scroll="{ x: 420 }"
              >
                <template #bodyCell="{ column, record }"
                  ><RouterLink
                    v-if="column.key === 'stock'"
                    :to="{ path: '/deep-research', query: { stock: record.code } }"
                    >{{ record.name }}</RouterLink
                  ><span v-else-if="['marketValue', 'changeValue', 'ratio'].includes(column.key)">{{
                    fmt(record[column.key])
                  }}</span></template
                >
              </a-table>
            </section>
          </div>
          <div class="quant-two">
            <section v-for="(rows, key) in data?.investorRankings ?? {}" :key="key" class="quant-panel">
              <header>
                <h3>{{ t('quant.investorRankings.' + key) }}</h3>
              </header>
              <a-table
                :data-source="rows"
                :columns="holderColumns"
                row-key="name"
                size="small"
                :pagination="false"
                :scroll="{ x: 'max-content' }"
              >
                <template #bodyCell="{ column, record }">
                  <a-button v-if="column.key === 'name'" type="link" @click="openHolder(record.name)">{{
                    record.name
                  }}</a-button>
                  <span v-else-if="column.key === 'type'">{{ t('quant.typeLabels.' + record.type) }}</span>
                  <span v-else-if="['marketValue', 'winRate', 'samples'].includes(column.key)">{{
                    fmt(record[column.key])
                  }}</span>
                </template>
              </a-table>
            </section>
          </div>
        </a-tab-pane>
        <a-tab-pane key="advanced" :tab="t('quant.advanced')">
          <div class="quant-actions">
            <a-button
              v-for="preset in holderPresets"
              :key="preset.key"
              size="small"
              @click="applyPreset(preset)"
            >
              {{ t('quant.holderPresets.' + preset.key) }}
            </a-button>
          </div>
          <div class="quant-form">
            <label class="quant-field"
              ><span>{{ t('quant.holderType') }}</span
              ><a-select mode="multiple" allow-clear v-model:value="advancedTypes" :options="types"
            /></label>
            <label class="quant-field"
              ><span>{{ t('quant.change') }}</span
              ><a-select mode="multiple" allow-clear v-model:value="advancedStatuses" :options="changes"
            /></label>
            <label class="quant-field"
              ><span>{{ t('quant.industry') }}</span
              ><a-select
                mode="multiple"
                allow-clear
                show-search
                v-model:value="advancedIndustries"
                :options="industries"
            /></label>
            <label class="quant-field"
              ><span>{{ t('quant.sort') }}</span>
              <a-select v-model:value="query.sort" :options="sortOptions" />
            </label>
            <label v-for="key in numericKeys" :key="key" class="quant-field"
              ><span>{{ t('quant.' + key) }}</span
              ><a-input-number v-model:value="query[key]" :min="0"
            /></label>
          </div>
          <div class="quant-actions" style="margin-block: 12px">
            <a-button type="primary" @click="load" :loading="loading">{{
              t('quant.screen')
            }}</a-button><a-button @click="exportRows">{{ t('quant.export') }}</a-button>
          </div>
          <a-table
            :data-source="data?.stocks ?? []"
            :columns="stockColumns"
            size="small"
            row-key="code"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record }"
              ><RouterLink
                v-if="column.key === 'stock'"
                :to="{ path: '/deep-research', query: { stock: record.code } }"
                >{{ record.name }}</RouterLink
              ><span
                v-else-if="
                  ['marketValue', 'ratio', 'marketCap', 'changeValue', 'holderDeclinePeriods'].includes(
                    column.key,
                  )
                "
                >{{ fmt(record[column.key]) }}</span
              ></template
            >
          </a-table>
        </a-tab-pane>
      </a-tabs>
    </section>
    <a-drawer :open="drawer" @close="drawer = false" :title="holderName" :width="'min(900px,100vw)'">
      <a-spin :spinning="detailLoading">
        <section class="quant-stack" v-if="detail">
          <div class="quant-actions">
            <a-input
              v-model:value="alias"
              :placeholder="t('quant.alias')"
              style="max-width: 180px"
            /><a-button v-if="!watched" type="primary" @click="watchHolder">{{ t('quant.watch') }}</a-button
            ><a-button v-else @click="unwatchHolder">{{ t('quant.unwatch') }}</a-button>
          </div>
          <a-alert type="info" :message="t('quant.holderCostNote')" show-icon />
          <div class="quant-metrics">
            <div v-for="item in holderMetrics" :key="item.key" class="quant-metric">
              <span>{{ t('quant.' + item.key) }}</span>
              <strong>{{ fmt(item.value) }}</strong>
            </div>
          </div>
          <section class="quant-panel">
            <header>
              <h2>{{ t('quant.holderTrend') }}</h2>
            </header>
            <ResearchChart :options="trendChart" :label="t('quant.holderTrend')" />
          </section>
          <section v-if="detail.summary?.industries?.length" class="quant-panel">
            <header>
              <h2>{{ t('quant.holderIndustryDistribution') }}</h2>
            </header>
            <ResearchChart :options="industryChart" :label="t('quant.holderIndustryDistribution')" />
          </section>
          <div class="quant-actions">
            <span>{{ t('quant.period') }}</span>
            <a-select v-model:value="detailPeriod" :options="detailPeriods" />
          </div>
          <a-table
            :data-source="detailRecords"
            :row-key="(record) => record.code + record.period"
            :columns="detailColumns"
            size="small"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record }">
              <RouterLink
                v-if="column.key === 'stock'"
                :to="{ path: '/deep-research', query: { stock: record.code } }"
                >{{ record.name }}</RouterLink
              >
              <template v-else-if="column.key === 'status'">{{
                t('quant.changeLabels.' + record.status)
              }}</template>
              <template
                v-else-if="
                  [
                    'shares',
                    'ratio',
                    'marketValue',
                    'latestValue',
                    'intervalVwap',
                    'estimatedCost',
                    'estimatedReturn',
                    'changePct',
                    'rank',
                    'latestPrice',
                  ].includes(column.key)
                "
                >{{ fmt(record[column.key]) }}</template
              >
            </template>
          </a-table>
          <section class="quant-panel">
            <header>
              <h2>{{ t('quant.holderEventStats') }}</h2>
            </header>
            <a-table
              :data-source="detail.eventStats"
              :columns="eventColumns"
              row-key="horizon"
              :pagination="false"
              size="small"
              :scroll="{ x: 'max-content' }"
            >
              <template #bodyCell="{ column, record }">
                <span v-if="column.key === 'horizon'">{{ t('quant.eventHorizons.' + record.horizon) }}</span>
                <span v-else>{{ fmt(record[column.key]) }}</span>
              </template>
            </a-table>
            <a-table
              :data-source="detail.returns"
              :columns="returnColumns"
              :row-key="(record) => record.code + record.period"
              size="small"
              :scroll="{ x: 'max-content' }"
            >
              <template #bodyCell="{ column, record }"
                ><span v-if="column.key.startsWith('return')">{{ fmt(record[column.key]) }}</span></template
              >
            </a-table>
          </section>
        </section>
      </a-spin>
    </a-drawer>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { quantApi } from '../../api'
import ResearchChart from '../../components/ResearchChart.vue'
import { fmt, csv } from './format'
const { t } = useI18n(),
  tab = ref('lookup'),
  data = ref<any>(),
  loading = ref(false),
  drawer = ref(false),
  detailLoading = ref(false),
  holderName = ref(''),
  detail = ref<any>(),
  alias = ref(''),
  watches = ref<any[]>([])
const performanceEnabled = ref(false)
const individualOnly = ref(false)
const advancedTypes = ref<string[]>([])
const advancedStatuses = ref<string[]>([])
const advancedIndustries = ref<string[]>([])
const detailPeriod = ref<string>()
const holderPresets = [
  { key: 'increase', types: [], statuses: ['increase', 'new'], sort: 'changeValue' },
  { key: 'decrease', types: [], statuses: ['decrease'], sort: 'changeValue' },
  { key: 'new', types: [], statuses: ['new'], sort: 'count', minCount: 2 },
  { key: 'individual', types: ['individual'], statuses: ['increase', 'new'], sort: 'count', minCount: 2 },
  { key: 'national', types: ['national'], statuses: [], sort: 'marketValue' },
]
const sortOptions = computed(() =>
  ['changes', 'decreased', 'marketValue', 'changeValue', 'count', 'ratio', 'marketCap'].map((value) => ({
    value,
    label: t('quant.holderSort.' + value),
  })),
)
const watched = computed(() => watches.value.find((r) => r.name === holderName.value))
const query = reactive<{
  period?: string
  keyword?: string
  type?: string
  status?: string
  industry?: string
  minRatio?: number
  maxRatio?: number
  minValue?: number
  maxValue?: number
  minCount?: number
  minMarketCap?: number
  maxMarketCap?: number
  minDeclinePeriods?: number
  sort?: string
}>({ sort: 'changes' })
const numericKeys = [
  'minRatio',
  'maxRatio',
  'minValue',
  'maxValue',
  'minCount',
  'minMarketCap',
  'maxMarketCap',
  'minDeclinePeriods',
] as const
const periods = computed(() => data.value?.periods.map((value) => ({ value, label: value })) ?? [])
const industries = computed(() => data.value?.industries.map((value) => ({ value, label: value })) ?? [])
const types = computed(() =>
  ['individual', 'private', 'fund', 'national', 'foreign', 'insurance', 'institution', 'other'].map(
    (value) => ({ value, label: t('quant.typeLabels.' + value) }),
  ),
)
const changes = computed(() =>
  ['new', 'increase', 'decrease', 'unchanged', 'exit', 'unknown'].map((value) => ({
    value,
    label: t('quant.changeLabels.' + value),
  })),
)
const col = (key: string, label = key) => ({ key, dataIndex: key, title: t('quant.' + label) })
const holderColumns = computed(() => [
  col('name', 'holder'),
  col('type', 'holderType'),
  col('marketValue'),
  col('count', 'holderCount'),
  col('increases'),
  col('decreases'),
  col('period'),
  ...(performanceEnabled.value ? [col('winRate', 'holderWinRate'), col('samples', 'eventSamples')] : []),
])
const rankColumns = computed(() => [
  col('stock'),
  col('count'),
  col('marketValue'),
  col('changeValue'),
  col('ratio'),
  { ...col('holders', 'ownedBy'), ellipsis: true },
])
const stockColumns = computed(() => [
  col('stock'),
  col('industry'),
  col('count'),
  col('ratio'),
  col('marketValue'),
  col('marketCap'),
  col('changeValue'),
  col('holderDeclinePeriods'),
  col('changes', 'increases'),
  col('decreased', 'decreases'),
  col('holders', 'ownedBy'),
])
const detailColumns = computed(() => [
  col('stock'),
  col('period'),
  col('disclosed'),
  col('industry'),
  col('rank', 'holderRank'),
  col('shares'),
  col('ratio'),
  col('marketValue'),
  col('latestValue', 'latestHoldingValue'),
  col('latestPrice'),
  col('latestDate', 'dataTime'),
  col('status', 'change'),
  col('changePct', 'holdingChangePct'),
  col('intervalVwap'),
  col('estimatedCost'),
  col('estimatedReturn'),
])
const returnColumns = computed(() => [
  col('code'),
  col('period'),
  col('disclosed'),
  col('entryDate'),
  col('return20'),
  col('return60'),
  col('return1M'),
  col('return3M'),
  col('return6M'),
  col('return12M'),
])
const eventColumns = computed(() => [
  col('horizon', 'holdingHorizon'),
  col('samples', 'eventSamples'),
  col('winRate', 'eventWinRate'),
  col('averageReturn'),
  col('bestReturn'),
  col('worstReturn'),
])
const holderMetrics = computed(() => [
  { key: 'period', value: detail.value?.summary?.latestPeriod },
  { key: 'holderCount', value: detail.value?.summary?.count },
  { key: 'latestHoldingValue', value: detail.value?.summary?.marketValue },
  { key: 'estimatedReturn', value: detail.value?.summary?.estimatedReturn },
  { key: 'costCoverage', value: detail.value?.summary?.costCoverage },
  { key: 'eventCount', value: detail.value?.summary?.events },
])
const detailPeriods = computed(() =>
  [...new Set<string>((detail.value?.records ?? []).map((row) => row.period))].map((value) => ({
    value,
    label: value,
  })),
)
const detailRecords = computed(
  () => detail.value?.records.filter((row) => row.period === detailPeriod.value) ?? [],
)
const industryChart = computed(() => ({
  tooltip: { trigger: 'item' },
  series: [
    {
      type: 'pie',
      radius: ['30%', '65%'],
      data: (detail.value?.summary?.industries ?? [])
        .filter((row) => row.marketValue != null && row.marketValue > 0)
        .map((row) => ({ name: row.industry || t('quant.unknownIndustry'), value: row.marketValue })),
    },
  ],
}))
const trendChart = computed(() => ({
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: detail.value?.trend.map((r) => r.period) },
  yAxis: { type: 'value' },
  grid: { left: 50, right: 15, bottom: 40, top: 20 },
  series: [
    { type: 'line', areaStyle: { opacity: 0.12 }, data: detail.value?.trend.map((r) => r.marketValue) },
  ],
}))
function applyPreset(preset: (typeof holderPresets)[number]) {
  advancedTypes.value = [...preset.types]
  advancedStatuses.value = [...preset.statuses]
  advancedIndustries.value = []
  for (const key of numericKeys) query[key] = undefined
  query.minCount = preset.minCount
  query.sort = preset.sort
  void load()
}
let loadVersion = 0
async function load() {
  const version = ++loadVersion
  loading.value = true
  try {
    const named = watches.value.find((r) => r.alias && r.alias === query.keyword)
    const params =
      tab.value === 'advanced'
        ? {
            ...query,
            keyword: undefined,
            type: undefined,
            types: advancedTypes.value.join(',') || undefined,
            statuses: advancedStatuses.value.join(',') || undefined,
            industries: advancedIndustries.value.join(',') || undefined,
          }
        : {
            period: query.period,
            keyword: tab.value === 'lookup' ? named?.name || query.keyword || undefined : undefined,
            type: tab.value === 'lookup' ? query.type : individualOnly.value ? 'individual' : undefined,
            performance: performanceEnabled.value ? 'true' : undefined,
          }
    const result = (await quantApi.holders(params)).data
    if (version !== loadVersion) return
    data.value = result
    query.period = result.period
  } finally {
    if (version === loadVersion) loading.value = false
  }
}
async function openHolder(name: string) {
  drawer.value = true
  holderName.value = name
  alias.value = watches.value.find((r) => r.name === name)?.alias ?? ''
  detail.value = undefined
  detailLoading.value = true
  try {
    const result = (await quantApi.holder(name)).data
    if (holderName.value !== name) return
    detail.value = result
    detailPeriod.value = result.summary?.latestPeriod ?? result.records[0]?.period
  } finally {
    if (holderName.value === name) detailLoading.value = false
  }
}
function exportRows() {
  csv(
    'holder-screen',
    stockColumns.value.map((c) => c.title),
    data.value?.stocks.map((r) => stockColumns.value.map((c) => (c.key === 'stock' ? r.name : r[c.key]))) ??
      [],
  )
}
watch(tab, () => {
  if (tab.value === 'lookup') {
    query.status = undefined
    query.industry = undefined
    for (const key of numericKeys) query[key] = undefined
  }
  if (tab.value === 'rankings') {
    query.keyword = undefined
    query.type = undefined
  }
  void load()
})
async function loadWatches() {
  watches.value = (await quantApi.holderWatches()).data
}
async function watchHolder() {
  await quantApi.watchHolder({ name: holderName.value, alias: alias.value })
  await loadWatches()
}
async function unwatchHolder() {
  if (watched.value) {
    await quantApi.unwatchHolder(watched.value.id)
    await loadWatches()
  }
}
onMounted(async () => {
  await loadWatches()
  await load()
})
</script>
