<template>
  <div class="quant-stack">
    <div class="quant-actions">
      <a-button @click="load" :loading="loading">{{ t('quant.refresh') }}</a-button>
      <a-button @click="settingsOpen = true">{{ t('quant.settings') }}</a-button>
      <span class="quant-muted"
        >{{ t('quant.dataTime') }} {{ data?.date ?? '—' }} {{ data?.asOf ?? '' }}</span
      >
    </div>
    <a-alert v-if="data?.stale" show-icon type="warning" :message="t('quant.stale')" />
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.emotion') }}</h2>
        <a-tag color="blue">{{ t('quant.stages.' + (data?.emotion?.stage ?? 'unknown')) }}</a-tag>
      </header>
      <div class="quant-metrics emotion-grid">
        <div v-for="key in emotionKeys" :key="key" class="quant-metric">
          <span>{{ t('quant.' + key) }}</span><strong
            >{{ fmt(data?.emotion?.[key])
            }}{{
              ['brokenRate', 'feedback'].includes(key) && data?.emotion?.[key] != null ? '%' : ''
            }}</strong
          >
        </div>
      </div>
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.riskControls') }}</h2>
        <a-tag :color="data?.risk?.paused || data?.risk?.overweight ? 'red' : 'green'">{{
          t(data?.risk?.paused || data?.risk?.overweight ? 'quant.riskTriggered' : 'quant.riskNormal')
        }}</a-tag>
      </header>
      <div class="quant-metrics">
        <div v-for="key in riskKeys" :key="key" class="quant-metric">
          <span>{{ t('quant.' + (key === 'drawdown' ? 'monthlyDrawdown' : key)) }}</span><strong
            >{{ fmt(data?.risk?.[key])
            }}{{ data?.risk?.[key] != null && ['drawdown', 'totalWeight'].includes(key) ? '%' : '' }}</strong
          >
        </div>
      </div>
      <p class="quant-muted">{{ t('quant.realizedRiskNote') }}</p>
    </section>
    <div class="quant-two">
      <section class="quant-panel">
        <header>
          <h2>{{ t('quant.themes') }}</h2>
        </header>
        <a-table
          :data-source="data?.themes ?? []"
          :columns="themeColumns"
          :loading="loading"
          row-key="name"
          size="small"
          :pagination="{ pageSize: 8 }"
          :scroll="{ x: 520 }"
        >
          <template #bodyCell="{ column, record }"
            ><template v-if="column.key === 'leaders'">{{ record.leaders?.slice(0, 5).join('、') }}</template
            ><template v-else-if="column.key === 'changePct'"
              >{{ fmt(record.changePct) }}{{ record.changePct != null ? '%' : '' }}</template
            ></template
          >
        </a-table>
      </section>
      <section class="quant-panel">
        <header>
          <h2>{{ t('quant.ladder') }}</h2>
        </header>
        <a-table
          :data-source="data?.ladder ?? []"
          :columns="ladderColumns"
          :loading="loading"
          row-key="code"
          size="small"
          :pagination="{ pageSize: 8 }"
        >
          <template #bodyCell="{ column, record }"
            ><RouterLink
              v-if="column.key === 'name'"
              :to="{ path: '/market-workbench', query: { stock: record.code } }"
              >{{ record.name }}</RouterLink
            ></template
          >
        </a-table>
      </section>
    </div>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.candidates') }}</h2>
        <a-button @click="settingsOpen = true"
          >{{ t('quant.mode') }} · {{ t('quant.' + settings.mode) }}</a-button
        >
      </header>
      <a-alert v-if="!data?.candidates?.length" type="info" show-icon :message="t('quant.dataUnavailable')" />
      <a-table
        :data-source="data?.candidates ?? []"
        :columns="candidateColumns"
        row-key="code"
        size="small"
        :loading="loading"
        :scroll="{ x: 'max-content' }"
      >
        <template #bodyCell="{ column, record }">
          <RouterLink
            v-if="column.key === 'stock'"
            :to="{ path: '/deep-research', query: { stock: record.code } }"
            >{{ record.name }} <span class="quant-muted">{{ record.code }}</span></RouterLink
          >
          <span v-else-if="column.key === 'mode'">{{ t('quant.' + record.mode) }}</span>
          <a-space v-else-if="column.key === 'action'"
            ><a-button size="small" @click="openPlan(record)">{{ t('quant.addPlan') }}</a-button
            ><a-button size="small" @click="showNews(record)">{{ t('quant.news') }}</a-button></a-space
          >
          <span
            v-else-if="['close', 'changePct', 'floatCap', 'turnoverRate', 'volumeRatio'].includes(column.key)"
            >{{ fmt(record.values[column.key]) }}</span
          >
        </template>
      </a-table>
    </section>
    <section class="quant-panel">
      <header>
        <h2>{{ t('quant.auction') }}</h2>
      </header>
      <div class="quant-actions">
        <a-input
          v-model:value="auctionCodes"
          :placeholder="t('quant.auctionCodes')"
          style="max-width: 450px"
        /><a-button :loading="auctionLoading" :disabled="!auctionCodes.trim()" @click="auction">{{
          t('quant.refresh')
        }}</a-button>
      </div>
      <a-table :data-source="auctionRows" :columns="auctionColumns" row-key="thscode" size="small" />
    </section>
    <section class="quant-panel">
      <a-tabs>
        <a-tab-pane key="plans" :tab="t('quant.plans')">
          <a-button @click="openPlan()">{{ t('quant.addPlan') }}</a-button>
          <a-table
            :data-source="plans"
            :columns="planColumns"
            row-key="id"
            size="small"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'status'">{{ t('quant.planStates.' + record.status) }}</template>
              <template v-else-if="column.key === 'held'">{{ t('quant.' + Boolean(record.held)) }}</template>
              <a-tag v-else-if="column.key === 'signal'">{{ t('quant.signals.' + record.signal) }}</a-tag>
              <a-space v-else-if="column.key === 'action'"
                ><a-button type="link" @click="editPlan(record)">{{ t('quant.edit') }}</a-button
                ><a-popconfirm :title="t('quant.delete') + '?'" @confirm="remove('plans', record.id)"
                  ><a-button type="text" danger>{{ t('quant.delete') }}</a-button></a-popconfirm
                ></a-space
              >
            </template>
          </a-table>
        </a-tab-pane>
        <a-tab-pane key="trades" :tab="t('quant.trades')">
          <a-button @click="tradeOpen = true">{{ t('quant.addTrade') }}</a-button>
          <a-table
            :data-source="trades"
            :columns="tradeColumns"
            row-key="id"
            size="small"
            :scroll="{ x: 'max-content' }"
          >
            <template #bodyCell="{ column, record }"
              ><template v-if="column.key === 'side'">{{ t('quant.' + record.side) }}</template
              ><a-popconfirm
                v-else-if="column.key === 'action'"
                :title="t('quant.delete') + '?'"
                @confirm="remove('trades', record.id)"
                ><a-button danger type="text">{{ t('quant.delete') }}</a-button></a-popconfirm
              ></template
            >
          </a-table>
        </a-tab-pane>
        <a-tab-pane key="reviews" :tab="t('quant.review')">
          <a-button type="primary" :loading="reviewing" @click="review">{{ t('quant.aiReview') }}</a-button>
          <a-collapse style="margin-top: 12px" expand-icon-position="end">
            <template #expandIcon="{ isActive }">
              <CollapseIndicator :expanded="isActive" />
            </template>
            <a-collapse-panel
              v-for="record in reviews"
              :key="record.id"
              :header="record.date + ' · ' + record.createTime"
              ><div class="quant-plain">{{ record.content }}</div></a-collapse-panel
            ></a-collapse
          >
        </a-tab-pane>
      </a-tabs>
    </section>
    <a-drawer :open="newsOpen" :title="newsTitle" :width="'min(720px,100vw)'" @close="newsOpen = false">
      <a-spin :spinning="newsLoading"
        ><a-list :data-source="stories"
          ><template #renderItem="{ item }"
            ><a-list-item
              ><a-list-item-meta :description="item.summary"
                ><template #title
                  ><a :href="safeNewsLink(item.link)" target="_blank" rel="noopener noreferrer">{{
                    item.name
                  }}</a></template
                ></a-list-item-meta
              ></a-list-item
            ></template
          ></a-list
        ></a-spin
      >
    </a-drawer>
    <a-modal v-model:open="settingsOpen" :title="t('quant.settings')" @ok="saveSettings">
      <div class="quant-form">
        <label v-for="key in settingKeys" :key="key" class="quant-field"
          ><span>{{ t('quant.' + key) }}</span
          ><a-input-number v-model:value="settings[key]" :min="0"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.mode') }}</span
          ><a-select v-model:value="settings.mode" :options="modes"
        /></label>
      </div>
    </a-modal>
    <a-modal v-model:open="planOpen" :title="t('quant.plans')" @ok="savePlan">
      <div class="quant-form">
        <label v-for="key in ['code', 'name']" :key="key" class="quant-field"
          ><span>{{ t('quant.' + key) }}</span
          ><a-input v-model:value="plan[key]"
        /></label>
        <label
          v-for="key in ['entry', 'stopLoss', 'takeProfit', 'weight', 'holdingDays']"
          :key="key"
          class="quant-field"
          ><span>{{
            t(
              'quant.' +
                ({ stopLoss: 'stopPrice', takeProfit: 'takePrice', weight: 'positionWeight' }[key] ?? key),
            )
          }}</span
          ><a-input-number v-model:value="plan[key]" :min="0"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.status') }}</span
          ><a-select v-model:value="plan.status" :options="planStates"
        /></label>
      </div>
      <label class="quant-field"
        ><span>{{ t('quant.notes') }}</span
        ><a-textarea v-model:value="plan.notes"
      /></label>
    </a-modal>
    <a-modal v-model:open="tradeOpen" :title="t('quant.addTrade')" @ok="saveTrade">
      <div class="quant-form">
        <label v-for="key in ['code', 'name']" :key="key" class="quant-field"
          ><span>{{ t('quant.' + key) }}</span
          ><a-input v-model:value="trade[key]"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.date') }}</span
          ><a-input type="date" v-model:value="trade.date"
        /></label>
        <label class="quant-field"
          ><span>{{ t('quant.side') }}</span
          ><a-select v-model:value="trade.side" :options="sides"
        /></label>
        <label v-for="key in ['price', 'shares']" :key="key" class="quant-field"
          ><span>{{ t('quant.' + key) }}</span
          ><a-input-number v-model:value="trade[key]" :min="1"
        /></label>
      </div>
      <label class="quant-field"
        ><span>{{ t('quant.notes') }}</span
        ><a-textarea v-model:value="trade.notes"
      /></label>
    </a-modal>
  </div>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { quantApi } from '../../api'
import CollapseIndicator from './CollapseIndicator.vue'
import { fmt, stockCodes, today } from './format'
const { t } = useI18n(),
  data = ref<any>(),
  loading = ref(false),
  settingsOpen = ref(false),
  auctionLoading = ref(false),
  auctionCodes = ref(''),
  auctionRows = ref<any[]>([]),
  newsOpen = ref(false),
  newsTitle = ref(''),
  newsLoading = ref(false),
  stories = ref<any[]>([])
const settings = reactive({
  floatMin: 50,
  floatMax: 300,
  turnMin: 5,
  turnMax: 15,
  minLimitUp: 3,
  limit: 20,
  mode: 'all',
  capital: 500000,
  maxSingleWeight: 50,
  maxTotalWeight: 90,
  maxLosses: 3,
  drawdownLimit: 10,
})
const settingKeys = [
  'floatMin',
  'floatMax',
  'turnMin',
  'turnMax',
  'minLimitUp',
  'limit',
  'capital',
  'maxSingleWeight',
  'maxTotalWeight',
  'maxLosses',
  'drawdownLimit',
] as const
const riskKeys = ['matched', 'profits', 'drawdown', 'losses', 'totalWeight']
const modes = computed(() =>
  ['all', 'first', 'second', 'reversal'].map((value) => ({ value, label: t('quant.' + value) })),
)
const emotionKeys = [
  'up',
  'down',
  'limitUp',
  'limitDown',
  'broken',
  'brokenRate',
  'height',
  'feedback',
  'amount',
]
const col = (key: string, label = key) => ({ key, dataIndex: key, title: t('quant.' + label) })
const themeColumns = computed(() => [
  col('name', 'theme'),
  { title: t('quant.factors.changePct'), dataIndex: 'changePct', key: 'changePct' },
  col('limitUp'),
  col('leaders'),
])
const ladderColumns = computed(() => [
  col('name', 'stock'),
  col('industry'),
  col('price'),
  { title: t('quant.factors.changePct'), dataIndex: 'changePct' },
  col('detail', 'height'),
])
const candidateColumns = computed(() => [
  col('stock'),
  col('theme'),
  col('mode'),
  ...['close', 'changePct', 'floatCap', 'turnoverRate', 'volumeRatio'].map((key) => ({
    title: t('quant.factors.' + key),
    key,
  })),
  col('score'),
  col('action', 'operations'),
])
const auctionColumns = computed(() => [
  col('name', 'stock'),
  col('thscode', 'code'),
  col('auction_pct', 'auctionPct'),
  col('auction_volume', 'auctionVolume'),
  col('auction_amount', 'auctionAmount'),
  col('auction_volume_ratio', 'auctionRatio'),
])
const planColumns = computed(() =>
  [
    'code',
    'name',
    'entry',
    'stopLoss',
    'takeProfit',
    'weight',
    'held',
    'lastPrice',
    'signal',
    'status',
    'action',
  ].map((key) =>
    col(
      key,
      { stopLoss: 'stopPrice', takeProfit: 'takePrice', weight: 'positionWeight', action: 'operations' }[
        key
      ] ?? key,
    ),
  ),
)
const tradeColumns = computed(() =>
  ['date', 'code', 'name', 'side', 'price', 'shares', 'notes', 'action'].map((key) =>
    col(key, key === 'action' ? 'operations' : key),
  ),
)
const plans = ref<any[]>([]),
  trades = ref<any[]>([]),
  reviews = ref<any[]>([]),
  reviewing = ref(false),
  planOpen = ref(false),
  tradeOpen = ref(false),
  planId = ref<number>()
const blankPlan = (row?: any) => ({
  code: row?.code ?? '',
  name: row?.name ?? '',
  entry: row?.values?.close ?? 0,
  stopLoss: row?.values?.close ? Number((row.values.close * 0.95).toFixed(2)) : 0,
  takeProfit: row?.values?.close ? Number((row.values.close * 1.05).toFixed(2)) : 0,
  weight: 20,
  holdingDays: 3,
  notes: '',
  status: 'planned',
})
const plan = ref<any>(blankPlan())
const trade = ref<any>({ code: '', name: '', date: today(), side: 'buy', price: 0, shares: 100, notes: '' })
const planStates = computed(() =>
  ['planned', 'active', 'done'].map((value) => ({ value, label: t('quant.planStates.' + value) })),
)
const sides = computed(() => ['buy', 'sell'].map((value) => ({ value, label: t('quant.' + value) })))
async function load() {
  if (loading.value) return
  loading.value = true
  try {
    data.value = (await quantApi.short()).data
    await records()
    if (!auctionCodes.value) auctionCodes.value = data.value.candidates.map((r) => r.code).join(',')
  } finally {
    loading.value = false
  }
}
async function records() {
  const [a, b, c] = await Promise.all(
    ['plans', 'trades', 'reviews'].map((kind) => quantApi.shortRecords(kind as any)),
  )
  plans.value = a.data
  trades.value = b.data
  reviews.value = c.data
}
async function saveSettings() {
  Object.assign(settings, (await quantApi.saveShortSettings(settings)).data)
  settingsOpen.value = false
  await load()
}
async function auction() {
  auctionLoading.value = true
  try {
    auctionRows.value = (await quantApi.auction(stockCodes(auctionCodes.value))).data
  } finally {
    auctionLoading.value = false
  }
}
function openPlan(row?: any) {
  planId.value = undefined
  plan.value = blankPlan(row)
  planOpen.value = true
}
function editPlan(row: any) {
  planId.value = row.id
  plan.value = { ...row }
  planOpen.value = true
}
async function savePlan() {
  await quantApi.saveShortRecord('plans', plan.value, planId.value)
  planOpen.value = false
  await records()
}
async function saveTrade() {
  await quantApi.saveShortRecord('trades', trade.value)
  tradeOpen.value = false
  await records()
}
async function remove(kind: 'plans' | 'trades', id: number) {
  await quantApi.deleteShortRecord(kind, id)
  await records()
}
function safeNewsLink(value: string) {
  try {
    const link = new URL(value)
    return ['https:', 'http:'].includes(link.protocol) ? link.href : undefined
  } catch {
    return undefined
  }
}
async function showNews(row: any) {
  newsOpen.value = true
  newsTitle.value = row.name
  newsLoading.value = true
  stories.value = []
  try {
    stories.value = (await quantApi.shortNews(row.code)).data
  } finally {
    newsLoading.value = false
  }
}
async function review() {
  reviewing.value = true
  try {
    await quantApi.saveShortRecord('reviews', {})
    await records()
  } finally {
    reviewing.value = false
  }
}
let timer: ReturnType<typeof setInterval> | undefined
onMounted(async () => {
  timer = setInterval(() => {
    void load()
  }, 60000)
  Object.assign(settings, (await quantApi.shortSettings()).data)
  await load()
})
onUnmounted(() => clearInterval(timer))
</script>

<style scoped>
.emotion-grid {
  grid-template-columns: repeat(9, minmax(0, 1fr));
}
@media (max-width: 1100px) {
  .emotion-grid {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 550px) {
  .emotion-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
