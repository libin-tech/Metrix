<template>
  <main class="rotation workspace-viewport-page">
    <header class="workspace-page-header">
      <h1 class="workspace-title">{{ t('rotation.title') }}</h1>
      <div class="actions">
        <span v-if="data" class="stamp" :class="{stale: failed || !today}">
          {{ t(snapshot || failed || !today ? 'rotation.snapshot' : 'rotation.asOf') }} {{ data.asOf }} {{ t('rotation.zone') }}
        </span>
        <a-button v-if="!snapshot" :loading="loading" @click="refresh">
          <template #icon><ReloadOutlined /></template>{{ t('rotation.refresh') }}
        </a-button>
      </div>
    </header>
    <div class="workspace-viewport-scroll viewport-body" role="region" :aria-label="t('rotation.title')" tabindex="0">
      <a-alert v-if="progress" show-icon :type="progress.state === 'loading' ? 'info' : 'warning'"
        :message="t('rotation.' + progress.state, progress)" :description="progress.state === 'failed' ? progress.error : undefined" />
      <a-alert v-else-if="failed" type="warning" show-icon :message="t('rotation.stale')" />
      <a-alert v-if="data && missingFlowSectors.length" show-icon type="info"
        :message="t('rotation.partialFunds', { names: missingFlowSectors.join('、') })" />
      <a-skeleton v-if="!data && loading" active :paragraph="{rows: 14}" />
      <template v-if="data">
        <section class="market panel" :aria-label="t('rotation.overview')">
          <div v-for="quote in indices" :key="quote.code" class="quote">
            <div>
              <span>{{ quote.name }}</span>
              <strong>{{ formatNumber(quote.price) }}</strong>
              <b :class="direction(quote.change)">{{ percent(quote.change) }}</b>
            </div>
            <svg v-if="quote.line" viewBox="0 0 108 44" preserveAspectRatio="none" :class="direction(quote.change)" aria-hidden="true">
              <defs>
                <linearGradient :id="'fill' + quote.code" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="currentColor" stop-opacity=".28" />
                  <stop offset="100%" stop-color="currentColor" stop-opacity="0" />
                </linearGradient>
              </defs>
              <polygon :points="'0,44 ' + quote.line + ' 108,44'" :fill="'url(#fill' + quote.code + ')'" />
              <polyline :points="quote.line" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
            </svg>
          </div>
          <div class="quote amount">
            <div>
              <span>{{ t('rotation.turnover') }}</span>
              <strong>{{ data.turnover == null ? '—' : formatNumber(data.turnover) }} <small v-if="data.turnover != null">{{ t('rotation.unit') }}</small></strong>
              <span>{{ t('rotation.breadth') }} <b class="positive">{{ t('rotation.rising', {n: rising}) }}</b> · <b class="negative">{{ t('rotation.falling', {n: falling}) }}</b></span>
            </div>
          </div>
          <div class="headline">
            <strong><ThunderboltFilled /> {{ t(today && !failed ? 'rotation.main' : 'rotation.historicalMain') }}</strong>
            <span v-for="group in flowSummary" :key="group.key">
              {{ t('rotation.' + group.key) }}
              <b v-for="item in group.list" :key="item.code" :class="direction(item.net)">{{ item.name }} {{ signed(item.net) }}{{ t('rotation.shortUnit') }}</b>
              <b v-if="!group.list.length">{{ t('rotation.none') }}</b>
            </span>
          </div>
        </section>

        <div class="filters"><a-input-search v-model:value="search" allow-clear :placeholder="t('rotation.search')" />
          <small>{{ t('rotation.coverage', {count: sorted.length, total: data.sectors.length, time: data.fundsFetchedAt || '—'}) }}</small>
        </div>
        <div class="columns" @focusout="hover = null">
          <section class="panel heat">
            <header>
              <h2><AppstoreOutlined /> {{ t('rotation.heat') }}</h2>
              <div class="legend"><span>{{ t('rotation.down') }}</span><i /><span>{{ t('rotation.up') }}</span></div>
              <a-segmented v-model:value="heatPeriod" size="small" :options="periods" />
            </header>
            <div class="tiles">
              <button v-for="item in sorted" :key="item.code" type="button" class="tile"
                :class="[direction(item[heatPeriod]), {active: highlighted === item.code}]"
                :style="{'--intensity': intensity(item[heatPeriod])}"
                :aria-pressed="selected === item.code" @click="select(item)" @mouseleave="hover = null" @mouseenter="hover = item.code" @focus="hover = item.code">
                <span>{{ item.name }} <ArrowUpOutlined v-if="item[heatPeriod] > 0" /><ArrowDownOutlined v-if="item[heatPeriod] < 0" /></span>
                <strong>{{ percent(item[heatPeriod]) }}</strong>
                <small>{{ secondaryLabel }} {{ percent(item[secondaryPeriod]) }}</small>
                <small v-if="item.leader">{{ item.leader }} {{ percent(item.leaderChange) }}</small>
              </button>
            </div>
          </section>
          <section class="panel ranking">
            <header>
              <h2><BarChartOutlined /> {{ t('rotation.ranking') }}</h2>
              <small>{{ t('rotation.unit') }}</small>
            </header>
            <div class="bars">
              <button v-for="(item, index) in ranking" :key="item.code" type="button"
                class="row" :class="[direction(item.net), {active: highlighted === item.code}]" :aria-pressed="selected === item.code"
                @click="select(item)" @mouseleave="hover = null" @mouseenter="hover = item.code" @focus="hover = item.code">
                <small>{{ String(index + 1).padStart(2, '0') }}</small>
                <span>{{ item.name }}</span>
                <i><em :style="{width: Math.abs(item.net) / peakFlow * 50 + '%'}" /></i>
                <b>{{ signed(item.net) }}</b>
              </button>
            </div>
          </section>
        </div>

        <div class="columns">
          <section v-if="pairs.length" class="panel styles">
            <header>
              <h2><SwapOutlined /> {{ t('rotation.style') }}</h2>
              <a-segmented v-model:value="stylePeriod" size="small" :options="periods" />
            </header>
            <div v-for="{left, right, spread} in pairs" :key="left.code" class="pair">
              <div>
                <span>{{ left.name }} <b :class="direction(left[stylePeriod])">{{ percent(left[stylePeriod]) }}</b></span>
                <small>{{ spread ? t('rotation.ahead', {name: spread > 0 ? right.name : left.name, value: formatNumber(Math.abs(spread))}) : t('rotation.equal') }}</small>
                <span>{{ right.name }} <b :class="direction(right[stylePeriod])">{{ percent(right[stylePeriod]) }}</b></span>
              </div>
              <div class="track"><i :style="{left: (50 + spread / maxSpread * 47) + '%'}" /></div>
            </div>
          </section>
          <NorthboundTrend class="panel" :rows="data.north" />
        </div>

        <section class="panel research">
          <header><h2><ReadOutlined /> {{ t('rotation.research') }}</h2><small>{{ t('rotation.caution') }}</small></header>
          <div class="notes">
            <article v-for="({item, key}, i) in analysis.signals" :key="item.code">
              <h3><span>0{{ i + 1 }}</span> {{ item.name }} · {{ t('rotation.' + key) }}</h3>
              <p>{{ t('rotation.evidence', {change: percent(item.change), five: percent(item.five), net: signed(item.net)}) }}{{ t('rotation.' + key + 'Note') }}</p>
            </article>
          </div>
        </section>
        <footer>
          <span>{{ t('rotation.source') }}</span>
          <a v-for="(url, key) in sources" :key="key" :href="url" target="_blank" rel="noopener noreferrer">{{ t('rotation.' + key) }} ↗</a>
          <span>{{ t('rotation.method') }}</span>
        </footer>
      </template>
    </div>
  </main>
</template>

<script setup lang="ts">
import {computed, onMounted, onUnmounted, ref, shallowRef} from 'vue'
import {useI18n} from 'vue-i18n'
import {
  AppstoreOutlined, ArrowDownOutlined, ArrowUpOutlined, BarChartOutlined, ReadOutlined,
  ReloadOutlined, SwapOutlined, ThunderboltFilled
} from '@ant-design/icons-vue'
import NorthboundTrend from '../components/NorthboundTrend.vue'
import {getSectorRotation} from '../api'
import {
  chartPoints, direction, formatNumber, isTradingTime, completeSnapshot, mergeSnapshot, percent, polyline, sectorSignals, signed, stylePairs
} from '../composables/sectorRotation.ts'

const props = defineProps({snapshot: {type: Object, default: null}})
const {t} = useI18n()
const sources = {
  quoteSource: 'https://fuyao.aicubes.cn/',
  flowSource: 'https://finance.sina.com.cn/temp/guest4377.shtml',
  styleSource: 'https://www.cnindex.com.cn/zh_indices/cni/style/index.html?index_type=202',
  northSource: 'https://data.eastmoney.com/hsgt/hsgtV2.html',
  rules: 'https://www.sse.com.cn/lawandrules/sselawsrules2025/global/hkexsc/c/c_20250613_10781806.shtml'
}
const cacheKey = 'metrix-sector-rotation-fuyao-v2'
const data = shallowRef(props.snapshot)
const loading = ref(false)
const failed = ref(false)
const progress = ref(null)
const search = ref('')
const matches = item => [item.name, item.leader, item.code].some(value => value?.includes(search.value.trim()))
const ranking = computed(() => analysis.value.ranking.filter(matches))
const heatPeriod = ref('change')
const stylePeriod = ref('change')
const selected = ref(null)
const hover = ref(null)
const highlighted = computed(() => hover.value || selected.value)
const select = item => { selected.value = selected.value === item.code ? null : item.code }
const periods = computed(() => ['change', 'five'].map(value => ({value, label: t('rotation.' + value)})))
const secondaryPeriod = computed(() => heatPeriod.value === 'change' ? 'five' : 'change')
const secondaryLabel = computed(() => t('rotation.' + secondaryPeriod.value))
const now = ref(new Date())
const today = computed(() => {
  const date = new Intl.DateTimeFormat('sv-SE', {timeZone: 'Asia/Shanghai'}).format(now.value)
  return data.value.asOf.startsWith(date)
})
const indices = computed(() => data.value.indices.filter(quote => ['000001', '399001', '399006'].includes(quote.code)).map(quote => ({
  ...quote, line: quote.trend?.length > 1 ? polyline(chartPoints(quote.trend, 108, 42)) : ''
})))
const missingFlowSectors = computed(() => data.value?.sectors.filter(item => item.net == null).map(item => item.name) ?? [])
const analysis = computed(() => sectorSignals(data.value.sectors))
const flowSummary = computed(() => [
  {key: 'inflows', list: analysis.value.inflows.slice(0, 2)},
  {key: 'outflows', list: analysis.value.outflows.slice(-2).reverse()}
])
const peakFlow = computed(() => Math.max(...analysis.value.ranking.map(item => Math.abs(item.net))) || 1)
const rising = computed(() => data.value.sectors.filter(item => item.change > 0).length)
const falling = computed(() => data.value.sectors.filter(item => item.change < 0).length)
const sorted = computed(() => data.value.sectors.filter(matches).sort((a, b) => b[heatPeriod.value] - a[heatPeriod.value]))
const intensity = value => (value ? 20 + 80 * Math.sqrt(Math.min(1, Math.abs(value) / (heatPeriod.value === 'change' ? 2 : 4))) : 0) + '%'
const pairs = computed(() => stylePairs(data.value, stylePeriod.value))
const maxSpread = computed(() => Math.max(1, ...pairs.value.map(pair => Math.abs(pair.spread))))

const controller = new AbortController()
let timer
let lastRefresh = 0
async function refresh() {
  if (loading.value) return
  lastRefresh = Date.now()
  loading.value = true
  try {
    const response = await getSectorRotation(controller.signal)
    const merged = mergeSnapshot(data.value, response.data)
    data.value = merged.data
    progress.value = ['loading','configurationRequired','failed'].includes(response.data.state) ? response.data : null
    failed.value = merged.failed || response.data.state === 'failed'
    if (!data.value) return
    try { localStorage.setItem(cacheKey, JSON.stringify(data.value)) } catch { /* Storage is optional. */ }
  } catch {
    progress.value = data.value ? null : {state: 'failed'}
    failed.value = true
  } finally {
    loading.value = false
    now.value = new Date()
  }
}
onMounted(() => {
  if (props.snapshot) return
  try {
    const cached = JSON.parse(localStorage.getItem(cacheKey))
    if (completeSnapshot(cached)) data.value = cached
  } catch { /* Ignore unavailable storage. */ }
  refresh()
  timer = setInterval(() => {
    now.value = new Date()
    if (!document.hidden && (progress.value || (isTradingTime(now.value) && Date.now() - lastRefresh > 60000))) refresh()
  }, 10000)
})
onUnmounted(() => {
  clearInterval(timer)
  controller.abort()
})
</script>

<style scoped>
.filters { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; padding: 14px 0 0; }
.filters :deep(.ant-input-search) { max-width: 320px; }
.heat .tiles, .ranking .bars { max-height: 660px; overflow-y: auto; }
.heat .tiles { grid-auto-rows: minmax(100px, auto); }
.ranking .bars { grid-auto-rows: minmax(36px, auto); }
.viewport-body { display: grid; align-content: start; gap: var(--workspace-gap); }

.rotation {
  --up: var(--theme-red);
  --down: var(--theme-green);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--workspace-gap);
  color: var(--workspace-ink);
  font-variant-numeric: tabular-nums;
  font-size: 14px;
}
:global(:root[data-theme='dark'] .rotation) { --up: #ff7682; --down: #4ad5a1; }
.rotation :deep(.positive) { color: var(--up); }
.rotation :deep(.negative) { color: var(--down); }
.rotation :deep(header), .actions, .legend, .headline, .quote, footer { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.rotation :deep(header) { justify-content: space-between; }
.workspace-page-header { margin: 0 0 4px; }
.actions, small, footer, .legend { color: var(--workspace-muted); font-size: 12px; }
.stamp { display: inline-flex; align-items: center; gap: 7px; }
.stamp::before { content: ''; width: 7px; height: 7px; border-radius: 50%; background: var(--down); }
.stamp.stale::before { background: var(--theme-amber); }
.panel {
  min-width: 0;
  border-radius: var(--workspace-radius);
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  box-shadow: var(--workspace-shadow);
  padding: 14px 16px;
}
.rotation :deep(h2), h3 { display: flex; align-items: center; gap: 8px; margin: 0; font-size: 16px; font-weight: 650; }
.rotation :deep(h2 .anticon), h3 span, footer a { color: var(--workspace-accent); }
.market { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)) minmax(192px, .8fr); padding: 14px 0 0; }
.quote { justify-content: space-between; flex-wrap: nowrap; padding: 0 clamp(12px, 1.5vw, 28px); min-width: 0; color: var(--workspace-muted); font-size: 13px; }
.quote + .quote { border-left: 1px solid var(--workspace-line); }
.quote strong { display: block; font-size: clamp(20px, 1.7vw, 28px); line-height: 1.4; color: var(--workspace-ink); letter-spacing: -.02em; }
.quote svg { width: 44%; height: 46px; }
.amount span:last-child { font-size: 12px; }
.headline { grid-column: 1/-1; padding: 10px 16px; margin-top: 14px; border-top: 1px solid var(--workspace-line); font-size: 13px; gap: 6px 24px; }
.headline strong { color: var(--theme-amber); }
.headline span { display: inline-flex; flex-wrap: wrap; gap: 4px 14px; color: var(--workspace-muted); }
.columns { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: var(--workspace-gap); }
.heat, .ranking, .styles { display: flex; flex-direction: column; gap: 12px; }
.legend { gap: 6px; margin-left: auto; }
.legend i { width: 78px; height: 8px; background: linear-gradient(90deg, #07885e, var(--workspace-raised) 50%, #dc4054); border-radius: 3px; }
.tiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 6px; flex: 1; }
.tile, .row { border: 0; cursor: pointer; font: inherit; text-align: left; background: transparent; }
button:active { filter: brightness(.9); }
.tile {
  --fill: var(--workspace-raised);
  display: flex; flex-direction: column; justify-content: center; gap: 4px;
  padding: 10px clamp(8px, 1vw, 18px);
  border-radius: var(--workspace-control-radius);
  background: color-mix(in srgb, var(--fill) var(--intensity), #18212f);
}
.tile.positive { --fill: #c7374c; }
.tile.negative { --fill: #047753; }
.tiles .tile, .tile small { color: white; }
.tile span { display: flex; align-items: center; justify-content: space-between; gap: 2px; font-weight: 600; }
.tile .anticon { opacity: .7; font-size: 12px; }
.tile strong { font-size: clamp(19px, 1.55vw, 26px); line-height: 1.2; letter-spacing: -.02em; }
.tile small { opacity: .85; font-size: 11.5px; }
.tile.active { box-shadow: inset 0 0 0 2px white; }
.bars { flex: 1; display: grid; }
.row { display: grid; grid-template-columns: 22px minmax(64px, auto) 1fr 66px; align-items: center; gap: 6px; padding: 1px 5px; min-height: 25px; font-size: 13px; border-radius: 5px; }
.row.active { background: var(--workspace-soft-accent); }
.row span { color: var(--workspace-ink); }
.row b { text-align: right; }
.row i { position: relative; height: 100%; background: linear-gradient(90deg, transparent calc(50% - .5px), var(--workspace-placeholder) calc(50% - .5px) calc(50% + .5px), transparent calc(50% + .5px)); }
.row em { position: absolute; top: 26%; bottom: 26%; left: 50%; background: currentColor; border-radius: 0 3px 3px 0; }
.row.negative em { left: auto; right: 50%; border-radius: 3px 0 0 3px; }
.row.flat { color: var(--workspace-muted); }
.styles { gap: 18px; padding-bottom: 20px; justify-content: space-between; }
.pair { font-size: 13px; }
.pair > div:first-child { display: flex; justify-content: space-between; align-items: baseline; gap: 4px 8px; flex-wrap: wrap; }
.pair small { color: var(--workspace-accent); }
.track { position: relative; margin-top: 8px; height: 6px; border-radius: 6px; background: linear-gradient(90deg, var(--theme-purple), var(--workspace-line) 50%, var(--workspace-chart)); }
.track::before, .track i { position: absolute; top: 50%; transform: translate(-50%, -50%); height: 12px; }
.track::before { content: ''; width: 1px; background: var(--workspace-placeholder); left: 50%; }
.track i { width: 12px; border-radius: 50%; background: var(--workspace-ink); box-shadow: 0 0 0 2px var(--workspace-surface); }
.notes { display: grid; grid-template-columns: repeat(3, 1fr); gap: 16px; margin-top: 14px; }
article + article { border-left: 1px solid var(--workspace-line); padding-left: 16px; }
h3 { font-size: 14px; }
h3 span { font-size: 13px; }
p { margin: 5px 0 0; line-height: 1.7; color: var(--workspace-muted); font-size: 13px; }
footer { padding: 4px; gap: 5px 14px; }
@media (max-width: 1020px) {
  .columns { grid-template-columns: minmax(0, 1fr); }
  .tile { padding: 12px 16px; }
  .row { min-height: 29px; }
  .quote svg { width: 36%; }
}
@media (max-width: 800px) {
  .market { grid-template-columns: repeat(2, minmax(0, 1fr)); row-gap: 12px; }
  .quote:nth-child(3) { border-left: 0; }
  .headline { margin-top: 0; }
  .notes { grid-template-columns: 1fr; gap: 10px; }
  article + article { border-left: 0; border-top: 1px solid var(--workspace-line); padding: 10px 0 0; }
}
@media (max-width: 560px) {
  .workspace-title { font-size: 21px; white-space: normal; }
  .actions { width: 100%; justify-content: space-between; }
  .panel:not(.market) { padding: 12px; }
  .quote { padding: 0 10px; gap: 4px; }
  .quote svg { height: 32px; min-width: 0; }
  .headline { padding: 10px; }
  .headline span { gap: 3px 7px; }
  .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tile { padding: 9px 12px; }
  .legend { display: none; }
  .pair small { order: 3; width: 100%; text-align: center; }
  .row { gap: 2px; grid-template-columns: 20px 58px 1fr 55px; padding-inline: 2px; }
}
</style>
