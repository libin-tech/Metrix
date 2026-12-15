<template>
  <section class="north">
    <header>
      <h2><StockOutlined /> {{ t('rotation.north') }}</h2>
      <a-segmented v-if="rows.length > 10" v-model:value="windowSize" size="small" :options="ranges" />
    </header>
    <p v-if="!rows.length" role="status">{{ t('rotation.northUnavailable') }}</p>
    <template v-else>
      <div class="figures" aria-live="polite">
        <div class="totals">
          <span>{{ current.date }}</span>
          <strong>{{ formatNumber(current.total) }} <small>{{ t('rotation.unit') }}</small></strong>
          <b v-if="previous?.total" :class="direction(delta)">{{ percent(delta) }}</b>
        </div>
        <div class="channels">
          <span v-for="channel in channels" :key="channel" :class="channel">
            {{ t('rotation.' + channel) }} <b>{{ formatNumber(current[channel]) }}</b>
          </span>
        </div>
      </div>
      <div class="plots">
        <div class="plot">
          <div class="scale"><span>{{ formatNumber(high) }}</span><span>{{ formatNumber(low) }}</span></div>
          <div class="line" role="slider" tabindex="0" :aria-label="t('rotation.north')"
            :aria-valuemin="1" :aria-valuemax="days.length" :aria-valuenow="active + 1"
            :aria-valuetext="current.date + ' ' + formatNumber(current.total) + t('rotation.unit')"
            @pointermove="inspect" @pointerdown="inspect" @pointerleave="cursor = null" @blur="cursor = null"
            @keydown.left.prevent="cursor = Math.max(0, active - 1)" @keydown.right.prevent="cursor = Math.min(days.length - 1, active + 1)"
            @keydown.home.prevent="cursor = 0" @keydown.end.prevent="cursor = null">
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
              <defs>
                <linearGradient id="northFill" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stop-color="currentColor" stop-opacity=".35" />
                  <stop offset="100%" stop-color="currentColor" stop-opacity=".02" />
                </linearGradient>
              </defs>
              <polygon :points="'0,100 ' + line + ' 100,100'" fill="url(#northFill)" />
              <polyline :points="line" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" />
            </svg>
            <div class="guide" :style="{left: points[active].x + '%'}"><i :style="{top: points[active].y + '%'}" /></div>
            <div class="dates"><span v-for="day in ticks" :key="day.date">{{ day.date.slice(5) }}</span></div>
          </div>
        </div>
        <div class="plot comparison" aria-hidden="true" @pointerleave="cursor = null">
          <div class="scale"><span>{{ formatNumber(channelPeak) }}</span><span>0</span></div>
          <div class="bar-chart">
            <div v-for="(day, index) in days" :key="day.date" class="bar-pair" :class="{active: index === active}"
              @pointerenter="cursor = index" @pointerdown="cursor = index">
              <i v-for="channel in channels" :key="channel" :class="channel"
                :style="{height: channelPeak ? day[channel] / channelPeak * 100 + '%' : '0'}" />
            </div>
            <div class="dates"><span v-for="day in ticks" :key="day.date">{{ day.date.slice(5) }}</span></div>
          </div>
        </div>
      </div>
      <p>{{ t('rotation.disclosure', {date: rows.at(-1).date}) }}</p>
    </template>
  </section>
</template>

<script setup lang="ts">
import {computed, ref, watch} from 'vue'
import type {RotationSnapshot} from '../../shared/rotation'
import {useI18n} from 'vue-i18n'
import {StockOutlined} from '@ant-design/icons-vue'
import {chartPoints, direction, formatNumber, percent, polyline} from '../composables/sectorRotation.ts'

const props = withDefaults(defineProps<{rows?: RotationSnapshot['north']}>(), {rows: () => []})
const channels = ['sh', 'sz'] as const
const {t} = useI18n()
const windowSize = ref(20)
const ranges = computed(() => [10, 20].map(value => ({value, label: t('rotation.days', {value})})))
const cursor = ref<number | null>(null)
const days = computed(() => props.rows.slice(-windowSize.value))
watch(days, () => { cursor.value = null }, {flush: 'sync'})
const active = computed(() => cursor.value ?? days.value.length - 1)
const current = computed(() => days.value[active.value])
const previous = computed(() => props.rows[props.rows.length - days.value.length + active.value - 1])
const delta = computed(() => (current.value.total / previous.value.total - 1) * 100)
const totals = computed(() => days.value.map(day => day.total))
const channelPeak = computed(() => Math.max(0, ...days.value.flatMap(day => [day.sh, day.sz])))
const high = computed(() => Math.max(...totals.value))
const low = computed(() => Math.min(...totals.value))
const points = computed(() => chartPoints(totals.value, 100, 100))
const line = computed(() => polyline(points.value))
const ticks = computed(() => days.value.filter((_, i, all) => [0, Math.round((all.length - 1) / 2), all.length - 1].includes(i)))
function inspect(event: PointerEvent) {
  const {left, width} = (event.currentTarget as HTMLElement).getBoundingClientRect()
  cursor.value = Math.round(Math.max(0, Math.min(1, (event.clientX - left) / width)) * (days.value.length - 1))
}
</script>

<style scoped>
.north { display: flex; flex-direction: column; gap: 10px; container-type: inline-size; }
.north:only-child { grid-column: 1 / -1; }
.figures, .totals, .channels { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 12px; }
.plots { display: flex; flex: 1; }
.channels b { font-weight: 500; }
.sh { --series: var(--workspace-chart); }
.sz { --series: var(--theme-purple); }
.figures { font-size: 13px; color: var(--workspace-muted); }
.figures strong { font-size: 21px; color: var(--workspace-ink); }
.figures small { font-size: 12px; }
.plot { display: flex; flex: 1; gap: 10px; margin: 3px 7px 20px 0; min-height: 84px; font-size: 11px; color: var(--workspace-muted); }
.line, .bar-chart { position: relative; flex: 1; border-block: 1px dashed var(--workspace-line); color: var(--workspace-chart); cursor: crosshair; }
.line::before, .bar-chart::before { content: ''; position: absolute; inset: 50% 0 auto; border-top: 1px dashed var(--workspace-line); }
.line svg { position: absolute; width: 100%; height: 100%; overflow: visible; stroke-linejoin: round; }
.guide { position: absolute; inset-block: 0; width: 1px; background: color-mix(in srgb, currentColor 45%, transparent); }
.guide i { position: absolute; width: 8px; height: 8px; border-radius: 50%; background: currentColor; transform: translate(-50%, -50%); box-shadow: 0 0 0 3px var(--workspace-soft-accent); }
.scale, .dates { display: flex; justify-content: space-between; }
.scale { flex-direction: column; margin-block: -7px; }
.dates { position: absolute; inset: calc(100% + 5px) 0 auto; color: var(--workspace-muted); }
.comparison { display: none; }
.bar-chart, .bar-pair { display: flex; }
.bar-pair { flex: 1; align-items: end; justify-content: center; gap: 2px; z-index: 1; }
.bar-pair i { width: min(35%, 16px); background: var(--series); border-radius: 3px 3px 0 0; opacity: .66; }
.bar-pair.active { background: var(--workspace-raised); }
.bar-pair.active i { opacity: 1; }
@container (min-width: 800px) {
  .north:only-child :is(.figures, .plots) {
    display: grid;
    grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr);
    gap: 42px;
  }
  .north:only-child .plot { min-height: clamp(112px, 8cqi, 154px); }
  .north:only-child .comparison { display: flex; }
  .north:only-child .channels { gap: 6px 24px; }
  .north:only-child .channels span::before {
    content: '';
    display: inline-block;
    width: 9px;
    height: 9px;
    background: var(--series);
    margin-right: 6px;
    border-radius: 2px;
  }
  .north:only-child .channels b { color: var(--workspace-ink); font-size: 16px; font-weight: 650; }
}
p { color: var(--workspace-muted); font-size: 12px; margin: 0; }
</style>
