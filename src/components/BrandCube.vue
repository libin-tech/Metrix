<template>
  <div ref="scene" class="scene" :class="{paused: paused || !visible}">
    <svg viewBox="0 0 780 580" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="beam">
          <stop stop-color="#009dff" stop-opacity="0"/><stop offset="1" stop-color="#50fff9"/>
        </linearGradient>
        <radialGradient id="flare">
          <stop stop-color="white"/><stop offset=".15" stop-color="#5cffff" stop-opacity=".88"/>
          <stop offset="1" stop-color="#008eff" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="pool">
          <stop stop-color="#00eeff" stop-opacity=".64"/><stop offset=".6" stop-color="#007aff" stop-opacity=".24"/>
          <stop offset="1" stop-color="#0068ff" stop-opacity="0"/>
        </radialGradient>
        <pattern id="lattice" width="88" height="44" patternUnits="userSpaceOnUse">
          <path d="M0 0 88 44 M0 44 88 0" fill="none" stroke="currentColor" stroke-width=".65"/>
          <circle cx="44" cy="22" r="1.6" fill="currentColor"/>
        </pattern>
      </defs>
      <g class="candles" stroke="currentColor" fill="currentColor">
        <g v-for="bar in candles" :key="bar.x" :transform="'translate('+bar.x+' '+bar.y+')'">
          <g class="candle" :style="{animationDelay: -bar.x / 55 + 's'}">
            <path :d="'M0 -12V'+(bar.height + 13)"/>
            <rect x="-4" width="8" :height="bar.height" :fill-opacity="bar.solid ? .85 : .1"/>
          </g>
        </g>
      </g>
      <g class="ground">
        <path d="M-120 432 390 177 900 432 390 687Z" fill="url(#lattice)" opacity=".32"/>
        <ellipse cx="390" cy="421" rx="300" ry="117" fill="url(#pool)"/>
        <g v-for="side in [-1,1]" :key="side" :transform="'translate(390 422) scale('+ side +' 1)'">
          <g v-for="(track,index) in tracks" :key="index" :transform="'translate('+track+')'">
            <path d="M0 0H87L405 159" fill="none" stroke="currentColor" stroke-width="1.2" opacity=".58"/>
            <circle r="3" cx="87" fill="currentColor"/>
            <g transform="translate(87 0) rotate(26.565)">
              <g class="signal" :style="{animationDelay: -(index*1.3+side+1)+'s'}">
                <path d="M-108 0H0" stroke="url(#beam)" stroke-width="2"/>
                <circle r="12" fill="url(#flare)"/><circle r="2.3" fill="white"/>
              </g>
            </g>
          </g>
        </g>
        <g transform="translate(390 420) scale(1 .44)" fill="none" stroke="currentColor">
          <circle r="246" stroke-dasharray="2 8" opacity=".6"/>
          <circle r="230" stroke-width="2" opacity=".5"/>
          <g class="orbit">
            <g v-for="angle in [0, 180]" :key="angle" :transform="'rotate(' + angle + ')'">
              <path d="M-186 135A230 230 0 0 0 0 230" stroke="url(#beam)" stroke-width="5"/>
              <circle cy="230" r="27" fill="url(#flare)" stroke="none"/>
              <ellipse cy="230" rx="3" ry="7" fill="white" stroke="none"/>
            </g>
          </g>
        </g>
      </g>
      <g v-for="point in sparks" :key="point.x" :transform="'translate('+point.x+' '+point.y+')'">
        <g class="spark" :style="{animationDelay:-point.y/53+'s'}">
          <circle :r="point.size * 3" fill="url(#flare)"/>
          <circle :r="point.size" fill="#59efff"/>
        </g>
      </g>
    </svg>
    <div class="stage" aria-hidden="true"
      @pointermove="follow" @pointerleave="resetView" @pointercancel="resetView">
      <div class="float">
        <div ref="camera" class="camera">
          <div class="rotor">
            <div v-for="layer in 3" :key="layer" class="tier">
              <div class="deck"><i v-for="cell in 9" :key="cell" /></div>
              <div v-for="angle in faces" :key="angle" class="wall" :class="angle % 180 ? 'aqua' : 'blue'"
                :style="{'--angle': angle + 'deg'}">
                <i v-for="cell in 3" :key="cell" />
              </div>
            </div>
            <svg v-for="angle in chartFaces" :key="angle" class="chart" :style="{'--angle': angle + 'deg'}" viewBox="0 0 260 260">
              <polyline :points="trend" stroke="#004bbc" stroke-width="16" />
              <polyline :points="trend" stroke="#25ecff" stroke-width="11" />
              <polyline :points="trend" stroke="white" stroke-width="7" />
              <g v-for="([x,y],index) in nodes" :key="x" :transform="'translate('+x+' '+y+')'">
                <circle r="25" fill="url(#flare)" class="glint" :style="{animationDelay:index*.36+'s'}"/>
                <circle r="12" stroke="white" stroke-width="5" fill="#0086ff"/>
                <circle r="4" fill="#00eaff"/>
              </g>
            </svg>
          </div>
        </div>
      </div>
    </div>
    <button type="button" class="motion" :aria-label="motionLabel" :title="motionLabel" @click="paused = !paused">
      <PlayCircleOutlined v-if="paused"/><PauseCircleOutlined v-else/>
    </button>
  </div>
</template>

<script setup lang="ts">
import {computed, onMounted, onUnmounted, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {PauseCircleOutlined, PlayCircleOutlined} from '@ant-design/icons-vue'

const {t} = useI18n()
const scene = ref<HTMLDivElement>()
const visible = ref(true)
const paused = ref(false)
const motionLabel = computed(() => t(paused.value ? 'landing.play' : 'landing.pause'))
const tracks = ['118 -85', '100 -60', '65 -26', '28 49', '-46 97']
const nodes = [[12,216],[76,157],[119,126],[182,136],[248,37]]
const trend = nodes.join(' ')
const faces = [0, 90, 180, 270]
const chartFaces = faces.filter(angle => angle % 180 === 0)

const camera = ref<HTMLDivElement>()
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)')
function resetView() {
  camera.value?.style.removeProperty('transform')
}

function follow(event: PointerEvent) {
  if (event.pointerType !== 'mouse' || paused.value || !visible.value || reducedMotion.matches) return
  if (!camera.value || !(event.currentTarget instanceof HTMLElement)) return
  const bounds = event.currentTarget.getBoundingClientRect()
  const x = (event.clientX - bounds.left) / bounds.width - .5
  const y = (event.clientY - bounds.top) / bounds.height - .5
  camera.value.style.transform = `translate(${x * 13}%, ${y * 9}%) rotateX(${-29 - y * 13}deg) rotateY(${x * 32}deg)`
}

const candles = [291,264,281,250,224,241,220,207,180,205,174,150,155,126,114,128,96,74].map((y,index) => ({
  x: index * 18 + (index < 9 ? 48 : 420), y, height: 14 + index*17%43, solid:index%3 !== 2
}))
const sparks = Array.from({length:30}, (_,i) => ({
  x: (i*157)%694+60, y:(i*i*113)%488+42, size: .6 + (i*7%11)/8
}))

let observer: IntersectionObserver | undefined
onMounted(() => {
  reducedMotion.addEventListener('change', resetView)
  observer = new IntersectionObserver(([entry]) => {
    visible.value = entry.isIntersecting
    if (!entry.isIntersecting) resetView()
  })
  if (scene.value) observer.observe(scene.value)
})
onUnmounted(() => {
  reducedMotion.removeEventListener('change', resetView)
  observer?.disconnect()
})
</script>

<style scoped>
.scene { position: relative; color: #009ddd; container-type: inline-size; }
svg { display: block; width: 100%; overflow: visible; }

.stage {
  --side: 33cqw;
  --depth: calc(var(--side) / 2);
  position: absolute;
  top: 43%;
  left: 50%;
  width: var(--side);
  aspect-ratio: 1;
  transform: translate(-50%,-50%);
  perspective: 220cqw;
}
.float, .camera, .rotor, .tier {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
}
.camera { transform: translate(0,0) rotateX(-29deg) rotateY(0deg); }
.rotor { transform: rotateY(45deg); }
.tier { height: calc(100% / 3); }
.tier:nth-child(1) { transform: translateY(-6%); }
.tier:nth-child(2) { top: calc(100% / 3); }
.tier:nth-child(3) { top: calc(200% / 3); transform: translateY(6%); }
.wall, .deck, .chart {
  position: absolute;
  inset: 0;
  backface-visibility: hidden;
}
.wall, .deck {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  padding: .18cqw;
  gap: .42cqw;
  background: #003c89;
  box-shadow: inset 0 0 0 .11cqw #30c9ff;
}
.wall { transform: rotateY(var(--angle)) translateZ(var(--depth)); }
.blue {
  --glass: linear-gradient(135deg, #0280ff, #0548d1 55%, #002690);
  --rim: #319eff;
}
.aqua {
  --glass: linear-gradient(135deg, #00f6df, #00acd9 48%, #0068c6);
  --rim: #50ffff;
}
.deck {
  height: var(--side);
  transform-origin: top;
  transform: translateZ(calc(-1 * var(--depth))) rotateX(90deg);
  --glass: radial-gradient(#afffff80 .09cqw, transparent .11cqw) 0 0 / .76cqw .76cqw,
           linear-gradient(130deg, #59fff8, #00c7ff 50%, #006dfd);
  --rim: #acffff;
}
.tier i {
  position: relative;
  background: var(--glass);
  border-radius: .36cqw;
  box-shadow: inset 0 0 0 .2cqw var(--rim), inset 0 0 1.45cqw #29eeff, 0 0 .6cqw #09beff70;
}
.tier i::before, .tier i::after { content: ''; position: absolute; }
.tier i::before { inset: 7%; border: .13cqw solid #b3ffff61; box-shadow: inset 0 0 1.8cqw #01319b75; }
.tier i::after {
  inset: 2%;
  background: linear-gradient(164deg, #b0ffff59, #bcffff1f 41%, transparent 42%);
}
.chart {
  transform: rotateY(var(--angle)) translateZ(calc(var(--depth) + .4cqw));
  fill: none;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.ground, .candles { mask-image: radial-gradient(ellipse 52% 50% at 50% 51%, black 55%, transparent); }
.candles { opacity: .4; }
.motion {
  position: absolute; right: 5%; bottom: 6%;
  display: grid; place-items: center; width: 38px; height: 38px;
  border: 0; background: none; color: var(--site-muted); cursor: pointer; font-size: 19px;
}
@media (prefers-reduced-motion: no-preference) {
  .float { animation: hoverCube 6s ease-in-out infinite; }
  .rotor { animation: spin 24s linear infinite; }
  .orbit { animation: orbit 8s linear infinite; }
  .tier, .camera { transition: transform 550ms var(--site-ease); }
  @starting-style {
    .tier:nth-child(1) { transform: translateY(-48%); }
    .tier:nth-child(3) { transform: translateY(48%); }
  }
  .signal { animation: transmit 3.5s linear infinite; }
  .spark { animation: drift 6s linear infinite; }
  .glint { animation: lightUp 3s ease-in-out infinite; }
  .candle { animation: market 5s ease-in-out infinite alternate; }
  .paused * { animation-play-state: paused; }
}
@media (hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) {
  .motion:hover { color: var(--site-tone); }
  .stage:hover .rotor, .stage:hover .float { animation-play-state: paused; }
  .scene:not(.paused) .stage:hover .tier:nth-child(1) { transform: translateY(-31%); }
  .scene:not(.paused) .stage:hover .tier:nth-child(3) { transform: translateY(31%); }
}
@media (prefers-reduced-motion: reduce) {
  .motion { display: none; }
}
@keyframes spin { from { transform: rotateY(45deg); } to { transform: rotateY(-315deg); } }
@keyframes orbit { to { transform: rotate(-1turn); } }
@keyframes hoverCube { 50% { transform: translateY(-5%); } }
@keyframes transmit {
  0% { transform: translateX(0); opacity: 0; }
  30%, 60% { opacity: .96; }
  100% { transform: translateX(310px); opacity: 0; }
}
@keyframes lightUp { 0%, 55%, 100% { opacity: .2; } 20% { opacity: 1; transform: scale(1.8); } }
@keyframes drift {
  0%, 100% { opacity: 0; }
  40%, 70% { opacity: .72; }
  100% { transform: translateY(-60px); }
}
@keyframes market { to { transform: translateY(17px) scaleY(1.2); } }
</style>
