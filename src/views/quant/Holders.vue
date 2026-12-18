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
              <template v-else-if="column.key === 'marketValue'">{{ fmt(record.marketValue) }}</template>
            </template>
          </a-table>
        </a-tab-pane>
        <a-tab-pane key="rankings" :tab="t('quant.smartMoney')">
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
                  ><span v-else-if="column.key === 'marketValue'">{{
                    fmt(record.marketValue)
                  }}</span></template
                >
              </a-table>
            </section>
          </div>
        </a-tab-pane>
        <a-tab-pane key="advanced" :tab="t('quant.advanced')">
          <div class="quant-form">
            <label class="quant-field"
              ><span>{{ t('quant.holderType') }}</span
              ><a-select allow-clear v-model:value="query.type" :options="types"
            /></label>
            <label class="quant-field"
              ><span>{{ t('quant.change') }}</span
              ><a-select allow-clear v-model:value="query.status" :options="changes"
            /></label>
            <label class="quant-field"
              ><span>{{ t('quant.industry') }}</span
              ><a-select allow-clear show-search v-model:value="query.industry" :options="industries"
            /></label>
            <label v-for="key in numericKeys" :key="key" class="quant-field"
              ><span>{{ t('quant.' + key) }}</span
              ><a-input-number v-model:value="query[key]" :min="0"
            /></label>
          </div>
          <div class="quant-actions" style="margin-block: 12px">
            <a-button type="primary" @click="load" :loading="loading">{{ t('quant.screen') }}</a-button
            ><a-button @click="exportRows">{{ t('quant.export') }}</a-button>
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
              ><span v-else-if="['marketValue', 'ratio'].includes(column.key)">{{
                fmt(record[column.key])
              }}</span></template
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
          <section class="quant-panel">
            <header>
              <h2>{{ t('quant.holderTrend') }}</h2>
            </header>
            <ResearchChart :options="trendChart" :label="t('quant.holderTrend')" />
          </section>
          <a-table
            :data-source="detail.records"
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
              <template v-else-if="['shares', 'ratio', 'marketValue'].includes(column.key)">{{
                fmt(record[column.key])
              }}</template>
            </template>
          </a-table>
          <a-table :data-source="detail.returns" :columns="returnColumns" size="small" :scroll="{ x: 500 }" />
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
}>({})
const numericKeys = ['minRatio', 'maxRatio', 'minValue', 'maxValue', 'minCount'] as const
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
])
const rankColumns = computed(() => [
  col('stock'),
  col('count'),
  col('marketValue'),
  { ...col('holders', 'ownedBy'), ellipsis: true },
])
const stockColumns = computed(() => [
  col('stock'),
  col('industry'),
  col('count'),
  col('ratio'),
  col('marketValue'),
  col('changes', 'increases'),
  col('decreased', 'decreases'),
  col('holders', 'ownedBy'),
])
const detailColumns = computed(() => [
  col('stock'),
  col('period'),
  col('disclosed'),
  col('shares'),
  col('ratio'),
  col('marketValue'),
  col('status', 'change'),
])
const returnColumns = computed(() => [
  col('code'),
  col('period'),
  col('disclosed'),
  col('return20'),
  col('return60'),
])
const trendChart = computed(() => ({
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: detail.value?.trend.map((r) => r.period) },
  yAxis: { type: 'value' },
  grid: { left: 50, right: 15, bottom: 40, top: 20 },
  series: [
    { type: 'line', areaStyle: { opacity: 0.12 }, data: detail.value?.trend.map((r) => r.marketValue) },
  ],
}))
async function load() {
  loading.value = true
  try {
    const named = watches.value.find((r) => r.alias && r.alias === query.keyword)
    data.value = (
      await quantApi.holders({ ...query, keyword: named?.name || query.keyword || undefined })
    ).data
    query.period = data.value.period
  } finally {
    loading.value = false
  }
}
async function openHolder(name: string) {
  drawer.value = true
  holderName.value = name
  alias.value = watches.value.find((r) => r.name === name)?.alias ?? ''
  detail.value = undefined
  detailLoading.value = true
  try {
    detail.value = (await quantApi.holder(name)).data
  } finally {
    detailLoading.value = false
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
