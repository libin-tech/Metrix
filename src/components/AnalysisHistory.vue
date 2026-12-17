<template>
  <div class="left-panel">
    <a-card :title="$t('analysis.records')" :bordered="false" class="workspace-records-card records-card">
      <template #extra>
        <a-button type="text" size="small" class="records-refresh-button" @click="$emit('refresh')">
          <ReloadOutlined /> {{ $t('analysis.refresh') }}
        </a-button>
      </template>

      <!-- 分析记录列表 -->
      <div
        v-if="records.length > 0"
        class="workspace-record-scroll records-list"
        role="region"
        :aria-label="$t('analysis.records')"
        tabindex="0"
        @scroll="handleScroll"
      >
        <a-list :data-source="records">
          <template #renderItem="{ item }">
            <a-list-item
              :class="{
                active: selectedId === item.id,
                'analyzing-item': isBusy(item.status),
              }"
              @click="$emit('select', item)"
            >
              <button
                type="button"
                class="record-open"
                :aria-current="selectedId === item.id ? 'true' : undefined"
                @click.stop="$emit('select', item)"
              >
                <span class="record-title">
                  <LoadingOutlined v-if="isBusy(item.status)" class="loading-spinner" />
                  <span v-else :class="['status-dot', item.status.toLowerCase()]" aria-hidden="true"></span>
                  <span class="stock-name" :title="item.stockName">{{ item.stockName }}</span>
                  <a-tag v-if="item.isHolding" color="blue" class="holding-tag">{{
                    $t('analysis.holdingTag')
                  }}</a-tag>
                </span>
                <span class="record-details">
                  <span class="stock-code">{{ item.stockCode }}</span>
                  <time
                    class="time-info"
                    :datetime="recordTime(item)"
                    :title="formatTime(recordTime(item))"
                    >{{ formatTime(recordTime(item), recordTimeOptions) }}</time
                  >
                  <span v-if="item.duration" class="duration"
                    >{{ item.duration }}{{ $t('analysis.seconds') }}</span
                  >
                </span>
              </button>
              <a-button
                type="text"
                danger
                size="small"
                class="delete-btn"
                :aria-label="$t('analysis.deleteRecord')"
                @click.stop="$emit('remove', item.id)"
              >
                <DeleteOutlined />
              </a-button>
            </a-list-item>
          </template>
        </a-list>
        <div v-if="allLoaded" class="end-hint end-loaded">{{ $t('common.listEnd') }}</div>
        <div v-else-if="loadingMore" class="end-hint"><LoadingOutlined /> {{ $t('common.listLoading') }}</div>
        <button v-else type="button" class="end-hint end-more" @click="$emit('more')">
          {{ $t('common.loadMore') }}
        </button>
      </div>

      <div v-if="records.length === 0" class="empty-tip">
        <BarChartOutlined />
        <p>{{ $t('analysis.noRecords') }}</p>
        <p class="empty-hint">{{ $t('analysis.noRecordsHint') }}</p>
      </div>
    </a-card>
  </div>
</template>
<script setup lang="ts">
import { BarChartOutlined, DeleteOutlined, LoadingOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'

interface HistoryRecord {
  id: number
  stockCode: string
  stockName: string
  status: string
  createTime: string
  updateTime?: string
  isHolding?: boolean
  duration?: number
}
const props = withDefaults(
  defineProps<{
    records?: HistoryRecord[]
    selectedId?: number
    loadingMore?: boolean
    allLoaded?: boolean
    showUpdated?: boolean
  }>(),
  { records: () => [], selectedId: undefined, loadingMore: false, allLoaded: true, showUpdated: false },
)
const emit = defineEmits<{
  refresh: []
  select: [record: HistoryRecord]
  remove: [id: number]
  more: []
}>()
const { locale } = useI18n()
const isBusy = (status: string) => status === 'ANALYZING' || status === 'READY'
const recordTime = (item: HistoryRecord) => (props.showUpdated && item.updateTime) || item.createTime
const recordTimeOptions: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
}
const formatTime = (time: string, options?: Intl.DateTimeFormatOptions) =>
  time ? new Date(time.replace(' ', 'T')).toLocaleString(locale.value, options) : '-'
const handleScroll = (e: Event) => {
  const el = e.target as HTMLElement
  if (!props.allLoaded && el.scrollHeight - el.scrollTop - el.clientHeight < 50) {
    emit('more')
  }
}
</script>
<style scoped>
.records-card {
  background: var(--workspace-surface);
  border-radius: var(--workspace-radius);
  box-shadow: none;
}
.records-card :deep(.ant-card-extra) {
  display: flex;
  align-items: center;
  padding: 0;
}
.records-card :deep(.ant-card-body) {
  padding: 7px;
}

/* 状态小点 */
.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  flex-shrink: 0;
}

.loading-spinner {
  flex-shrink: 0;
  font-size: 14px;
  color: var(--theme-blue, #1890ff);
}

.status-dot.completed {
  background-color: var(--theme-green);
  box-shadow: 0 0 6px rgba(82, 196, 26, 0.6);
}

.status-dot.failed {
  background-color: var(--theme-red);
  box-shadow: 0 0 6px rgba(245, 34, 45, 0.6);
}

/* 分析中项目样式 */
.analyzing-item {
  background: var(--theme-raised, #fffbe6) !important;
  border-left: 3px solid var(--theme-line, #faad14) !important;
  cursor: pointer;
}

.analyzing-item:hover {
  background: var(--theme-raised, #fffbe6) !important;
}

.records-list :deep(.ant-list-item) {
  gap: 4px;
  margin: 2px 0;
  padding: 5px 6px;
  cursor: pointer;
  transition: background-color var(--workspace-response);
  border-radius: var(--workspace-control-radius);
}

.records-list :deep(.ant-list-item:hover) {
  background: var(--theme-raised, #f5f5f5);
}

.records-list :deep(.ant-list-item.active) {
  background: var(--workspace-soft-accent);
  box-shadow: inset 2px 0 var(--workspace-accent);
}

.record-title {
  display: flex;
  align-items: center;
  flex: 1;
  min-width: 0;
  gap: 4px;
  white-space: nowrap;
}

.stock-code {
  flex-shrink: 0;
  color: var(--workspace-muted);
  font-variant-numeric: tabular-nums;
  font-size: 11px;
}

.stock-name {
  min-width: 0;
  overflow: hidden;
  color: var(--theme-text, #666);
  font-size: 0.875rem;
  font-weight: 650;
  text-overflow: ellipsis;
}

.holding-tag {
  flex-shrink: 0;
  margin: 0;
  padding-inline: 4px;
  font-size: 10px;
  line-height: 15px;
}

.record-details {
  display: flex;
  align-items: center;
  min-width: 0;
  gap: 4px;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
}

.record-details .time-info {
  min-width: 0;
  overflow: hidden;
  color: var(--workspace-muted);
  font-size: 11px;
  text-overflow: ellipsis;
}

.record-details .duration {
  flex: none;
  font-size: 11px;
}

.duration {
  color: var(--theme-blue, #1890ff);
  font-size: 12px;
}

.delete-btn {
  flex-shrink: 0;
  opacity: 0;
  transition: opacity 0.3s;
}

.records-list :deep(.ant-list-item:is(:hover, :focus-within)) .delete-btn {
  opacity: 1;
}

.delete-btn:hover {
  background: var(--theme-raised, #fff2f0);
}

@media (hover: none) {
  .delete-btn {
    opacity: 1;
  }
}

.empty-tip {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 16px var(--workspace-panel-padding);
  color: var(--workspace-muted);
}

.end-hint {
  text-align: center;
  padding: 16px;
  color: var(--theme-muted, #bbb);
  font-size: 13px;
}

.end-more {
  cursor: pointer;
  transition: color 0.2s;
}

.end-more:hover {
  color: var(--theme-blue, #1890ff);
}

.empty-tip :deep(.anticon) {
  font-size: 25px;
  margin-bottom: 5px;
}

.empty-tip p {
  margin: 4px 0;
}

.empty-hint {
  font-size: 12px;
}

.records-card :deep(.ant-card-head) {
  display: flex;
  align-items: center;
  min-height: 40px;
  padding: 0 10px;
  border-bottom: 1px solid var(--theme-line, #e1e7ef);
}
.records-card :deep(.ant-card-head-title) {
  padding: 0;
}
.records-card :deep(.ant-card-extra) {
  padding-left: 6px;
}

.end-more {
  width: 100%;
  border: 0;
  background: transparent;
}
.record-open {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  flex: 1;
  gap: 3px;
  min-width: 0;
  padding: 2px 0;
  background: transparent;
  border: 0;
  border-radius: 4px;
  color: inherit;
  font: inherit;
  text-align: start;
  cursor: pointer;
}

.records-refresh-button {
  color: var(--workspace-accent);
}
@media (prefers-reduced-motion: reduce) {
  .records-list :deep(.ant-list-item),
  .delete-btn {
    transition: none;
  }
  .loading-spinner :deep(svg) {
    animation: none;
  }
}
</style>
