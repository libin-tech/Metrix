<template>
  <div class="quant-stack">
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.capitalFlows') }}</h2>
      </header>
      <p class="quant-muted">{{ t('quant.flow.description') }}</p>
      <div class="quant-form">
        <label class="quant-field">
          <span>{{ t('quant.start') }}</span>
          <a-input v-model:value="start" type="date" />
        </label>
        <label class="quant-field">
          <span>{{ t('quant.end') }}</span>
          <a-input v-model:value="end" type="date" />
        </label>
        <label class="quant-field">
          <span>{{ t('quant.flow.marginStock') }}</span>
          <StockSearchSelect v-model="stock" :label="t('quant.flow.marginStock')" />
        </label>
      </div>
      <div class="quant-actions" style="margin-top: 12px">
        <a-button type="primary" :disabled="!validRange" :loading="loading" @click="load">{{
          t('quant.screen')
        }}</a-button>
        <a-button @click="historic">{{ t('quant.flow.historic') }}</a-button>
      </div>
    </section>
    <a-alert v-if="failed" type="error" :message="t('quant.flow.failed')" show-icon />
    <template v-if="result">
      <section class="quant-panel">
        <header>
          <h2>{{ t('quant.flow.connect') }}</h2>
          <a-button :disabled="!result.connect.length" @click="exportConnect">{{
            t('quant.export')
          }}</a-button>
        </header>
        <a-alert type="info" :message="t('quant.flow.disclosureNote')" show-icon />
        <a-alert
          v-if="result.errors.includes('connect')"
          type="warning"
          :message="t('quant.flow.failed')"
          show-icon
        />
        <a-segmented v-model:value="connectMarket" :options="marketOptions.filter((option)=>option.value!=='BJ')" />
        <template v-if="connect.length">
          <ResearchChart :options="connectChart" :label="t('quant.flow.connect')" />
          <a-table
            :columns="connectColumns"
            :data-source="[...connect].reverse()"
            row-key="date"
            size="small"
            :scroll="{ x: 'max-content' }"
            :pagination="{ pageSize: 10 }"
          >
            <template #bodyCell="{ column, record }"
              ><span v-if="column.key !== 'date'">{{ fmt(record[column.key]) }}</span></template
            >
          </a-table>
        </template>
        <a-empty v-else :description="t('quant.noData')" />
      </section>
      <section class="quant-panel">
        <header>
          <h2>
            {{ t('quant.flow.margin') }} <span v-if="result.query.code">{{ result.query.code }}</span>
          </h2>
          <a-button :disabled="!result.margin.length" @click="exportMargin">{{ t('quant.export') }}</a-button>
        </header>
        <a-alert
          v-if="result.errors.includes('margin')"
          type="warning"
          :message="t('quant.flow.failed')"
          show-icon
        />
        <a-segmented v-if="!result.query.code" v-model:value="market" :options="marketOptions" />
        <template v-if="margin.length">
          <ResearchChart :options="marginChart" :label="t('quant.flow.margin')" />
          <a-table
            :columns="marginColumns"
            :data-source="[...margin].reverse()"
            row-key="date"
            size="small"
            :scroll="{ x: 'max-content' }"
            :pagination="{ pageSize: 10 }"
          >
            <template #bodyCell="{ column, record }"
              ><span v-if="column.key !== 'date'">{{ fmt(record[column.key]) }}</span></template
            >
          </a-table>
        </template>
        <a-empty v-else :description="t('quant.noData')" />
        <p class="quant-muted">{{ t('quant.flow.marginNote') }}</p>
      </section>
    </template>
  </div>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CapitalFlowResult, ConnectFlow, MarginFlow } from '../../../shared/capitalFlows'
import type { ResearchStock } from '../../../shared/research'
import { quantApi } from '../../api'
import ResearchChart from '../../components/ResearchChart.vue'
import StockSearchSelect from '../../components/StockSearchSelect.vue'
import { fmt, csv, today } from './format'

const { t } = useI18n()
const end = ref(today())
const start = ref(new Date(Date.parse(end.value) - 90 * 86400000).toISOString().slice(0, 10))
const stock = ref<ResearchStock>()
const loading = ref(false),
  failed = ref(false)
const result = ref<CapitalFlowResult>()
const market = ref('total')
const connectMarket=ref('total')
let request: AbortController | undefined
const validRange = computed(
  () => start.value && end.value && start.value <= end.value && end.value <= today(),
)
const connect = computed(() => result.value?.connect.filter((row) => row.market === connectMarket.value) ?? [])
const margin = computed(
  () => result.value?.margin.filter((row) => row.market === (result.value?.query.code ?? market.value)) ?? [],
)
const marketOptions = computed(() =>
  ['total', 'SH', 'SZ', 'BJ'].map((value) => ({ value, label: t('quant.flow.markets.' + value) })),
)
const column = (key: string) => ({ key, dataIndex: key, title: t('quant.flow.' + key) })
const connectFields = ['tradedValue', 'buyValue', 'sellValue', 'netBuyValue'] as const
const marginFields = [
  'financingBalance',
  'securitiesBalance',
  'combinedBalance',
  'financingBuy',
  'financingRepayment',
  'financingNetBuy',
  'securitiesShares',
] as const
const connectColumns = computed(() => ['date', ...connectFields].map(column))
const marginColumns = computed(() => ['date', ...marginFields].map(column))
const chart = (
  dates: string[],
  series: { name: string; type: 'bar' | 'line'; data: (number | null)[]; yAxisIndex?: number }[],
) => ({
  tooltip: { trigger: 'axis' },
  legend: { top: 0 },
  grid: { top: 50, left: 15, right: 20, bottom: 60, containLabel: true },
  xAxis: { type: 'category', data: dates },
  yAxis: [
    { type: 'value', name: t('quant.flow.unit'), scale: true },
    { type: 'value', name: t('quant.flow.unit'), scale: true, splitLine: { show: false } },
  ],
  dataZoom: [{ type: 'inside' }, { type: 'slider', height: 20 }],
  series,
})
const connectChart = computed(() =>
  chart(
    connect.value.map((r) => r.date),
    [
      { name: t('quant.flow.tradedValue'), type: 'line', data: connect.value.map((r) => r.tradedValue) },
      {
        name: t('quant.flow.netBuyValue'),
        type: 'bar',
        yAxisIndex: 1,
        data: connect.value.map((r) => r.netBuyValue),
      },
    ],
  ),
)
const marginChart = computed(() =>
  chart(
    margin.value.map((r) => r.date),
    [
      {
        name: t('quant.flow.financingBalance'),
        type: 'line',
        data: margin.value.map((r) => r.financingBalance),
      },
      {
        name: t('quant.flow.securitiesBalance'),
        type: 'line',
        yAxisIndex: 1,
        data: margin.value.map((r) => r.securitiesBalance),
      },
    ],
  ),
)
async function load() {
  if (!validRange.value) return
  request?.abort()
  const controller = new AbortController()
  request = controller
  loading.value = true
  failed.value = false
  try {
    const { data } = await quantApi.capitalFlows(
      { start: start.value, end: end.value, code: stock.value?.stockCode },
      controller.signal,
    )
    if (!controller.signal.aborted) result.value = data
  } catch {
    if (!controller.signal.aborted) failed.value = true
  } finally {
    if (!controller.signal.aborted) loading.value = false
  }
}
function historic() {
  start.value = '2024-05-01'
  end.value = '2024-08-16'
  void load()
}
function exportConnect() {
  const fields = ['date', 'market', ...connectFields] as const
  csv(
    'connect-flows',
    fields.map((key) => t('quant.flow.' + key)),
    (result.value?.connect ?? []).map((row: ConnectFlow) => fields.map((key) => row[key])),
  )
}
function exportMargin() {
  const fields = ['date', 'market', ...marginFields] as const
  csv(
    'margin-flows',
    fields.map((key) => t('quant.flow.' + key)),
    (result.value?.margin ?? []).map((row: MarginFlow) => fields.map((key) => row[key])),
  )
}
onMounted(load)
onBeforeUnmount(() => request?.abort())
</script>
