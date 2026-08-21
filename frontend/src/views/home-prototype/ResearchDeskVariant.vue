<template>
  <main class="desk-page">
    <section class="desk-heading">
      <div><p>{{ $t('homePrototype.researchEyebrow') }}</p><h1>{{ $t('homePrototype.researchTitle') }}</h1></div>
      <a-button type="primary" size="large" @click="$emit('analyse')"><PlusOutlined />{{ $t('homePrototype.newResearch') }}</a-button>
    </section>

    <section class="research-focus">
      <div class="focus-copy"><span class="focus-label">{{ $t('homePrototype.currentFocus') }}</span><h2>{{ $t('homePrototype.focusQuestion') }}</h2><p>{{ $t('homePrototype.focusDescription') }}</p><a-button type="link" @click="$emit('review')">{{ $t('homePrototype.readReview') }} <ArrowRightOutlined /></a-button></div>
      <div class="breadth"><span>{{ $t('homePrototype.marketBreadth') }}</span><strong>{{ breadth }}</strong><small>{{ $t('homePrototype.upStocks', {count: marketActivity?.up ?? 0}) }}</small><div class="breadth-rail"><i :style="{width: `${breadth}%`}"></i></div></div>
    </section>

    <section class="desk-columns">
      <article class="research-stream">
        <div class="section-title"><div><p>{{ $t('homePrototype.inbox') }}</p><h2>{{ $t('home.recentAnalysis') }}</h2></div><button type="button" @click="$emit('analyse')">{{ $t('homePrototype.viewWorkspace') }}</button></div>
        <div v-if="recentAnalysis.length" class="research-cards">
          <button v-for="record in recentAnalysis.slice(0, 5)" :key="record.id" type="button" @click="$emit('open-analysis', record)">
            <span class="record-code">{{ record.stockCode }}</span><strong>{{ record.stockName || record.stockCode }}</strong><em>{{ formatTime(record.createTime) }}</em><ArrowRightOutlined />
          </button>
        </div>
        <a-empty v-else :description="$t('analysis.noRecords')" :image="aEmptyImage" />
      </article>

      <aside class="desk-sidebar">
        <article><p class="side-kicker">{{ $t('homePrototype.marketSnapshot') }}</p><div v-for="index in marketIndexList" :key="index.symbol" class="snapshot-index"><span>{{ index.name }}</span><b>{{ index.value }}</b><em :class="index.changePct >= 0 ? 'positive' : 'negative'">{{ formatChange(index.changePct) }}</em></div></article>
        <article><p class="side-kicker">{{ $t('homePrototype.workspace') }}</p><button type="button" @click="$emit('portfolio')"><WalletOutlined /><span>{{ $t('menu.portfolio') }}</span><b>{{ counts.holding }}</b></button><button type="button" @click="$emit('review')"><FundOutlined /><span>{{ $t('menu.marketReview') }}</span><b>{{ counts.review }}</b></button><button type="button" @click="$emit('chat')"><MessageOutlined /><span>{{ $t('menu.chat') }}</span><ArrowRightOutlined /></button></article>
      </aside>
    </section>
  </main>
</template>

<script setup>
import {computed} from 'vue'
import {Empty} from 'ant-design-vue'
import {ArrowRightOutlined, FundOutlined, MessageOutlined, PlusOutlined, WalletOutlined} from '@ant-design/icons-vue'

defineEmits(['analyse', 'review', 'portfolio', 'chat', 'open-analysis'])
const props = defineProps({marketIndexList: {type: Array, default: () => []}, marketActivity: {type: Object, default: null}, counts: {type: Object, required: true}, recentAnalysis: {type: Array, default: () => []}, formatTime: {type: Function, required: true}})
const aEmptyImage = Empty.PRESENTED_IMAGE_SIMPLE
const breadth = computed(() => { const up = props.marketActivity?.up || 0; const down = props.marketActivity?.down || 0; return Math.round(up / (up + down || 1) * 100) })
const formatChange = value => `${value >= 0 ? '+' : ''}${Number(value || 0).toFixed(2)}%`
</script>

<style scoped>
.desk-page { max-width: 1240px; padding: 24px 10px 50px; margin: 0 auto; color: #182336; }.desk-heading, .section-title { display: flex; align-items: end; justify-content: space-between; gap: 24px; }.desk-heading { padding: 16px 0 30px; }.desk-heading p, .section-title p { margin: 0 0 7px; color: #72809a; font-size: 11px; font-weight: 800; letter-spacing: .13em; text-transform: uppercase; }.desk-heading h1 { margin: 0; font-size: 34px; letter-spacing: -.045em; }.research-focus { display: grid; grid-template-columns: minmax(0, 1fr) 270px; gap: 30px; padding: 34px; color: #fff; background: #182336; border-radius: 18px; }.focus-label, .side-kicker { color: #7b94bd; font-size: 11px; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; }.focus-copy h2 { max-width: 650px; margin: 12px 0; font-size: 24px; line-height: 1.35; letter-spacing: -.025em; }.focus-copy p { max-width: 670px; margin: 0; color: #b4c2d9; line-height: 1.75; }.focus-copy :deep(.ant-btn-link) { padding-left: 0; margin-top: 14px; color: #9bb9ff; }.breadth { padding: 8px 0 6px; border-left: 1px solid #415069; padding-left: 30px; }.breadth span, .breadth small { display: block; color: #a6b4ca; font-size: 12px; }.breadth strong { display: block; margin: 12px 0 3px; font-size: 46px; line-height: 1; }.breadth-rail { height: 7px; margin-top: 18px; overflow: hidden; background: #3a475d; border-radius: 99px; }.breadth-rail i { display: block; height: 100%; background: #80c9a1; border-radius: inherit; }
.desk-columns { display: grid; grid-template-columns: minmax(0, 1fr) 310px; gap: 48px; margin-top: 42px; }.section-title { margin-bottom: 15px; }.section-title h2 { margin: 0; font-size: 21px; letter-spacing: -.025em; }.section-title button { padding: 0; color: #496da6; background: transparent; border: 0; cursor: pointer; }.research-cards { border-top: 1px solid #dce2eb; }.research-cards button { display: grid; grid-template-columns: 90px 1fr auto 16px; align-items: center; width: 100%; gap: 15px; padding: 20px 8px; color: inherit; text-align: left; background: transparent; border: 0; border-bottom: 1px solid #dce2eb; cursor: pointer; }.research-cards button:hover { background: #f1f5fb; }.record-code { color: #61728e; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }.research-cards strong { font-size: 15px; }.research-cards em { color: #8996aa; font-size: 12px; font-style: normal; }.desk-sidebar { display: grid; align-content: start; gap: 28px; }.desk-sidebar article { padding: 22px; background: #f5f7fa; border-radius: 12px; }.side-kicker { display: block; margin-bottom: 17px; }.snapshot-index { display: grid; grid-template-columns: 1fr auto; gap: 3px; padding: 10px 0; border-top: 1px solid #e0e5ed; }.snapshot-index span { color: #526178; font-size: 12px; }.snapshot-index b { font-size: 13px; }.snapshot-index em { grid-column: 2; font-size: 11px; font-style: normal; }.positive { color: #d7505d; }.negative { color: #1a9a6a; }.desk-sidebar button { display: grid; grid-template-columns: 22px 1fr auto; align-items: center; width: 100%; padding: 12px 0; color: #344156; text-align: left; background: transparent; border: 0; border-top: 1px solid #e0e5ed; cursor: pointer; }.desk-sidebar button:hover { color: #316bc0; }.desk-sidebar button b { color: #17243a; }.desk-sidebar button :deep(svg) { color: #6782ae; }
@media (max-width: 800px) { .desk-heading, .section-title { align-items: start; flex-direction: column; }.research-focus, .desk-columns { grid-template-columns: 1fr; }.breadth { padding: 20px 0 0; border-top: 1px solid #415069; border-left: 0; }.research-cards button { grid-template-columns: 78px 1fr 14px; }.research-cards em { display: none; } }
</style>
