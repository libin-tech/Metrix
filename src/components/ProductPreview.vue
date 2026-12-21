<template>
  <figure class="product-preview" :class="{ 'detailed-caption': detailedCaption }" :style="detailedCaption ? {maxWidth: size[0] + 'px'} : undefined">
    <button
      ref="trigger"
      type="button"
      class="preview-trigger"
      :aria-label="t('landing.preview.enlarge', { title: description })"
      :title="t('landing.preview.enlarge', { title: description })"
      @click="openPreview"
    >
      <img
        :src="source"
        :alt="description"
        :width="size[0]"
        :height="size[1]"
        :loading="eager ? 'eager' : 'lazy'"
        decoding="async"
      />
      <span class="preview-expand" aria-hidden="true"><ExpandOutlined /></span>
    </button>
    <figcaption v-if="showCaption">
      <span v-if="detailedCaption" class="preview-description">{{ description }}</span>
      <span>{{ t('landing.preview.sample') }}</span>
    </figcaption>
    <a-modal
      v-model:open="expanded"
      :title="description"
      :width="'min(96vw, ' + (size[0] + 52) + 'px)'"
      :footer="null"
      :centered="true"
      destroy-on-close
      @after-close="trigger?.focus()"
    >
      <div class="preview-dialog-image" :class="{ 'actual-size': actualSize }" tabindex="0" :aria-label="description">
        <img :src="source" :alt="description" :width="size[0]" :height="size[1]" />
      </div>
      <div class="preview-dialog-footer">
        <span>{{ t('landing.preview.sample') }}</span>
        <div class="preview-dialog-actions">
          <a-button size="small" @click="actualSize = !actualSize">{{ t(actualSize ? 'landing.preview.fitWidth' : 'landing.preview.actualSize') }}</a-button>
          <a :href="source" target="_blank" rel="noopener noreferrer">{{ t('landing.preview.openOriginal') }} <ExportOutlined aria-hidden="true" /></a>
        </div>
      </div>
    </a-modal>
  </figure>
</template>

<script setup lang="ts">
import {computed, ref} from 'vue'
import {useI18n} from 'vue-i18n'
import {ExpandOutlined, ExportOutlined} from '@ant-design/icons-vue'
import {useTheme} from '../composables/useTheme'
import {productPreviewSizes, type ProductPreviewId, type PreviewVariant} from '../data/productPreviews'

const props = withDefaults(defineProps<{
  view?: ProductPreviewId
  eager?: boolean
  showCaption?: boolean
  detailedCaption?: boolean
}>(), {
  view: 'market',
  eager: false,
  showCaption: true,
  detailedCaption: false
})

const {t, locale} = useI18n()
const {currentTheme} = useTheme()
const expanded = ref(false)
const actualSize = ref(false)
const trigger = ref<HTMLButtonElement>()
const variant = computed<PreviewVariant>(() => {
  const language = locale.value === 'en' ? 'en' : 'zh-CN'
  const theme = currentTheme.value === 'dark' ? 'dark' : 'light'
  return language + '-' + theme as PreviewVariant
})
const size = computed(() => productPreviewSizes[props.view][variant.value])
const source = computed(() => import.meta.env.BASE_URL + 'previews/' + variant.value + '-' + props.view + '.webp')
const description = computed(() => t('landing.preview.screens.' + props.view))
function openPreview() {
  actualSize.value = false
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
.preview-trigger > img { display: block; width: 100%; height: auto; }
.preview-expand {
  position: absolute;
  inset: auto 10px 10px auto;
  display: grid;
  place-items: center;
  width: 34px;
  height: 34px;
  border: 1px solid var(--workspace-line);
  border-radius: 8px;
  background: var(--workspace-surface);
  color: var(--workspace-accent);
  box-shadow: var(--workspace-shadow);
  font-size: 16px;
  opacity: 0;
  transition: opacity var(--workspace-response);
}
.preview-trigger:is(:hover, :focus-visible) .preview-expand, .detailed-caption .preview-expand { opacity: 1; }
figcaption { margin: 10px 0 0; color: var(--workspace-muted); font-size: 12px; line-height: 1.55; text-align: center; }
.detailed-caption { width: 100%; margin-inline: auto; }
.detailed-caption figcaption { display: grid; gap: 3px; }
.preview-description { color: var(--workspace-ink); font-size: 13px; font-weight: 570; }
.preview-dialog-image { max-height: calc(100dvh - 170px); overflow: auto; border: 1px solid var(--workspace-line); border-radius: 8px; }
.preview-dialog-image > img { display: block; max-width: 100%; height: auto; }
.preview-dialog-image.actual-size > img { max-width: none; }
.preview-dialog-footer { display: flex; align-items: center; flex-wrap: wrap; justify-content: space-between; gap: 8px; margin-top: 12px; font-size: 13px; color: var(--workspace-muted); }
.preview-dialog-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; }
.preview-dialog-footer a { display: inline-flex; gap: 7px; align-items: center; color: var(--workspace-accent); }
@media (hover: none) {
  .preview-expand { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .preview-expand { transition: none; }
}
</style>
