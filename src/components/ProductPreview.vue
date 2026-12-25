<template>
  <figure class="product-preview" :class="{ 'detailed-caption': detailedCaption }" :style="detailedCaption ? {maxWidth: focusWidth + 'px'} : undefined">
    <button
      ref="trigger"
      type="button"
      class="preview-trigger"
      :aria-label="t('landing.preview.enlarge', { title: description })"
      :title="t('landing.preview.enlarge', { title: description })"
      @click="openPreview"
    >
      <span class="preview-frame" :style="thumbnailStyle">
        <img
          :src="source"
          :alt="description"
          :width="size[0]"
          :height="size[1]"
          :loading="eager ? 'eager' : 'lazy'"
          decoding="async"
        />
      </span>
      <span class="preview-expand" :class="{ 'below-image': illustration }" aria-hidden="true"><ExpandOutlined /> {{ t('landing.preview.viewLarger') }}</span>
    </button>
    <figcaption v-if="showCaption">
      <span v-if="detailedCaption" class="preview-description">{{ description }}</span>
      <span v-if="!illustration">{{ t('landing.preview.sample') }}</span>
    </figcaption>
    <a-modal
      v-model:open="expanded"
      :width="dialogWidth"
      :footer="null"
      :centered="true"
      destroy-on-close
      @after-close="trigger?.focus()"
    >
      <template #title><div class="preview-title">{{ description }}</div></template>
      <div class="preview-toolbar">
        <a-button-group v-if="!illustration">
          <a-button size="small" :type="fullImage ? 'default' : 'primary'" :aria-pressed="!fullImage" @click="setView(false)">{{ t('landing.preview.focused') }}</a-button>
          <a-button size="small" :type="fullImage ? 'primary' : 'default'" :aria-pressed="fullImage" @click="setView(true)">{{ t('landing.preview.fullScreenshot') }}</a-button>
        </a-button-group>
        <div class="preview-dialog-actions">
          <a-button-group>
            <a-button size="small" :title="t('landing.preview.zoomOut')" :aria-label="t('landing.preview.zoomOut')" :disabled="actualSize || zoom <= 1" @click="changeZoom(-0.25)"><MinusOutlined /></a-button>
            <a-button size="small" :title="t('landing.preview.fitWidth')" :aria-label="t('landing.preview.fitWidth')" @click="fitPreview">{{ actualSize ? t('landing.preview.actualSize') : Math.round(zoom * 100) + '%' }}</a-button>
            <a-button size="small" :title="t('landing.preview.zoomIn')" :aria-label="t('landing.preview.zoomIn')" :disabled="actualSize || zoom >= 3" @click="changeZoom(0.25)"><PlusOutlined /></a-button>
          </a-button-group>
          <a-button size="small" @click="toggleActualSize">{{ t(actualSize ? 'landing.preview.fitWidth' : 'landing.preview.actualSize') }}</a-button>
        </div>
      </div>
      <div ref="dialogImage" class="preview-dialog-image" tabindex="0" :aria-label="description">
        <div class="preview-frame dialog-frame" :style="dialogStyle">
          <img :src="source" :alt="description" :width="size[0]" :height="size[1]" />
        </div>
      </div>
      <div class="preview-dialog-footer">
        <span v-if="!illustration">{{ t('landing.preview.sample') }}</span>
        <div class="preview-dialog-actions">
          <a :href="source" target="_blank" rel="noopener noreferrer">{{ t('landing.preview.openOriginal') }} <ExportOutlined aria-hidden="true" /></a>
        </div>
      </div>
    </a-modal>
  </figure>
</template>

<script setup lang="ts">
import {computed, nextTick, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {ExpandOutlined, ExportOutlined, MinusOutlined, PlusOutlined} from '@ant-design/icons-vue'
import {useTheme} from '../composables/useTheme'
import {getPreviewBounds, productPreviewSizes, type PreviewBounds, type PreviewImage, type ProductPreviewId, type PreviewVariant} from '../data/productPreviews'

const props = withDefaults(defineProps<{
  view?: ProductPreviewId
  illustration?: PreviewImage
  eager?: boolean
  showCaption?: boolean
  detailedCaption?: boolean
  compact?: boolean
}>(), {
  view: 'market',
  illustration: undefined,
  eager: false,
  showCaption: true,
  detailedCaption: false,
  compact: false
})

const {t, rt, locale} = useI18n()
const {currentTheme} = useTheme()
const expanded = ref(false)
const actualSize = ref(false)
const fullImage = ref(false)
const zoom = ref(1)
const trigger = ref<HTMLButtonElement>()
const dialogImage = ref<HTMLDivElement>()
const variant = computed<PreviewVariant>(() => {
  const language = locale.value === 'en' ? 'en' : 'zh-CN'
  const theme = currentTheme.value === 'dark' ? 'dark' : 'light'
  return language + '-' + theme as PreviewVariant
})
const size = computed(() => props.illustration?.size ?? productPreviewSizes[props.view][variant.value])
const bounds = computed<PreviewBounds>(() => [0, 0, ...size.value])
const focus = computed(() => props.illustration ? bounds.value : getPreviewBounds(props.view, variant.value))
const thumbnail = computed(() => props.compact && !props.illustration ? getPreviewBounds(props.view, variant.value, true) : focus.value)
const focusWidth = computed(() => focus.value[2] - focus.value[0])
const dialogBounds = computed(() => fullImage.value ? bounds.value : focus.value)
const source = computed(() => import.meta.env.BASE_URL + (props.illustration?.src ?? 'previews/' + variant.value + '-' + props.view + '.webp'))
const description = computed(() => props.illustration ? rt(props.illustration.caption) : t('landing.preview.screens.' + props.view))

function frameStyle([left, top, right, bottom]: PreviewBounds) {
  const width = right - left
  const height = bottom - top
  return {
    aspectRatio: `${width} / ${height}`,
    '--image-width': `${size.value[0] / width * 100}%`,
    '--image-left': `${-left / width * 100}%`,
    '--image-top': `${-top / height * 100}%`,
  }
}

const thumbnailStyle = computed(() => frameStyle(thumbnail.value))
const dialogWidth = computed(() => `min(96vw, ${Math.max(880, dialogBounds.value[2] - dialogBounds.value[0] + 52)}px)`)
const dialogStyle = computed(() => {
  const [left, top, right, bottom] = dialogBounds.value
  const ratio = (right - left) / (bottom - top)
  return {
    ...frameStyle(dialogBounds.value),
    width: actualSize.value ? `${right - left}px` : `calc(min(100%, (100dvh - 230px) * ${ratio}) * ${zoom.value})`,
  }
})

function fitPreview() {
  zoom.value = 1
  actualSize.value = false
  void nextTick(() => dialogImage.value?.scrollTo(0, 0))
}

function setView(full: boolean) {
  fullImage.value = full
  fitPreview()
}

function changeZoom(delta: number) {
  zoom.value = Math.min(3, Math.max(1, zoom.value + delta))
}

function toggleActualSize() {
  if (actualSize.value) fitPreview()
  else actualSize.value = true
}

function openPreview() {
  setView(false)
  if (matchMedia('(max-width: 660px)').matches) zoom.value = 1.5
  expanded.value = true
}
</script>

<style scoped>
.product-preview { min-width: 0; margin: 0; }
.preview-trigger {
  position: relative;
  display: block;
  width: 100%;
  padding: 0;
  border: 1px solid var(--workspace-line);
  border-radius: 12px;
  background: var(--workspace-canvas);
  overflow: hidden;
  cursor: zoom-in;
}
.preview-frame { position: relative; display: block; width: 100%; overflow: hidden; border-radius: inherit; }
.preview-frame > img {
  position: absolute;
  display: block;
  width: var(--image-width);
  max-width: none;
  height: auto;
  inset: var(--image-top) auto auto var(--image-left);
}
.preview-expand {
  position: absolute;
  inset: auto 10px 10px auto;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 32px;
  padding: 6px 10px;
  border: 1px solid var(--workspace-line);
  border-radius: 8px;
  background: var(--workspace-surface);
  color: var(--workspace-accent);
  box-shadow: var(--workspace-shadow);
  font-size: 12px;
  font-weight: 600;
  pointer-events: none;
  transition: background-color var(--workspace-response), color var(--workspace-response);
}
.preview-expand .anticon { font-size: 15px; }
.preview-expand.below-image { position: static; display: flex; justify-content: center; border: 0; border-radius: 0; box-shadow: none; }
.preview-trigger:is(:hover, :focus-visible) .preview-expand { color: var(--workspace-on-primary); background: var(--workspace-primary); border-color: var(--workspace-primary); }
figcaption { margin: 10px 0 0; color: var(--workspace-muted); font-size: 12px; line-height: 1.55; text-align: center; }
.detailed-caption { width: 100%; margin-inline: auto; }
.detailed-caption figcaption { display: grid; gap: 3px; }
.preview-description { color: var(--workspace-ink); font-size: 13px; font-weight: 570; }
.preview-title { padding-inline-end: 32px; }
.preview-toolbar { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-bottom: 12px; }
.preview-dialog-image { max-height: calc(100dvh - 230px); overflow: auto; border: 1px solid var(--workspace-line); border-radius: 8px; background: var(--workspace-canvas); }
.dialog-frame { margin-inline: auto; border-radius: 0; }
.preview-dialog-footer { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-top: 12px; font-size: 13px; color: var(--workspace-muted); }
.preview-dialog-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.preview-dialog-footer a { display: inline-flex; gap: 7px; align-items: center; color: var(--workspace-accent); }
@media (prefers-reduced-motion: reduce) {
  .preview-expand { transition: none; }
}
</style>
