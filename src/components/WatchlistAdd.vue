<template>
  <a-button :size="stockCode ? 'small' : 'middle'" :type="stockCode ? 'text' : 'primary'"
    :loading="saving && !!stockCode" @click="start">
    <template v-if="stockCode">
      <StarFilled v-if="watched" class="watched-star" aria-hidden="true" /><StarOutlined v-else aria-hidden="true" />
      {{ t(watched ? 'watchlist.saved' : 'watchlist.follow') }}
    </template>
    <template v-else><PlusOutlined />{{ t('watchlist.add') }}</template>
  </a-button>
  <a-modal v-if="!stockCode" v-model:open="open" :title="t('watchlist.add')" :ok-text="t('watchlist.follow')"
    :confirm-loading="saving" :ok-button-props="{ disabled: !selected }" :closable="!saving" :mask-closable="!saving"
    :keyboard="!saving" :cancel-button-props="{ disabled: saving }" @ok="save">
    <a-form layout="vertical">
      <a-form-item :label="t('quant.stock')"><StockSearchSelect v-model="selected" /></a-form-item>
      <a-form-item :label="t('watchlist.group')">
        <a-select v-model:value="destination" :aria-label="t('watchlist.group')" :options="groupOptions" />
      </a-form-item>
    </a-form>
  </a-modal>
</template>

<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { PlusOutlined, StarFilled, StarOutlined } from '@ant-design/icons-vue'
import { watchlistApi } from '../api'
import StockSearchSelect from './StockSearchSelect.vue'
import type { ResearchStock } from '../../shared/research'

const props = withDefaults(defineProps<{
  stockCode?: string; stockName?: string; watched?: boolean; groupId?: number; groupOptions?: { value: number; label: string }[]
}>(), { stockCode: '', stockName: '', watched: false, groupId: 0, groupOptions: () => [] })
const emit = defineEmits<{ saved: [stockCode: string] }>()
const { t } = useI18n()
const selected = ref<ResearchStock>()
const destination = ref(0)
const saving = ref(false)
const open = ref(false)

function start() {
  destination.value = props.groupId
  selected.value = undefined
  if (props.stockCode) return save()
  open.value = true
}

async function save() {
  if (saving.value) return
  const stockCode = props.stockCode || selected.value?.stockCode
  if (!stockCode) return
  saving.value = true
  try {
    const { data } = await watchlistApi.add({
      stockCode, stockName: props.stockName || selected.value?.stockName || stockCode, groupId: destination.value || null,
    })
    const feedback = data.stock.addedPrice == null ? 'watchlist.savedWithoutQuote' : 'watchlist.saved'
    message.success(t(data.created ? feedback : 'watchlist.alreadySaved'))
    open.value = false
    emit('saved', data.stock.stockCode)
  } catch {
    // The API interceptor displays the request error.
  } finally {
    saving.value = false
  }
}
</script>

<style scoped>
.watched-star { color: #e6ad00; }
</style>
