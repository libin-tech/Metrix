<template>
  <Tabs v-model:activeKey="active" :animated="false" class="shareholder-tabs">
    <TabPane v-for="item in tabs" :key="item" :tab="label(item)">
      <template v-if="active === item">
        <ResearchHolderCounts v-if="item === 'holderCount'" :code="code" expand-history />
        <ResearchFeedState v-else-if="item === 'shareUnlocks' && !unlocks.checking.value" :pending="unlocks.pending.value"
          :failed="unlocks.failed.value" :empty="!unlockRows.length" @retry="unlocks.reload">
          <a-table :columns="unlockColumns" :data-source="unlockRows" row-key="id" size="small"
            :pagination="{ pageSize: 10, showSizeChanger: false, hideOnSinglePage: true }" :scroll="{ x: 650 }">
            <template #bodyCell="{ column, record }">
              <a-tag v-if="column.key === 'timing'" :color="record.upcoming ? 'blue' : undefined">
                {{ label(record.upcoming ? 'unlockScheduled' : 'unlockPast') }}
              </a-tag>
            </template>
          </a-table>
          <p class="source-note">{{ label('shareUnlockNote') }}</p>
        </ResearchFeedState>
        <ResearchShareholderPeriod v-else-if="item !== 'shareUnlocks'" :key="item" :code="code" :feed="item"
          :selected-period="selections[item]" @update:selected-period="selections[item] = $event" />
      </template>
    </TabPane>
  </Tabs>
  <p class="source-note">{{ label('eastmoney') }}</p>
</template>

<script lang="ts">
import { computed, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { Tabs, TabPane } from 'ant-design-vue'
import type { ResearchShareholderPeriodFeed } from '../../shared/research'
import { formatPercent } from '../composables/dailyCandles'
import { researchSnapshot } from '../composables/useResearchSnapshot'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchHolderCounts from './ResearchHolderCounts.vue'
import ResearchShareholderPeriod from './ResearchShareholderPeriod.vue'

const useUnlocks = researchSnapshot('shareUnlocks')
const tabs = ['topShareholders', 'holderCount', 'institutionHoldings', 'fundHoldings', 'shareUnlocks'] as const
</script>

<script setup lang="ts">
const props = withDefaults(defineProps<{ code?: string }>(), { code: '' })
const { t, locale } = useI18n()
const label = (value: string) => t('deepResearch.' + value)
const active = ref<typeof tabs[number]>('topShareholders')
const selections = reactive<Partial<Record<ResearchShareholderPeriodFeed, string>>>({})
const unlocks = useUnlocks(computed(() => active.value === 'shareUnlocks' ? props.code : ''))
const number = computed(() => new Intl.NumberFormat(locale.value))
const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(new Date())
const unlockRows = computed(() => (unlocks.result.value ?? []).map((row, index) => ({
  ...row, id: index, upcoming: row.date >= today,
  shares: row.shares == null ? '—' : number.value.format(row.shares),
  totalRatio: formatPercent(row.totalRatio),
  floatRatio: formatPercent(row.floatRatio),
})))
const unlockColumns = computed(() => [
  { key: 'date', title: label('unlockDate'), dataIndex: 'date' },
  { key: 'type', title: label('unlockType'), dataIndex: 'type' },
  { key: 'shares', title: label('unlockShares'), dataIndex: 'shares', align: 'right' as const },
  { key: 'totalRatio', title: label('totalStockRatio'), dataIndex: 'totalRatio', align: 'right' as const },
  { key: 'floatRatio', title: label('floatStockRatio'), dataIndex: 'floatRatio', align: 'right' as const },
  { key: 'timing', title: label('unlockStatus') },
])
</script>

<style scoped>
.shareholder-tabs { min-width: 0; }
.shareholder-tabs :deep(.ant-tabs-nav) { margin-bottom: 12px; }
.shareholder-tabs :deep(.ant-table) { font-variant-numeric: tabular-nums; }
.source-note { margin: 9px 0 0; color: var(--workspace-muted); font-size: .84rem; }
</style>
