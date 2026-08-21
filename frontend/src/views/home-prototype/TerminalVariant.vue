<template>
  <main class="terminal-page">
    <section class="terminal-hero">
      <div>
        <p class="eyebrow">{{ $t('homePrototype.terminalEyebrow') }}</p>
        <h1>{{ $t('homePrototype.terminalTitle') }}</h1>
        <p>{{ $t('homePrototype.terminalDescription') }}</p>
      </div>
      <div class="terminal-hero-actions">
        <a-button type="primary" size="large" @click="$emit('analyse')"><LineChartOutlined />{{ $t('home.stockAnalysis') }}</a-button>
        <a-button size="large" @click="$emit('review')"><FundOutlined />{{ $t('menu.marketReview') }}</a-button>
      </div>
    </section>

    <section class="ticker-strip" :aria-label="$t('home.marketQuotes')">
      <div v-for="index in marketIndexList" :key="index.symbol" class="ticker-item">
        <span>{{ index.name }}</span>
        <strong>{{ index.value }}</strong>
        <b :class="index.changePct >= 0 ? 'market-up' : 'market-down'">{{ formatChange(index.changePct) }}</b>
      </div>
      <a-skeleton v-if="!marketIndexList.length" :paragraph="false" active />
    </section>

    <section class="terminal-grid">
      <article class="terminal-panel pulse-panel">
        <header><span>{{ $t('homePrototype.marketPulse') }}</span><small>{{ marketActivity?.statDate || '--' }}</small></header>
        <div class="pulse-score">
          <strong>{{ marketActivity?.limitUp ?? '--' }}</strong>
          <span>{{ $t('home.limitUp') }}</span>
        </div>
        <div class="pulse-bars">
          <div><span>{{ $t('home.up') }}</span><b class="red-bar" :style="{width: `${upRatio}%`}"></b><em>{{ marketActivity?.up ?? '--' }}</em></div>
          <div><span>{{ $t('home.down') }}</span><b class="green-bar" :style="{width: `${downRatio}%`}"></b><em>{{ marketActivity?.down ?? '--' }}</em></div>
          <div><span>{{ $t('home.limitDown') }}</span><b class="muted-bar" :style="{width: `${limitDownRatio}%`}"></b><em>{{ marketActivity?.limitDown ?? '--' }}</em></div>
        </div>
      </article>

      <article class="terminal-panel workflow-panel">
        <header><span>{{ $t('homePrototype.researchPipeline') }}</span><small>{{ $t('homePrototype.liveData') }}</small></header>
        <div class="pipeline-list">
          <button type="button" @click="$emit('analyse')"><i class="blue-dot"></i><span>{{ $t('home.stockAnalysis') }}</span><b>{{ counts.analysis }}</b><RightOutlined /></button>
          <button type="button" @click="$emit('review')"><i class="purple-dot"></i><span>{{ $t('menu.marketReview') }}</span><b>{{ counts.review }}</b><RightOutlined /></button>
          <button type="button" @click="$emit('portfolio')"><i class="orange-dot"></i><span>{{ $t('menu.portfolio') }}</span><b>{{ counts.holding }}</b><RightOutlined /></button>
        </div>
      </article>

      <article class="terminal-panel analysis-panel">
        <header><span>{{ $t('home.recentAnalysis') }}</span><button type="button" @click="$emit('analyse')">{{ $t('homePrototype.openAll') }}</button></header>
        <div v-if="recentAnalysis.length" class="analysis-list">
          <button v-for="record in recentAnalysis.slice(0, 6)" :key="record.id" type="button" @click="$emit('open-analysis', record)">
            <strong>{{ record.stockName || record.stockCode }}</strong><span>{{ record.stockCode }}</span><em>{{ formatTime(record.createTime) }}</em>
          </button>
        </div>
        <a-empty v-else :description="$t('analysis.noRecords')" :image="aEmptyImage" />
      </article>
    </section>
  </main>
</template>

<script setup>
import {Empty} from 'ant-design-vue'
import {FundOutlined, LineChartOutlined, RightOutlined} from '@ant-design/icons-vue'

defineEmits(['analyse', 'review', 'portfolio', 'open-analysis'])
defineProps({
  marketIndexList: {type: Array, default: () => []},
  marketActivity: {type: Object, default: null},
  counts: {type: Object, required: true},
  recentAnalysis: {type: Array, default: () => []},
  upRatio: {type: Number, default: 50},
  downRatio: {type: Number, default: 50},
  limitDownRatio: {type: Number, default: 50},
  formatTime: {type: Function, required: true}
})

const aEmptyImage = Empty.PRESENTED_IMAGE_SIMPLE
const formatChange = value => `${value >= 0 ? '+' : ''}${Number(value || 0).toFixed(2)}%`
</script>

<style scoped>
.terminal-page { max-width: 1480px; padding: 8px; margin: 0 auto; color: #dce7ff; }
.terminal-hero { display: flex; align-items: end; justify-content: space-between; gap: 28px; padding: 36px 40px; color: #f7faff; background: radial-gradient(circle at 80% 10%, #254b9e 0, transparent 31%), linear-gradient(120deg, #08142b, #112952); border-radius: 22px 22px 0 0; }
.eyebrow { margin-bottom: 8px; color: #87aafb; font-size: 11px; font-weight: 800; letter-spacing: .16em; text-transform: uppercase; }.terminal-hero h1 { margin: 0 0 10px; font-size: clamp(24px, 3vw, 38px); letter-spacing: -.04em; }.terminal-hero p:not(.eyebrow) { max-width: 530px; margin: 0; color: #a9bfeb; }.terminal-hero-actions { display: flex; gap: 12px; flex-shrink: 0; }.terminal-hero-actions :deep(.ant-btn-default) { color: #dce7ff; background: transparent; border-color: #5474b5; }
.ticker-strip { display: grid; grid-template-columns: repeat(4, 1fr); background: #0c1b35; border-top: 1px solid #2a4776; }.ticker-item { display: grid; gap: 5px; padding: 19px 25px; border-right: 1px solid #253f67; }.ticker-item span { color: #91a9d3; font-size: 12px; }.ticker-item strong { color: #f3f7ff; font-size: 19px; font-variant-numeric: tabular-nums; }.ticker-item b { font-size: 12px; }.market-up { color: #ff6e78; }.market-down { color: #4fd4a0; }
.terminal-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 1px; background: #274269; }.terminal-panel { min-height: 250px; padding: 24px; background: #0c1b35; }.terminal-panel header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 16px; color: #f2f6ff; font-size: 13px; font-weight: 700; border-bottom: 1px solid #223e68; }.terminal-panel header small { color: #8098c1; font-weight: 500; }.terminal-panel header button { padding: 0; color: #91b2ff; background: transparent; border: 0; cursor: pointer; }
.pulse-score { display: flex; align-items: baseline; gap: 10px; padding: 22px 0; }.pulse-score strong { color: #ff7180; font-size: 42px; line-height: 1; }.pulse-score span { color: #91a9d3; font-size: 13px; }.pulse-bars { display: grid; gap: 10px; }.pulse-bars div { display: grid; grid-template-columns: 54px 1fr 42px; align-items: center; gap: 10px; color: #91a9d3; font-size: 12px; }.pulse-bars b { height: 6px; border-radius: 999px; }.pulse-bars em { color: #dce7ff; font-style: normal; text-align: right; }.red-bar { background: #e95766; }.green-bar { background: #35b985; }.muted-bar { background: #7788aa; }
.pipeline-list { display: grid; gap: 6px; padding-top: 11px; }.pipeline-list button, .analysis-list button { display: flex; align-items: center; width: 100%; padding: 12px 0; color: inherit; text-align: left; background: transparent; border: 0; border-bottom: 1px solid #1c3559; cursor: pointer; }.pipeline-list button:hover, .analysis-list button:hover { color: #fff; background: rgba(128, 168, 255, .07); }.pipeline-list i { width: 8px; height: 8px; margin: 0 12px 0 2px; border-radius: 50%; }.pipeline-list span { flex: 1; font-size: 13px; }.pipeline-list b { margin-right: 14px; color: #f2f6ff; font-size: 17px; }.pipeline-list :deep(svg) { color: #7e96be; }.blue-dot { background: #73a0ff; }.purple-dot { background: #ad87ff; }.orange-dot { background: #f5a45a; }
.analysis-panel { grid-column: span 2; }.analysis-list { display: grid; grid-template-columns: repeat(3, 1fr); column-gap: 20px; }.analysis-list button { display: grid; grid-template-columns: 1fr auto; gap: 3px; }.analysis-list strong { font-size: 13px; }.analysis-list span, .analysis-list em { color: #8299c0; font-size: 11px; font-style: normal; }.analysis-list em { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
@media (max-width: 900px) { .terminal-hero { align-items: start; flex-direction: column; padding: 28px; }.ticker-strip { grid-template-columns: 1fr 1fr; }.terminal-grid { grid-template-columns: 1fr; }.analysis-panel { grid-column: auto; }.analysis-list { grid-template-columns: 1fr; }.terminal-hero-actions { width: 100%; }.terminal-hero-actions :deep(.ant-btn) { flex: 1; } }
</style>
