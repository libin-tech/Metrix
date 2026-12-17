<template>
  <div class="workspace-records-page analysis-page">
    <header class="workspace-page-header">
      <h1 class="workspace-title">{{ $t('menu.analysis') }}</h1>
    </header>
    <div class="workspace-split workspace-records-split">
      <AnalysisHistory :records="analysisRecords" :selected-id="selectedRecord?.id"
        :loading-more="loadingMore" :all-loaded="allLoaded" @refresh="refreshRecords"
        @select="selectRecord" @remove="handleDelete" @more="loadMore(false)" />

      <!-- 右侧：右上分析表单 + 右下概览 -->
      <div class="right-panel">
        <!-- 右上：分析操作区 -->
        <div class="top-section">
          <a-card :title="$t('analysis.startAnalysis')" class="analysis-form-card">
            <a-form :model="form" layout="horizontal" class="analysis-form-inline">
              <a-form-item class="form-item-compact">
                <a-auto-complete
                  v-model:value="form.stockCode"
                  :placeholder="$t('analysis.inputHint')"
                  :options="stockOptions"
                  @search="handleStockSearch"
                  @select="handleStockSelect"
                  allow-clear
                  class="stock-input-inline"
                />
              </a-form-item>
              <a-form-item class="form-item-compact">
                <a-checkbox v-model:checked="form.pushToFeishu" @change="handleFeishuCheck">
                  <SendOutlined /> {{ $t('analysis.pushToFeishu') }}
                </a-checkbox>
              </a-form-item>
              <a-form-item class="form-item-compact">
                <a-button 
                  type="primary" 
                  :loading="submitting"
                  :disabled="submitting"
                  @click="handleAnalyze"
                >
                  <PlayCircleOutlined /> {{ $t('analysis.startAnalysis') }}
                </a-button>
              </a-form-item>
            </a-form>
          </a-card>
        </div>

        <!-- 右下：分析结果概览 -->
        <div class="bottom-section">
          <a-card :bordered="false" class="workspace-records-card result-card">
            <template v-if="selectedRecord" #title>
              <div class="brief-heading">
                <div>
                  <p class="brief-kicker">{{ $t('analysis.researchBrief') }}</p>
                  <div class="brief-identity">
                    <span>{{ selectedRecord.stockCode }}</span>
                    <strong :title="selectedRecord.stockName">{{ selectedRecord.stockName }}</strong>
                  </div>
                </div>
                <time>{{ formatTime(selectedRecord.createTime) }}</time>
              </div>
            </template>
            <template v-if="selectedRecord" #extra>
              <a-space class="brief-actions">
                <a-button
                  v-if="selectedRecord?.status === 'COMPLETED'"
                  size="small"
                  @click="handlePushToFeishu"
                  :loading="pushingFeishu"
                >
                  <SendOutlined /> {{ $t('analysis.pushToFeishu') }}
                </a-button>
                <a-button type="primary" size="small" @click="showDetail = true">
                  <FileTextOutlined /> {{ $t('analysis.fullReport') }}
                </a-button>
              </a-space>
            </template>
            <div
              v-if="selectedRecord && analysisOverview"
              :key="`analysis-${selectedRecord.id}`"
              class="workspace-record-scroll overview-content"
              tabindex="0"
              role="region"
              :aria-label="$t('analysis.researchBrief')"
            >

              <!-- ===== 全宽：价格概览条 ===== -->
              <div class="price-hero" v-if="analysisOverview.realTimeMarket">
                <div class="price-hero-main">
                  <div class="price-hero-current">
                    <div class="ph-label">{{ $t('analysis.currentPrice') }}</div>
                    <div class="ph-price" :class="(analysisOverview.realTimeMarket.changePercent ?? 0) >= 0 ? 'up' : 'down'">
                      ¥{{ formatPrice(analysisOverview.realTimeMarket.currentPrice) }}
                    </div>
                  </div>
                  <div class="price-hero-change">
                    <div class="ph-change-pct" :class="(analysisOverview.realTimeMarket.changePercent ?? 0) >= 0 ? 'up' : 'down'">
                      {{ (analysisOverview.realTimeMarket.changePercent ?? 0) >= 0 ? '+' : '' }}{{ formatPercent(analysisOverview.realTimeMarket.changePercent) }}%
                    </div>
                    <div class="ph-change-amt" :class="(analysisOverview.realTimeMarket.changePercent ?? 0) >= 0 ? 'up' : 'down'">
                      {{ $t('analysis.changeAmount') }} {{ (analysisOverview.realTimeMarket.changePercent ?? 0) >= 0 ? '+' : '' }}{{ formatPrice(analysisOverview.realTimeMarket.changeAmount) }}
                    </div>
                  </div>
                  <div class="price-hero-stats">
                    <div class="ph-stat">
                      <span class="ph-stat-label">{{ $t('analysis.open') }}</span>
                      <span class="ph-stat-value">{{ formatPrice(analysisOverview.realTimeMarket.openPrice) }}</span>
                    </div>
                    <div class="ph-stat">
                      <span class="ph-stat-label">{{ $t('analysis.high') }}</span>
                      <span class="ph-stat-value high">{{ formatPrice(analysisOverview.realTimeMarket.highPrice) }}</span>
                    </div>
                    <div class="ph-stat">
                      <span class="ph-stat-label">{{ $t('analysis.low') }}</span>
                      <span class="ph-stat-value low">{{ formatPrice(analysisOverview.realTimeMarket.lowPrice) }}</span>
                    </div>
                    <div class="ph-stat">
                      <span class="ph-stat-label">{{ $t('analysis.prevClose') }}</span>
                      <span class="ph-stat-value">{{ formatPrice(analysisOverview.realTimeMarket.prevClosePrice) }}</span>
                    </div>
                  </div>
                  <div class="price-hero-volume">
                    <div class="ph-vol-item">
                      <span class="ph-vol-label">{{ $t('analysis.volume') }}</span>
                      <span class="ph-vol-value">{{ formatVolume(analysisOverview.realTimeMarket.volume) }}</span>
                    </div>
                    <div class="ph-vol-divider"></div>
                    <div class="ph-vol-item">
                      <span class="ph-vol-label">{{ $t('analysis.turnover') }}</span>
                      <span class="ph-vol-value">{{ formatTurnover(analysisOverview.realTimeMarket.turnover) }}</span>
                    </div>
                    <div class="ph-vol-divider"></div>
                    <div class="ph-vol-item">
                      <span class="ph-vol-label">{{ $t('analysis.turnoverRate') }}</span>
                      <span class="ph-vol-value">{{ analysisOverview.realTimeMarket.turnoverRate == null ? '--' : `${formatPercent(analysisOverview.realTimeMarket.turnoverRate)}%` }}</span>
                    </div>
                  </div>
                  <div class="price-hero-stock">
                    <div class="ph-stock-code">{{ selectedRecord?.stockCode }}</div>
                    <div class="ph-stock-name">{{ selectedRecord?.stockName }}</div>
                  </div>
                </div>
                <div class="price-fundamentals">
                  <StockValuation :valuation="analysisOverview.realTimeMarket" :industry="analysisOverview.industry" />
                  <small v-if="analysisOverview.realTimeMarket.valuationDate">
                    {{ $t('marketWorkbench.valuation.source', { date: analysisOverview.realTimeMarket.valuationDate }) }}
                  </small>
                </div>
              </div>

              <div class="overview-cols">
                <div class="overview-col">
                  <div class="overview-section" v-if="analysisOverview.coreInsight">
                    <div class="section-title">
                      <InboxOutlined /> {{ $t('analysis.coreInsight') }}
                    </div>
                    <ReportContent class="core-insight-text" :html="analysisOverview.coreInsight" />
                  </div>
                  <div class="overview-section" v-if="analysisOverview.relatedSectors?.length">
                    <div class="section-title">
                      <AppstoreOutlined /> {{ $t('analysis.relatedSectors') }}
                    </div>
                    <div class="sectors-inline">
                      <a-tag v-for="(sector, idx) in analysisOverview.relatedSectors" :key="idx" color="blue">{{ sector }}</a-tag>
                    </div>
                  </div>
                </div>

                <div class="overview-col">
                  <div class="overview-section" v-if="analysisOverview.dataPivot">
                    <div class="section-title">
                      <BarChartOutlined /> {{ $t('analysis.techIndicators') }}
                    </div>
                    <div class="ma-bars">
                      <div class="ma-bar-item">
                        <div class="ma-bar-label">MA5</div>
                        <div class="ma-bar-track">
                          <div class="ma-bar-fill ma5" :style="{ width: getMaBarWidth(analysisOverview.dataPivot.ma5, analysisOverview.dataPivot) + '%' }"></div>
                        </div>
                        <div class="ma-bar-value">{{ formatPrice(analysisOverview.dataPivot.ma5) }}</div>
                      </div>
                      <div class="ma-bar-item">
                        <div class="ma-bar-label">MA20</div>
                        <div class="ma-bar-track">
                          <div class="ma-bar-fill ma20" :style="{ width: getMaBarWidth(analysisOverview.dataPivot.ma20, analysisOverview.dataPivot) + '%' }"></div>
                        </div>
                        <div class="ma-bar-value">{{ formatPrice(analysisOverview.dataPivot.ma20) }}</div>
                      </div>
                      <div class="ma-bar-item">
                        <div class="ma-bar-label">MA60</div>
                        <div class="ma-bar-track">
                          <div class="ma-bar-fill ma60" :style="{ width: getMaBarWidth(analysisOverview.dataPivot.ma60, analysisOverview.dataPivot) + '%' }"></div>
                        </div>
                        <div class="ma-bar-value">{{ formatPrice(analysisOverview.dataPivot.ma60) }}</div>
                      </div>
                    </div>
                    <div class="sr-levels">
                      <div class="sr-card support">
                        <div class="sr-icon">🛡️</div>
                        <div class="sr-body">
                          <div class="sr-label">{{ $t('analysis.supportLevel') }}</div>
                          <div class="sr-value">{{ formatPrice(analysisOverview.dataPivot.supportLevel) }}</div>
                        </div>
                      </div>
                      <div class="sr-card resistance">
                        <div class="sr-icon">🚧</div>
                        <div class="sr-body">
                          <div class="sr-label">{{ $t('analysis.resistanceLevel') }}</div>
                          <div class="sr-value">{{ formatPrice(analysisOverview.dataPivot.resistanceLevel) }}</div>
                        </div>
                      </div>
                    </div>
                    <div class="macd-section" v-if="analysisOverview.dataPivot.macdSignal">
                      <div class="macd-header">{{ $t('analysis.macdSignal') }}</div>
                      <div class="macd-grid">
                        <div class="macd-item">
                          <span class="macd-label">{{ $t('analysis.macdDif') }}</span>
                          <span class="macd-value" :class="(analysisOverview.dataPivot.macdDif ?? 0) >= 0 ? 'macd-up' : 'macd-down'">{{ formatPrice(analysisOverview.dataPivot.macdDif) }}</span>
                        </div>
                        <div class="macd-item">
                          <span class="macd-label">{{ $t('analysis.macdDea') }}</span>
                          <span class="macd-value" :class="(analysisOverview.dataPivot.macdDea ?? 0) >= 0 ? 'macd-up' : 'macd-down'">{{ formatPrice(analysisOverview.dataPivot.macdDea) }}</span>
                        </div>
                        <div class="macd-item">
                          <span class="macd-label">{{ $t('analysis.macdBar') }}</span>
                          <span class="macd-value" :class="(analysisOverview.dataPivot.macdBar ?? 0) >= 0 ? 'macd-up' : 'macd-down'">{{ formatPrice(analysisOverview.dataPivot.macdBar) }}</span>
                        </div>
                      </div>
                      <div class="macd-signal-text">{{ analysisOverview.dataPivot.macdSignal }}</div>
                    </div>
                  </div>

                  <div class="overview-section" v-if="analysisOverview.battlePlan">
                    <div class="section-title">
                      <AimOutlined /> {{ $t('analysis.battlePlan') }}
                    </div>
                    <div class="bp-grid">
                      <div class="bp-card ideal">
                        <div class="bp-header">🎯 {{ $t('analysis.idealEntry') }}</div>
                        <div class="bp-price">{{ formatPrice(analysisOverview.battlePlan.idealEntryPrice) }}</div>
                        <div class="bp-desc" v-if="analysisOverview.battlePlan.idealEntryDesc">{{ analysisOverview.battlePlan.idealEntryDesc }}</div>
                      </div>
                      <div class="bp-card suboptimal">
                        <div class="bp-header">📌 {{ $t('analysis.suboptimalEntry') }}</div>
                        <div class="bp-price">{{ formatPrice(analysisOverview.battlePlan.suboptimalEntryPrice) }}</div>
                        <div class="bp-desc" v-if="analysisOverview.battlePlan.suboptimalEntryDesc">{{ analysisOverview.battlePlan.suboptimalEntryDesc }}</div>
                      </div>
                      <div class="bp-card stoploss">
                        <div class="bp-header">🛑 {{ $t('analysis.stopLoss') }}</div>
                        <div class="bp-price">{{ formatPrice(analysisOverview.battlePlan.stopLossPrice) }}</div>
                        <div class="bp-desc" v-if="analysisOverview.battlePlan.stopLossDesc">{{ analysisOverview.battlePlan.stopLossDesc }}</div>
                      </div>
                      <div class="bp-card target">
                        <div class="bp-header">🎊 {{ $t('analysis.target') }}</div>
                        <div class="bp-price">{{ formatPrice(analysisOverview.battlePlan.targetPrice) }}</div>
                        <div class="bp-desc" v-if="analysisOverview.battlePlan.targetDesc">{{ analysisOverview.battlePlan.targetDesc }}</div>
                      </div>
                    </div>
                    <div class="bp-rr" v-if="analysisOverview.battlePlan.riskRewardRatio">
                      <span class="bp-rr-label">{{ $t('analysis.riskReward') }}</span>
                      <span class="bp-rr-value">1:{{ analysisOverview.battlePlan.riskRewardRatio }}</span>
                    </div>
                  </div>

                  <div class="overview-section" v-if="analysisOverview.dataPivot">
                    <div class="section-title">
                      <PieChartOutlined /> {{ $t('analysis.chipDistribution') }}
                    </div>
                    <div class="chip-compact">
                      <div class="cc-pl" v-if="analysisOverview.dataPivot.profitRatio != null">
                        <span class="cc-pl-item cc-profit">{{ $t('analysis.profitChips') }} +{{ formatPercent(analysisOverview.dataPivot.profitRatio) }}%</span>
                        <span class="cc-pl-divider">|</span>
                        <span class="cc-pl-item cc-loss">{{ $t('analysis.lossChips') }} -{{ formatPercent(analysisOverview.dataPivot.lossRatio) }}%</span>
                      </div>
                      <div class="cc-grid" v-if="analysisOverview.dataPivot.profitRatio != null">
                        <div class="cc-cell" v-if="analysisOverview.dataPivot.avgCostPrice">
                          <span class="cc-label">{{ $t('analysis.avgCost') }}</span>
                          <span class="cc-value">¥{{ formatPrice(analysisOverview.dataPivot.avgCostPrice) }}</span>
                        </div>
                        <div class="cc-cell">
                          <span class="cc-label">{{ $t('analysis.chipConcentration') }}</span>
                          <span class="cc-value">{{ formatPercent(analysisOverview.dataPivot.chipConcentration) }}%</span>
                        </div>
                        <div class="cc-cell" v-if="analysisOverview.dataPivot.cost90Low">
                          <span class="cc-label">{{ $t('analysis.cost90Range') }}</span>
                          <span class="cc-value">{{ formatPrice(analysisOverview.dataPivot.cost90Low) }}~{{ formatPrice(analysisOverview.dataPivot.cost90High) }}</span>
                        </div>
                        <div class="cc-cell" v-if="analysisOverview.dataPivot.cost70Low">
                          <span class="cc-label">{{ $t('analysis.cost70Range') }}</span>
                          <span class="cc-value">{{ formatPrice(analysisOverview.dataPivot.cost70Low) }}~{{ formatPrice(analysisOverview.dataPivot.cost70High) }}</span>
                        </div>
                      </div>
                      <div class="cc-summary" v-if="analysisOverview.dataPivot.chipSummary">
                        {{ analysisOverview.dataPivot.chipSummary }}
                      </div>
                    </div>
                  </div>
                </div>

                <div class="overview-col">
                  <div class="overview-section" v-if="analysisOverview.topFreeShareholdersData">
                    <div class="section-title">
                      <TeamOutlined /> {{ $t('analysis.topFreeShareholders') }}
                    </div>
                    <FreeShareholdersTable :holders="getTopShareholders(analysisOverview.topFreeShareholdersData)" compact />
                    <div class="shareholder-analysis" v-if="analysisOverview.topFreeShareholdersAnalysis">
                      {{ analysisOverview.topFreeShareholdersAnalysis }}
                    </div>
                  </div>

                  <div class="overview-section" v-if="analysisOverview.newsList?.length">
                    <div class="section-title">
                      <MessageOutlined /> {{ $t('analysis.relatedNews') }}
                    </div>
                    <div class="news-list-compact">
                      <div 
                        v-for="(news, index) in analysisOverview.newsList.slice(0, 3)" 
                        :key="index"
                        class="news-item-compact"
                      >
                        <div class="news-title-compact">
                          <span class="news-number-compact">{{ index + 1 }}.</span>
                          <span>{{ news.title }}</span>
                        </div>
                        <div class="news-summary-compact">{{ news.summary }}</div>
                        <div class="news-meta-compact">
                          <span class="news-source-compact">{{ news.source }}</span>
                          <span class="news-time-compact">{{ formatDateTime(news.publishTime) }}</span>
                        </div>
                        <a 
                          v-if="news.url"
                          :href="news.url" 
                          target="_blank" 
                          class="news-link"
                        >
                           {{ $t('analysis.viewOriginal') }} <LinkOutlined />
                        </a>
                      </div>
                    </div>
                    <div class="view-more-news" v-if="analysisOverview.newsList?.length > 3">
                      <a-button type="link" @click="showDetail = true">
                        {{ $t('analysis.moreNews') }} <RightOutlined />
                      </a-button>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            <!-- 默认提示 -->
            <div v-else class="empty-result">
              <SearchOutlined />
              <p>{{ $t('analysis.selectRecordHint') }}</p>
            </div>
          </a-card>
        </div>
      </div>
    </div>

    <!-- 详情弹窗 -->
    <a-modal 
      v-if="showDetail"
      :title="`${selectedRecord?.stockCode} - ${selectedRecord?.stockName} ${$t('analysis.analysisReport')}`"
      :visible="showDetail"
      :footer="null"
      width="1200px"
      :style="{ top: '20px' }"
      class="detail-modal"
      @cancel="showDetail = false"
    >
      <div class="detail-content">
        <div class="detail-section">
          <h3><FileTextOutlined /> {{ $t('analysis.analysisReport') }}</h3>
          <p v-if="selectedRecord?.errorMessage">{{ selectedRecord.errorMessage }}</p>
          <ReportContent v-else :html="selectedRecord?.analysisResult" />
        </div>
        
        <!-- 新闻列表 -->
        <div class="detail-section" v-if="selectedRecord?.newsList?.length">
          <h3><MessageOutlined /> {{ $t('analysis.detailNews') }}</h3>
          <div class="news-list">
            <div 
              v-for="(news, index) in selectedRecord.newsList"
              :key="index"
              class="news-item"
            >
              <div class="news-title">
                <span class="news-number">{{ index + 1 }}.</span>
                <span>{{ news.title }}</span>
              </div>
              <div class="news-summary">{{ news.summary }}</div>
              <div class="news-meta">
                <span class="news-source">{{ news.source }}</span>
                <span class="news-time">{{ formatDateTime(news.publishTime) }}</span>
              </div>
              <a 
                v-if="news.url"
                :href="news.url" 
                target="_blank" 
                class="news-link"
              >
                <FileTextOutlined /> {{ $t('analysis.viewDetail') }}
              </a>
            </div>
          </div>
        </div>
        
        <!-- 新闻摘要（文本格式） -->
        <div class="detail-section" v-if="selectedRecord?.newsSummary && !selectedRecord?.newsList?.length">
          <h3><MessageOutlined /> {{ $t('analysis.newsSummary') }}</h3>
          <div class="news-summary-text">{{ selectedRecord.newsSummary }}</div>
        </div>
        
        <div class="detail-meta">
          <span>{{ $t('analysis.analysisTime') }}{{ formatTime(selectedRecord?.createdAt || selectedRecord?.createTime) }}</span>
          <span>{{ $t('analysis.analysisType') }}{{ selectedRecord?.analysisType }}</span>
          <span>{{ $t('analysis.confidence') }}{{ ((selectedRecord?.confidenceScore ?? 0) * 100).toFixed(0) }}%</span>
        </div>
      </div>
    </a-modal>
  </div>
</template>

<script setup lang="ts">
import {computed, onMounted, onUnmounted, reactive, ref} from 'vue';
import {useRoute, useRouter} from 'vue-router';
import AnalysisHistory from '../components/AnalysisHistory.vue';
import FreeShareholdersTable from '../components/FreeShareholdersTable.vue';
import { useStockSearch } from '../composables/useStockSearch';
import ReportContent from '../components/ReportContent.vue';
import StockValuation from '../components/StockValuation.vue';
import {useI18n} from 'vue-i18n';
import {
  createAnalysis,
  deleteAnalysis,
  getAnalysisById,
  getAnalysisCursor,
  getAnalysisDetail,
  getNotificationConfigs,
  getQueueStatus,
  pushToFeishu as pushToFeishuApi
} from '../api';
import {message} from 'ant-design-vue';
import {
  AimOutlined,
  AppstoreOutlined,
  BarChartOutlined,
  FileTextOutlined,
  InboxOutlined,
  LinkOutlined,
  MessageOutlined,
  PieChartOutlined,
  PlayCircleOutlined,
  RightOutlined,
  SearchOutlined,
  SendOutlined,
  TeamOutlined
} from '@ant-design/icons-vue';

const router = useRouter();
const route = useRoute();
const { t } = useI18n();
const form = reactive({
  stockCode: '',
  analysisType: t('analysis.comprehensiveAnalysis'),
  pushToFeishu: false
});
const analysisRecords = ref([]);
const selectedRecord = ref(null);
const analysisOverview = ref(null);
const showDetail = ref(false);
const submitting = ref(false);
const pushingFeishu = ref(false);
const { stockOptions, handleStockSearch } = useStockSearch();
const queueStatus = ref(null);
const cursor = ref(null);
const hasMore = ref(true);
const loadingMore = ref(false);
const allLoaded = ref(false);

let pollingTimer = null;

// 分析中记录
const analyzingRecords = computed(() => {
  return analysisRecords.value.filter(r => r.status === 'ANALYZING');
});

// 分析完成记录
const completedRecords = computed(() => {
  return analysisRecords.value.filter(r => r.status !== 'ANALYZING');
});

const handleStockSelect = (value) => {
  form.stockCode = value;
};
const handleFeishuCheck = async (e) => {
  if (e.target.checked) {
    try {
      const response = await getNotificationConfigs();
      const feishuConfig = response.data.find(c => c.channelType === 'FEISHU' && c.isActive);
      if (!feishuConfig) {
        message.warning(t('analysis.feishuNotConfigured'));
        form.pushToFeishu = false;
      }
    }
    catch {
      message.warning(t('analysis.feishuCheckFailed'));
      form.pushToFeishu = false;
    }
  }
};

const handleAnalyze = async () => {
  if (!form.stockCode) {
    message.warning(t('analysis.inputStockCode'));
    return;
  }
  submitting.value = true;

  try {
    await createAnalysis(form);
    message.success(t('analysis.analysisCreated'));
  }
  catch (error) {
    message.error(error.response?.data?.message || t('analysis.analysisFailed'));
  }
  finally {
    submitting.value = false;
    await loadMore(true);
    await loadQueueStatus();
  }
};

const handlePushToFeishu = async () => {
  if (!selectedRecord.value?.id) return;
  pushingFeishu.value = true;
  try {
    await pushToFeishuApi(selectedRecord.value.id);
    message.success(t('analysis.feishuPushSuccess'));
  } catch (error) {
    message.error(error.response?.data?.message || t('analysis.feishuPushFailed'));
  } finally {
    pushingFeishu.value = false;
  }
};

const loadMore = async (reset = false) => {
  if (!reset && (!hasMore.value || loadingMore.value)) return;
  if (reset) {
    cursor.value = null;
    hasMore.value = true;
    allLoaded.value = false;
  }
  loadingMore.value = true;
  try {
    const response = await getAnalysisCursor(cursor.value);
    const result = response.data;
    const items = result.items || [];
    if (reset) {
      analysisRecords.value = items;
    } else {
      analysisRecords.value = analysisRecords.value.concat(items);
    }
    hasMore.value = result.hasMore;
    cursor.value = result.nextCursor;
    if (!hasMore.value) {
      allLoaded.value = true;
    }
  }
  catch (error) {
    console.error('加载分析记录失败:', error);
  }
  finally {
    loadingMore.value = false;
  }
};

// 轮询时仅刷新第一页，合并状态变化和新记录
const pollRefresh = async () => {
  try {
    const response = await getAnalysisCursor(null, 10);
    const result = response.data;
    const freshItems = result.items || [];
    if (freshItems.length === 0) return;
    const existingIds = new Set(analysisRecords.value.map(r => r.id));
    let changed = false;
    // 更新已有记录的状态
    for (const fresh of freshItems) {
      const index = analysisRecords.value.findIndex(r => r.id === fresh.id);
      if (index >= 0) {
        if (analysisRecords.value[index].status !== fresh.status) {
          analysisRecords.value[index] = fresh;
          changed = true;
        }
      }
    }
    // 将新记录（不在现有列表中的）添加到顶部
    const newItems = freshItems.filter(f => !existingIds.has(f.id));
    if (newItems.length > 0) {
      analysisRecords.value = newItems.concat(analysisRecords.value);
      changed = true;
    }
    if (changed) {
      console.log('分析记录数据已更新');
    }
  } catch (error) {
    console.error('轮询刷新失败:', error);
  }
};

const loadQueueStatus = async () => {
  try {
    const response = await getQueueStatus();
    queueStatus.value = response.data;
  }
  catch (error) {
    console.error('加载队列状态失败:', error);
  }
};

const selectRecord = async (record) => {
  // 只有分析完成的记录才能查看详情
  if (record.status === 'ANALYZING') {
    message.info('该任务正在进行中，请稍后再查看');
    return;
  }
  displayAnalysis(record);
  const response = await getAnalysisDetail(record.id).catch(() => null);
  if (!response || selectedRecord.value?.id !== record.id) return;
  Object.assign(record, response.data);
  displayAnalysis(record);
};

const displayAnalysis = (data) => {
  selectedRecord.value = data;
  try {
    // 解析分析概览JSON
    let parsedOverview = {};
    if (data.analysisOverview) {
      try {
        parsedOverview = JSON.parse(data.analysisOverview);
      } catch (e) {
        console.error('解析分析概览失败:', e);
      }
    }
    
    const sectors = parsedOverview.relatedSectors || [];
    const industry = parsedOverview.realTimeMarket?.industry || sectors[0];
    analysisOverview.value = {
      currentPrice: data.currentPrice || '--',
      changePercent: data.changePercent || 0,
      changeAmount: data.changeAmount || 0,
      priceTimestamp: data.priceTimestamp || '',
      tradingStatus: data.tradingStatus || 'trading',
      suggestion: data.suggestion || '观望',
      shortTermSuggestion: data.shortTermSuggestion || '',
      mediumTermSuggestion: data.mediumTermSuggestion || '',
      riskLevel: data.riskLevel || 'medium',
      positionSizing: data.positionSizing || 50,
      trend: data.trend || '震荡',
      trendConfidence: data.trendConfidence || 50,
      dailyTrend: data.dailyTrend || 'neutral',
      weeklyTrend: data.weeklyTrend || 'neutral',
      monthlyTrend: data.monthlyTrend || 'neutral',
      technicalIndicators: data.technicalIndicators ? JSON.parse(data.technicalIndicators) : {},
      coreInsight: parsedOverview.coreInsight || '',
      industry,
      relatedSectors: sectors.filter(sector => sector !== industry),
      levels: data.levels ? JSON.parse(data.levels) : { support: '--', resistance: '--' },
      supportLevels: data.supportLevels ? JSON.parse(data.supportLevels) : [],
      resistanceLevels: data.resistanceLevels ? JSON.parse(data.resistanceLevels) : [],
      newsSummary: data.newsSummary || '暂无资讯',
      newsList: typeof data.newsList === 'string' ? (data.newsList ? JSON.parse(data.newsList) : []) : (data.newsList || []),
      
      // 新的分析概览模块
      realTimeMarket: parsedOverview.realTimeMarket || null,
      dataPivot: parsedOverview.dataPivot || null,
      battlePlan: parsedOverview.battlePlan || null,
      positionAdvice: parsedOverview.positionAdvice || null,
      checkList: parsedOverview.checkList || null,
      topFreeShareholdersData: parsedOverview.topFreeShareholdersData || null,
      topFreeShareholdersAnalysis: parsedOverview.topFreeShareholdersAnalysis || ''
    };
  }
  catch (error) {
    analysisOverview.value = null;
  }
};
const handleDelete = async (id) => {
 try {
 await deleteAnalysis(id);
  message.success(t('analysis.deleteSuccess'));
  analysisRecords.value = analysisRecords.value.filter(r => r.id !== id);
  if (selectedRecord.value?.id === id) {
    selectedRecord.value = null;
    analysisOverview.value = null;
    showDetail.value = false;
  }
  }
  catch (error) {
  message.error(t('analysis.deleteFailed'));
 }
};

const formatTime = (time, options) => {
  return time ? new Date(time).toLocaleString('zh-CN', options) : '-';
};
const formatDateTime = (time) => {
 if (!time) return '-';
 const date = new Date(time);
 const year = date.getFullYear();
 const month = String(date.getMonth() + 1).padStart(2, '0');
 const day = String(date.getDate()).padStart(2, '0');
 const hours = String(date.getHours()).padStart(2, '0');
 const minutes = String(date.getMinutes()).padStart(2, '0');
 const seconds = String(date.getSeconds()).padStart(2, '0');
 return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
};


// 计算均线柱状图宽度（相对当前价的比例）
const getMaBarWidth = (maValue, dataPivot) => {
  if (!maValue || !dataPivot?.currentPrice) return 50;
  const ma = parseFloat(maValue);
  const price = parseFloat(dataPivot.currentPrice);
  if (isNaN(ma) || isNaN(price) || price === 0) return 50;
  const ratio = ma / price;
  // ratio > 1 means MA above current price, < 1 means below
  // cap between 30% and 100%
  return Math.min(Math.max(Math.round(ratio * 80), 30), 100);
};

// 格式化价格（2位小数）
const formatPrice = (price) => {
  if (!price || price === '--') return '--';
  const num = parseFloat(price);
  if (isNaN(num)) return price;
  return num.toFixed(2);
};

// 格式化百分比（2位小数）
const formatPercent = (percent) => {
  if (!percent && percent !== 0) return '--';
  const num = parseFloat(percent);
  if (isNaN(num)) return percent;
  return num.toFixed(2);
};

// 解析十大流通股东数据
const getTopShareholders = (data) => {
  if (!data) return [];
  try {
    const parsed = typeof data === 'string' ? JSON.parse(data) : data;
    return Array.isArray(parsed?.data) ? parsed.data : [];
  } catch {
    return [];
  }
};

// 格式化筹码集中度（原值0~1，转为百分比）(1位小数)
const formatChipConcentration = (concentration) => {
  if (!concentration && concentration !== 0) return '--';
  const num = parseFloat(concentration);
  if (isNaN(num)) return concentration;
  return (num * 100).toFixed(1);
};

// 格式化成交量
const formatVolume = (volume) => {
  if (!volume || volume === '--') return '--';
  const num = parseFloat(volume);
  if (isNaN(num)) return volume;
  if (num >= 100000000) {
    return (num / 100000000).toFixed(2) + '亿';
  } else if (num >= 10000) {
    return (num / 10000).toFixed(2) + '万';
  }
  return num.toString();
};

// 格式化成交额
const formatTurnover = (turnover) => {
  if (!turnover || turnover === '--') return '--';
  const num = parseFloat(turnover);
  if (isNaN(num)) return turnover;
  if (num >= 100000000) {
    return (num / 100000000).toFixed(2) + '亿';
  } else if (num >= 10000) {
    return (num / 10000).toFixed(2) + '万';
  }
  return num.toString();
};

// 计算均线折线图数据点
const getMaChartData = () => {
  if (!analysisOverview.value?.movingAverages) return [];
  return analysisOverview.value.movingAverages.map(ma => ({
    label: ma.label,
    value: parseFloat(ma.value) || 0,
    color: getMaColor(ma.label)
  }));
};

// 生成均线折线图点坐标
const getMaLinePoints = () => {
  const data = getMaChartData();
  if (data.length === 0) return '';
  
  const values = data.map(d => d.value);
  const min = Math.min(...values) * 0.95;
  const max = Math.max(...values) * 1.05;
  const range = max - min || 1;
  
  return data.map((d, i) => {
    const x = 30 + (i * (140 / (data.length - 1)));
    const y = 70 - ((d.value - min) / range) * 60;
    return `${x},${y}`;
  }).join(' ');
};

// 生成均线折线图点数组
const getMaLinePointsArray = () => {
  const data = getMaChartData();
  if (data.length === 0) return [];
  
  const values = data.map(d => d.value);
  const min = Math.min(...values) * 0.95;
  const max = Math.max(...values) * 1.05;
  const range = max - min || 1;
  
  return data.map((d, i) => ({
    x: 30 + (i * (140 / (data.length - 1))),
    y: 70 - ((d.value - min) / range) * 60,
    value: d.value,
    label: d.label
  }));
};

// 获取均线颜色
const getMaColor = (label) => {
  const colors = {
    'MA5': '#1a1a1a',
    'MA20': '#7c3aed',
    'MA60': '#ca8a04',
    'ma5': '#1a1a1a',
    'ma20': '#7c3aed',
    'ma60': '#ca8a04'
  };
  return colors[label] || '#666';
};

// 格式化时间戳
const formatTimestamp = (timestamp) => {
  if (!timestamp) return '--';
  try {
    return new Date(timestamp).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  } catch {
    return timestamp;
  }
};

// 获取相关性评分颜色
const getCorrelationColor = (score) => {
  const num = parseFloat(score);
  if (num >= 80) return 'green';
  if (num >= 60) return 'blue';
  if (num >= 40) return 'yellow';
  return 'gray';
};

const getStatusText = (status) => {
  const texts = {
    'ANALYZING': t('home.analyzing'),
    'COMPLETED': t('home.completed'),
    'FAILED': t('home.failed')
  };
  return texts[status] || status;
};

const refreshRecords = async () => {
  await loadMore(true);
  await loadQueueStatus();
  
  // 检查是否需要启动或停止轮询
  checkPollingStatus();
};

// 检查轮询状态，实现定时轮询
const checkPollingStatus = () => {
  // 如果轮询未启动，则启动轮询
  if (!pollingTimer) {
    pollingTimer = setInterval(() => {
      pollRefresh();
      loadQueueStatus();
    }, 30000); // 30秒间隔
    console.log('定时轮询已启动，间隔30秒');
  }
};

// 停止轮询
const stopPolling = () => {
  if (pollingTimer) {
    clearInterval(pollingTimer);
    pollingTimer = null;
    console.log('轮询已停止');
  }
};

onMounted(() => {
  loadMore(true);
  loadQueueStatus();

  // 从 query 参数中读取标的代码（来自持仓页面跳转）
  const stockCode = route.query.stockCode;
  if (stockCode) {
    form.stockCode = stockCode;
    handleStockSearch(stockCode);
  }

  // 从 query 参数中读取分析记录ID（来自首页跳转）
  const recordId = route.query.id;
  if (recordId) {
    loadMore(true).then(async () => {
      const found = analysisRecords.value.find(r => r.id === Number(recordId))
      if (found) {
        await selectRecord(found)
      } else {
        try {
          const res = await getAnalysisById(Number(recordId))
          if (res.data) {
            await selectRecord(res.data)
          }
        } catch {
          // ignore
        }
      }
    })
  }

  // 页面加载完成后自动启动定时轮询
  setTimeout(() => {
    checkPollingStatus();
  }, 100);
});

onUnmounted(() => {
  stopPolling();
});
</script>

<style scoped>
.queue-status {
  font-size: 12px;
  color: var(--theme-text, #666);
}

.queue-info {
  display: flex;
  align-items: center;
  gap: 4px;
}

.queue-icon {
  font-size: 12px;
  color: var(--theme-blue, #1890ff);
}

.pending-count {
  color: var(--theme-amber, #faad14);
}

/* 右侧面板 */
.right-panel {
  display: flex;
  flex-direction: column;
  gap: var(--workspace-gap);
}

.top-section {
  flex-shrink: 0;
}

.analysis-form-card {
  border-radius: 12px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
  overflow: hidden;
}

.analysis-form {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.form-row {
  display: flex;
  gap: 16px;
  align-items: flex-start;
  flex-wrap: wrap;
}

.form-item-inline {
  flex: 1;
  min-width: 200px;
  margin-bottom: 0;
}

.form-item-inline .ant-form-item-label {
  padding: 0 0 4px 0;
}

.form-item-inline .ant-form-item-label > label {
  font-size: 13px;
  color: var(--theme-text, #555);
  font-weight: 500;
}

.stock-input,
.type-select {
  width: 100%;
  min-width: 200px;
}

.stock-input-short {
  width: 220px;
  max-width: 280px;
}

.checkbox-row {
  display: flex;
  gap: 24px;
  flex-wrap: wrap;
  padding: 8px 0;
  align-items: center;
}

.checkbox-row .ant-checkbox-wrapper {
  margin-left: 0;
  display: inline-flex;
  align-items: center;
}

.button-row {
  display: flex;
  gap: 12px;
  padding-top: 8px;
  flex-wrap: wrap;
}

.button-row .ant-btn {
  min-width: 120px;
}

/* 水平布局表单 */
.analysis-form-inline {
  display: flex;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}

.form-item-compact {
  margin-bottom: 0;
}

.stock-input-inline {
  width: 220px;
  max-width: 280px;
}

/* 右下：分析结果概览 */
.bottom-section { flex: 1; min-width: 0; min-height: 0; }

/* ===== 三栏布局 ===== */
.overview-cols {
  display: grid;
  grid-template-columns: 4fr 3fr 3fr;
  gap: 8px;
  align-items: start;
}

.overview-col {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.overview-section {
  background: var(--theme-surface, #fff);
  border-radius: 8px;
  padding: 10px;
  border: 1px solid var(--theme-line, #e8e8e8);
}

.section-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 13px;
  font-weight: 600;
  color: var(--theme-text, #333);
  margin-bottom: 8px;
}

.sectors-inline {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

/* ===== 价格概览条（Hero） ===== */
.price-hero {
  background: linear-gradient(135deg, var(--theme-raised, #1a1a2e) 0%, var(--theme-raised, #16213e) 50%, #0f3460 100%);
  border-radius: 10px;
  margin: 0 0 8px 0;
  padding: 12px 24px;
  color: var(--theme-text, #fff);
}

.price-fundamentals {
  container-type: inline-size;
  border-top: 1px solid var(--workspace-line);
  margin-top: 10px;
  padding-top: 6px;
}

.price-fundamentals small {
  display: block;
  padding-inline: 6px;
  color: var(--workspace-muted);
  font-size: 11px;
}

.price-hero-stock {
  margin-left: auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.ph-stock-code {
  font-size: 18px;
  font-weight: 700;
  line-height: 1.2;
}

.ph-stock-name {
  font-size: 12px;
  font-weight: 600;
  opacity: 0.85;
  line-height: 1.2;
}

.price-hero-main {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}

.price-hero-current {
  display: flex;
  flex-direction: column;
  align-items: center;
  min-width: 100px;
}

.ph-label {
  font-size: 11px;
  color: var(--theme-text, rgba(255,255,255,0.6));
  margin-bottom: 2px;
  text-transform: uppercase;
  letter-spacing: 1px;
}

.ph-price {
  font-size: 30px;
  font-weight: 800;
  line-height: 1.1;
  letter-spacing: -1px;
}

.ph-price.up { color: var(--theme-red, #ff4757); }
.ph-price.down { color: var(--theme-green, #006d2c); }

.price-hero-change {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
  padding-left: 20px;
  border-left: 1px solid rgba(255,255,255,0.15);
}

.ph-change-pct {
  font-size: 20px;
  font-weight: 700;
}
.ph-change-pct.up { color: var(--theme-red, #ff4757); }
.ph-change-pct.down { color: var(--theme-green, #006d2c); }

.ph-change-amt {
  font-size: 12px;
  opacity: 0.8;
}
.ph-change-amt.up { color: var(--theme-red, #ff4757); }
.ph-change-amt.down { color: var(--theme-green, #006d2c); }

.price-hero-stats {
  display: flex;
  gap: 14px;
  padding-left: 20px;
  border-left: 1px solid rgba(255,255,255,0.15);
}

.ph-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.ph-stat-label {
  font-size: 11px;
  color: var(--theme-text, rgba(255,255,255,0.5));
}

.ph-stat-value {
  font-size: 15px;
  font-weight: 600;
}
.ph-stat-value.high { color: var(--theme-red, #ff4757); }
.ph-stat-value.low { color: var(--theme-green, #006d2c); }

.price-hero-volume {
  display: flex;
  align-items: center;
  gap: 10px;
  padding-left: 20px;
  border-left: 1px solid rgba(255,255,255,0.15);
  flex: 1;
  flex-wrap: wrap;
}

.ph-vol-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 2px;
}

.ph-vol-label {
  font-size: 11px;
  color: var(--theme-text, rgba(255,255,255,0.5));
}

.ph-vol-value {
  font-size: 14px;
  font-weight: 600;
}

.ph-vol-divider {
  width: 1px;
  height: 24px;
  background: rgba(255,255,255,0.1);
}

/* ===== 技术面关键指标 - 均线条形图 ===== */
.ma-section-block {
  background: var(--theme-surface, #fff);
  border-radius: 12px;
  padding: 14px;
  border: 1px solid var(--theme-line, #e8e8e8);
}

.ma-bars {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 10px;
}

.ma-bar-item {
  display: flex;
  align-items: center;
  gap: 10px;
}

.ma-bar-label {
  font-size: 12px;
  font-weight: 600;
  color: var(--theme-text, #555);
  width: 40px;
  flex-shrink: 0;
}

.ma-bar-track {
  flex: 1;
  height: 16px;
  background: var(--theme-raised, #f0f0f0);
  border-radius: 8px;
  overflow: hidden;
}

.ma-bar-fill {
  height: 100%;
  border-radius: 8px;
  transition: width 0.5s ease;
  min-width: 4px;
}

.ma-bar-fill.ma5 { background: linear-gradient(90deg, var(--theme-raised, #1a1a1a), var(--theme-raised, #444444)); }
.ma-bar-fill.ma20 { background: linear-gradient(90deg, #7c3aed, var(--theme-blue-surface, #a78bfa)); }
.ma-bar-fill.ma60 { background: linear-gradient(90deg, #ca8a04, #eab308); }

.ma-bar-value {
  font-size: 13px;
  font-weight: 700;
  color: var(--theme-text, #333);
  width: 65px;
  text-align: right;
  flex-shrink: 0;
}

/* 支撑 / 压力位卡片 */
.sr-levels {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
  margin-bottom: 8px;
}

.sr-card {
  display: flex;
  align-items: center;
  gap: 10px;
  background: var(--theme-raised, #f8fafc);
  border-radius: 8px;
  padding: 8px 12px;
}

.sr-card.support { border-left: 3px solid var(--theme-line, #52c41a); }
.sr-card.resistance { border-left: 3px solid var(--theme-line, #f5222d); }

.sr-icon {
  font-size: 18px;
}

.sr-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.sr-label {
  font-size: 11px;
  color: var(--theme-muted, #999);
}

.sr-value {
  font-size: 16px;
  font-weight: 700;
}
.sr-card.support .sr-value { color: var(--theme-green, #52c41a); }
.sr-card.resistance .sr-value { color: var(--theme-red, #f5222d); }

/* ===== 筹码分布 - 紧凑展示 ===== */
.chip-compact {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.cc-pl {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  padding: 4px 0;
}

.cc-pl-item {
  font-size: 15px;
  font-weight: 700;
}

.cc-profit { color: var(--theme-red, #f5222d); }
.cc-loss { color: var(--theme-green, #006d2c); }

.cc-pl-divider {
  color: var(--theme-text, #ddd);
  font-size: 13px;
}

.cc-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 3px;
}

.cc-cell {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding: 3px 4px;
  background: var(--theme-raised, #f8fafc);
  border-radius: 4px;
}

.cc-label {
  font-size: 10px;
  color: var(--theme-muted, #999);
  line-height: 1.2;
}

.cc-value {
  font-size: 12px;
  font-weight: 600;
  color: var(--theme-text, #333);
  line-height: 1.3;
}

.cc-summary {
  font-size: 11px;
  color: var(--theme-text, #666);
  line-height: 1.4;
  text-align: center;
  padding: 2px 0;
}

/* ===== 作战计划 ===== */
.bp-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 4px;
  margin-bottom: 6px;
}

.bp-card {
  background: var(--theme-raised, #f8fafc);
  border-radius: 6px;
  padding: 6px 8px;
  text-align: center;
  border-top: 2px solid transparent;
}

.bp-card.ideal { border-top-color: var(--theme-line, #1890ff); background: var(--theme-raised, #f0f5ff); }
.bp-card.suboptimal { border-top-color: var(--theme-line, #faad14); background: var(--theme-raised, #fffbe6); }
.bp-card.stoploss { border-top-color: var(--theme-line, #f5222d); background: var(--theme-raised, #fff1f0); }
.bp-card.target { border-top-color: var(--theme-line, #52c41a); background: var(--theme-raised, #f6ffed); }

.bp-header {
  font-size: 10px;
  color: var(--theme-text, #666);
  margin-bottom: 2px;
}

.bp-price {
  font-size: 16px;
  font-weight: 700;
  color: var(--theme-text, #333);
}

.bp-desc {
  font-size: 11px;
  color: var(--theme-muted, #888);
  margin-top: 4px;
  line-height: 1.3;
}

.bp-rr {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 6px;
  padding-top: 6px;
  border-top: 1px dashed var(--theme-line, #e8e8e8);
}

.bp-rr-label {
  font-size: 12px;
  color: var(--theme-muted, #999);
}

.bp-rr-value {
  font-size: 14px;
  font-weight: 700;
  color: var(--theme-blue, #1890ff);
}

/* MACD 区块 */
.macd-section {
  margin-top: 6px;
  padding: 6px 8px;
  background: var(--theme-surface, #fafbff);
  border-radius: 4px;
  border: 1px solid var(--theme-line, #e8ecf4);
}

.macd-header {
  font-size: 11px;
  font-weight: 600;
  color: var(--theme-text, #1a1a2e);
  margin-bottom: 4px;
}

.macd-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 4px;
  margin-bottom: 4px;
}

.macd-item {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 1px;
  padding: 2px 0;
  background: var(--theme-surface, #fff);
  border-radius: 4px;
}

.macd-label {
  font-size: 10px;
  color: var(--theme-muted, #999);
}

.macd-value {
  font-size: 12px;
  font-weight: 700;
  font-family: 'Courier New', monospace;
}

.macd-value.macd-up {
  color: var(--theme-red, #f5222d);
}

.macd-value.macd-down {
  color: var(--theme-green, #006d2c);
}

.macd-signal-text {
  font-size: 11px;
  color: var(--theme-text, #555);
  line-height: 1.4;
  text-align: center;
  word-break: break-all;
}

.shareholder-analysis {
  margin-top: 4px;
  padding: 4px 8px;
  background: var(--theme-raised, #fafafa);
  border-radius: 4px;
  font-size: 11px;
  color: var(--theme-text, #555);
  line-height: 1.5;
}

/* 通用区块 */
.section {
  margin-bottom: 14px;
}

/* 核心洞察 */
.core-insights {
  background: linear-gradient(135deg, var(--theme-raised, #fffbe6) 0%, var(--theme-amber-surface, #fff3c4) 100%);
  border-radius: 12px;
  padding: 16px;
}

.insights-list {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.insight-item {
  display: flex;
  align-items: flex-start;
  gap: 10px;
}

.insight-icon {
  width: 24px;
  height: 24px;
  background: #faad14;
  color: var(--theme-text, #fff);
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  font-weight: bold;
  flex-shrink: 0;
}

.insight-content {
  flex: 1;
}

.insight-title {
  font-size: 13px;
  color: var(--theme-text, #333);
  line-height: 1.5;
}

.insight-metric {
  font-size: 12px;
  color: var(--theme-amber, #faad14);
  margin-top: 4px;
}

/* 相关资讯列表 - 紧凑型样式 */
.news-list-compact {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.news-item-compact {
  background: var(--theme-raised, #fafafa);
  border-radius: 4px;
  padding: 6px 8px;
  border: 1px solid var(--theme-line, #f0f0f0);
  transition: all 0.3s ease;
}

.news-item-compact:hover {
  border-color: var(--theme-line, #1890ff);
  box-shadow: 0 1px 4px rgba(24, 144, 255, 0.15);
}

.news-title-compact {
  font-size: 13px;
  font-weight: 600;
  color: var(--theme-text, #262626);
  margin-bottom: 4px;
  display: flex;
  align-items: flex-start;
  line-height: 1.4;
}

.news-num {
  color: var(--theme-blue, #1890ff);
  font-weight: bold;
  margin-right: 6px;
  flex-shrink: 0;
}

.news-summary-compact {
  font-size: 11px;
  color: var(--theme-text, #666);
  line-height: 1.4;
  margin-bottom: 4px;
  display: -webkit-box;
  -webkit-line-clamp: 1;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.news-meta-compact {
  display: flex;
  gap: 8px;
  font-size: 10px;
  color: var(--theme-muted, #999);
}

.news-source-compact {
  padding: 0 4px;
  background: var(--theme-raised, #f0f0f0);
  border-radius: 2px;
}

.news-time-compact {
  display: flex;
  align-items: center;
}

/* 新闻列表模块样式 */
.news-section {
  background: var(--theme-surface, #fff);
  border-radius: 12px;
  padding: 14px;
  border: 1px solid var(--theme-line, #e8e8e8);
}

.news-number-compact {
  color: var(--theme-blue, #1890ff);
  font-weight: bold;
  margin-right: 6px;
  flex-shrink: 0;
}

.news-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 10px;
  color: var(--theme-blue, #1890ff);
  text-decoration: none;
  padding: 1px 6px;
  background: var(--theme-raised, #e6f7ff);
  border-radius: 3px;
  transition: all 0.3s ease;
  margin-top: 4px;
}

.news-link:hover {
  background: var(--workspace-primary);
  color: var(--theme-text, #ffffff);
  text-decoration: none;
}

.view-more-news {
  margin-top: 4px;
  text-align: right;
}

.news-content {
  background: var(--theme-raised, #fafafa);
  padding: 14px;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--theme-text, #666);
}

.empty-result {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 60px 20px;
  color: var(--theme-muted, #999);
}

.empty-result :deep(.anticon) {
  font-size: 25px;
  margin-bottom: 5px;
}

.empty-result p {
  margin: 0;
}

/* 详情弹窗 */
.detail-modal :deep(.ant-modal) {
  max-height: 90vh;
}

.detail-modal :deep(.ant-modal-content) {
  max-height: 90vh;
  display: flex;
  flex-direction: column;
}

.detail-modal :deep(.ant-modal-body) {
  padding: 24px;
  overflow-y: auto;
  flex: 1;
}

.detail-modal :deep(.ant-modal-header) {
  padding: 16px 24px;
  border-bottom: 1px solid var(--theme-line, #f0f0f0);
}

.detail-modal :deep(.ant-modal-title) {
  font-size: 18px;
  font-weight: 600;
  color: var(--theme-text, #1a1a1a);
}

.detail-content {
  max-height: 75vh;
  overflow-y: auto;
  padding-right: 8px;
}

.detail-content::-webkit-scrollbar {
  width: 6px;
}

.detail-content::-webkit-scrollbar-track {
  background: var(--theme-raised, #f1f1f1);
  border-radius: 3px;
}

.detail-content::-webkit-scrollbar-thumb {
  background: var(--theme-raised, #bfbfbf);
  border-radius: 3px;
}

.detail-content::-webkit-scrollbar-thumb:hover {
  background: var(--theme-raised, #999);
}

.detail-section {
  margin-bottom: 32px;
  padding-bottom: 24px;
  border-bottom: 1px solid var(--theme-line, #f0f0f0);
}

.detail-section:last-child {
  border-bottom: none;
  margin-bottom: 0;
}

.detail-section h3 {
  font-size: 18px;
  font-weight: 600;
  color: var(--theme-text, #1a1a1a);
  margin-bottom: 16px;
  display: flex;
  align-items: center;
  gap: 8px;
}

/* 新闻列表样式 */
.news-list {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.news-item {
  background: var(--theme-surface, #ffffff);
  border-radius: 8px;
  padding: 16px;
  border: 1px solid var(--theme-line, #e8e8e8);
  transition: all 0.3s ease;
}

.news-item:hover {
  border-color: var(--theme-line, #1890ff);
  box-shadow: 0 2px 8px rgba(24, 144, 255, 0.15);
}

.news-title {
  font-size: 15px;
  font-weight: 600;
  color: var(--theme-text, #262626);
  margin-bottom: 8px;
  display: flex;
  align-items: flex-start;
  line-height: 1.5;
}

.news-number {
  color: var(--theme-blue, #1890ff);
  font-weight: bold;
  margin-right: 8px;
  flex-shrink: 0;
}

.news-summary {
  font-size: 13px;
  color: var(--theme-text, #666);
  line-height: 1.6;
  margin-bottom: 10px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.news-meta {
  display: flex;
  gap: 16px;
  font-size: 12px;
  color: var(--theme-muted, #999);
  margin-bottom: 10px;
}

.news-source {
  padding: 2px 8px;
  background: var(--theme-raised, #f5f5f5);
  border-radius: 4px;
}

.news-time {
  display: flex;
  align-items: center;
}

.news-link {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 13px;
  color: var(--theme-blue, #1890ff);
  text-decoration: none;
  padding: 6px 12px;
  background: var(--theme-raised, #e6f7ff);
  border-radius: 4px;
  transition: all 0.3s ease;
}

.news-link:hover {
  background: var(--workspace-primary);
  color: var(--theme-text, #ffffff);
  text-decoration: none;
}

.news-summary-text {
  background: var(--theme-raised, #fafafa);
  padding: 14px;
  border-radius: 8px;
  font-size: 13px;
  line-height: 1.7;
  color: var(--theme-text, #666);
}

.detail-meta {
  display: flex;
  gap: 24px;
  padding-top: 20px;
  border-top: 1px solid var(--theme-line, #f0f0f0);
  font-size: 13px;
  color: var(--theme-muted, #8c8c8c);
}

/* 响应式设计 */
@media (max-width: 1200px) {
  .metrics-grid {
    grid-template-columns: 1fr 1fr;
  }
}

@media (max-width: 768px) {
  .metrics-grid {
    grid-template-columns: 1fr;
  }
  
  .current-price {
    font-size: 28px;
  }
}

/* 分析概览模块样式 - 重构：紧凑布局 */

/* 实时行情 */
.real-time-market {
  background: var(--theme-surface, #fff);
  border-radius: 12px;
  padding: 14px;
  border: 1px solid var(--theme-line, #e8e8e8);
}

.market-price-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding-bottom: 12px;
  border-bottom: 1px dashed var(--theme-line, #e8e8e8);
  margin-bottom: 12px;
}

.price-label {
  font-size: 13px;
  color: var(--theme-muted, #999);
  white-space: nowrap;
}

.price-group {
  display: flex;
  align-items: baseline;
  gap: 12px;
}

.price-value {
  font-size: 26px;
  font-weight: 700;
  line-height: 1;
}

.price-value.up {
  color: var(--theme-red, #f5222d);
}

.price-value.down {
  color: var(--theme-green, #006d2c);
}

.change-value {
  font-size: 18px;
  font-weight: 600;
}

.change-value.up {
  color: var(--theme-red, #f5222d);
}

.change-value.down {
  color: var(--theme-green, #006d2c);
}

.change-amount {
  font-size: 13px;
  color: var(--theme-muted, #999);
}

.change-amount.up {
  color: var(--theme-red, #f5222d);
}

.change-amount.down {
  color: var(--theme-green, #006d2c);
}

.market-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.market-item {
  background: var(--theme-raised, #f8fafc);
  border-radius: 8px;
  padding: 10px;
  text-align: center;
}

.market-label {
  font-size: 12px;
  color: var(--theme-muted, #999);
  display: block;
  margin-bottom: 4px;
}

.market-value {
  font-size: 14px;
  font-weight: 600;
  color: var(--theme-text, #333);
}

.market-value.high {
  color: var(--theme-red, #f5222d);
}

.market-value.low {
  color: var(--theme-green, #006d2c);
}

/* 数据透视 */
.data-pivot {
  background: var(--theme-surface, #fff);
  border-radius: 12px;
  padding: 14px;
  border: 1px solid var(--theme-line, #e8e8e8);
}

.pivot-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
  margin-top: 10px;
}

.pivot-card {
  background: var(--theme-raised, #f8fafc);
  border-radius: 8px;
  padding: 12px;
  text-align: center;
}

.pivot-card.support {
  border-left: 3px solid var(--theme-line, #52c41a);
}

.pivot-card.resistance {
  border-left: 3px solid var(--theme-line, #f5222d);
}

.pivot-label {
  font-size: 12px;
  color: var(--theme-muted, #999);
  display: block;
  margin-bottom: 4px;
}

.pivot-value {
  font-size: 15px;
  font-weight: 600;
  color: var(--theme-text, #333);
}

.pivot-value.up {
  color: var(--theme-red, #f5222d);
}

.pivot-value.down {
  color: var(--theme-green, #006d2c);
}

/* 筹码分布（独立区域） */
.chip-section {
  background: var(--theme-surface, #fff);
  border-radius: 12px;
  padding: 14px;
  border: 1px solid var(--theme-line, #e8e8e8);
}

.chip-overview {
  margin-top: 10px;
}

.chip-metrics-grid {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 8px;
}

.chip-metric-card {
  background: var(--theme-raised, #f8fafc);
  border-radius: 8px;
  padding: 12px;
  text-align: center;
}

.chip-metric-label {
  font-size: 12px;
  color: var(--theme-muted, #999);
  display: block;
  margin-bottom: 4px;
}

.chip-metric-value {
  font-size: 15px;
  font-weight: 600;
  color: var(--theme-text, #333);
}

.chip-metric-value.chip-range-value {
  font-size: 13px;
}

.chip-metric-value.chip-profit {
  color: var(--theme-red, #f5222d);
}

.chip-metric-value.chip-loss {
  color: var(--theme-green, #006d2c);
}

.chip-distribution {
  margin-top: 10px;
  padding: 10px 12px;
  background: var(--theme-raised, #f8fafc);
  border-radius: 8px;
  font-size: 13px;
}

.chip-distribution-label {
  font-weight: 500;
  color: var(--theme-text, #666);
}

.chip-distribution-text {
  color: var(--theme-text, #333);
}

.chip-extra {
  margin-top: 10px;
  padding: 10px 12px;
  background: var(--theme-raised, #f0f5ff);
  border-radius: 8px;
  border-left: 3px solid var(--theme-line, #1890ff);
}

.chip-extra-desc {
  font-size: 13px;
  color: var(--theme-text, #555);
  line-height: 1.7;
}

/* 作战计划 */
.battle-plan {
  background: var(--theme-surface, #fff);
  border-radius: 12px;
  padding: 14px;
  border: 1px solid var(--theme-line, #e8e8e8);
}

.plan-grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 8px;
  margin-top: 10px;
}

.plan-card {
  background: var(--theme-raised, #f8fafc);
  border-radius: 8px;
  padding: 12px;
  border-left: 4px solid;
}

.plan-card.ideal {
  border-color: var(--theme-line, #1890ff);
}

.plan-card.suboptimal {
  border-color: var(--theme-line, #faad14);
}

.plan-card.stoploss {
  border-color: var(--theme-line, #f5222d);
}

.plan-card.target {
  border-color: var(--theme-line, #52c41a);
}

.plan-header {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 8px;
}

.plan-icon {
  font-size: 16px;
}

.plan-title {
  font-size: 13px;
  font-weight: 500;
  color: var(--theme-text, #333);
}

.plan-price {
  font-size: 20px;
  font-weight: 700;
  color: var(--theme-text, #333);
  margin-bottom: 6px;
}

.plan-desc {
  font-size: 12px;
  color: var(--theme-text, #666);
  line-height: 1.5;
}

.risk-reward-info {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: 8px;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px dashed var(--theme-line, #e8e8e8);
}

.rr-label {
  font-size: 13px;
  color: var(--theme-text, #666);
}

.rr-value {
  font-size: 14px;
  font-weight: 600;
  color: var(--theme-blue, #1890ff);
}





/* 响应式适配 */
@media (max-width: 1024px) {
  .overview-cols {
    grid-template-columns: 1fr;
  }

  .price-hero-main {
    gap: 16px;
  }

  .price-hero-stats,
  .price-hero-change,
  .price-hero-volume {
    padding-left: 0;
    border-left: none;
    width: 100%;
  }

  .price-hero-stats {
    justify-content: space-around;
  }

  .price-hero-volume {
    justify-content: space-around;
    padding-top: 12px;
    border-top: 1px solid rgba(255,255,255,0.1);
  }
}

@media (max-width: 768px) {
  .market-grid,
  .market-detail-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  
  .pivot-grid {
    grid-template-columns: repeat(2, 1fr);
  }

  .chip-metrics-grid {
    grid-template-columns: repeat(2, 1fr);
  }
  
  .plan-grid,
  .bp-grid {
    grid-template-columns: 1fr;
  }

  .sr-levels {
    grid-template-columns: 1fr;
  }

  .ph-price {
    font-size: 28px;
  }

  .ph-change-pct {
    font-size: 20px;
  }

  .cpl-value {
    font-size: 22px;
  }
}


/* 投研简报：以判断和证据为主线，弱化后台式卡片堆叠。 */
.analysis-form-card,
.result-card { box-shadow: none; }
.analysis-form-card { border-radius: var(--workspace-radius); }
.result-card { background: transparent; }
.result-card :deep(.ant-card-head) { min-height: 48px; padding: 0 2px; border-bottom: 1px solid var(--theme-line, #dfe6ef); }
.result-card :deep(.ant-card-head-title) { min-width: 0; padding: 7px 0; }
.result-card :deep(.ant-card-extra) { display: flex; align-items: center; padding: 0; }
.result-card :deep(.ant-card-extra) { padding-left: 8px; }
.result-card :deep(.ant-card-body) { padding: 0; }
.brief-heading { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-width: 0; }
.brief-heading > div { min-width: 0; }
.brief-kicker { margin: 0 0 5px; color: var(--theme-muted, #72809a); font-size: 10px; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }
.brief-identity { display: flex; align-items: baseline; gap: 6px; min-width: 0; color: var(--theme-text, #17263d); }
.brief-identity span { color: var(--theme-muted, #667894); font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 13px; }
.brief-identity strong { font-size: 1.1rem; letter-spacing: -.025em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.brief-heading time { color: var(--theme-muted, #8491a5); font-size: 12px; white-space: nowrap; }
.brief-actions :deep(.ant-btn) { margin-left: 2px; }
.overview-content { padding: 9px 0 0; }
.price-hero { padding: var(--workspace-panel-padding); margin: 0 0 var(--workspace-gap); color: var(--theme-text, #182a45); background: var(--workspace-soft-accent); border: 1px solid var(--theme-line, #dbe5f1); border-radius: 16px; }
.ph-label, .ph-stat-label, .ph-vol-label { color: var(--theme-muted, #72819a); }
.ph-price { color: var(--theme-text, #1f3151); }
.ph-price.up, .ph-change-pct.up, .ph-change-amt.up, .ph-stat-value.high { color: var(--theme-red, #c94755); }
.ph-price.down, .ph-change-pct.down, .ph-change-amt.down, .ph-stat-value.low { color: var(--theme-green, #006d2c); }
.ph-change-amt { color: var(--theme-muted, #697b94); opacity: 1; }
.price-hero-change, .price-hero-stats, .price-hero-volume { border-left-color: var(--theme-line, #ced9e8); }
.ph-stock-code, .ph-stock-name { color: var(--theme-text, #263a59); }
.overview-cols { grid-template-columns: minmax(0, 1.12fr) minmax(300px, .88fr); gap: var(--workspace-gap); }
.overview-col { gap: 0; }
.overview-col:nth-child(3) { grid-column: 1 / -1; display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(280px, .8fr); gap: var(--workspace-gap); }
.overview-col:empty { display: none; }
.overview-cols:has(> .overview-col:nth-child(2):empty) > .overview-col:first-child { grid-column: 1 / -1; }
.overview-section { padding: 8px 0; background: transparent; border: 0; border-top: 1px solid var(--theme-line, #dfe6ef); border-radius: 0; }
.overview-col:first-child .overview-section:first-child { padding: var(--workspace-panel-padding); background: var(--theme-raised, #f0f4fa); border: 0; border-radius: 15px; }
.section-title { gap: 5px; margin-bottom: 6px; color: var(--theme-text, #40536f); font-size: 11px; font-weight: 800; letter-spacing: .09em; text-transform: uppercase; }
.section-title :deep(svg) { color: var(--theme-blue, #6884b9); font-size: 15px; }
.core-insight-text { padding: 7px; color: var(--workspace-ink); font-size: .85rem; line-height: 1.65; }
.sectors-inline :deep(.ant-tag) { padding: 3px 9px; margin: 0; color: var(--theme-blue, #49658f); background: var(--theme-raised, #edf3fb); border: 0; border-radius: 999px; }
.sr-card, .cc-cell { background: var(--theme-raised, #f5f7fa); }
.bp-grid { gap: 9px; }
.bp-card { padding: 11px 10px; border-radius: 10px; }
.bp-header { margin-bottom: 5px; font-size: 11px; }
.bp-price { font-size: 18px; }
.bp-desc { line-height: 1.45; }
.news-item-compact { padding: 11px 12px; background: var(--theme-raised, #f7f9fc); border: 0; border-radius: 10px; }
.news-item-compact:hover { border: 0; background: var(--theme-raised, #edf3fb); box-shadow: none; }

@media (max-width: 1024px) {
  .overview-cols, .overview-col:nth-child(3) { grid-template-columns: 1fr; }
  .overview-col:nth-child(3) { display: flex; }
}

@media (max-width: 768px) {
  .brief-heading { flex-wrap: wrap; gap: 4px; }
  .brief-identity strong { font-size: 1rem; }
  .result-card :deep(.ant-card-head) { min-height: auto; padding: 0; }
  .result-card :deep(.ant-card-head-wrapper) { flex-wrap: wrap; }
  .result-card :deep(.ant-card-head-title) { flex-basis: 100%; }
  .result-card :deep(.ant-card-extra) { padding: 0 0 7px; }
}

.analysis-form-card, .result-card { background: var(--workspace-surface); border-radius: var(--workspace-radius); }
.analysis-form-card :deep(.ant-card-body) { padding: 7px var(--workspace-panel-padding); }
.result-card { padding: 0 var(--workspace-panel-padding) var(--workspace-panel-padding); }

</style>
