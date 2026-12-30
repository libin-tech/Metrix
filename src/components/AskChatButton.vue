<template>
  <a-button :size="compact ? 'small' : 'middle'" :type="compact ? 'link' : 'default'" @click="open">
    <CommentOutlined />{{ t('menu.chat') }}
  </a-button>
</template>

<script setup lang="ts">
import { CommentOutlined } from '@ant-design/icons-vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { setChatDraft, type ChatDraft } from '../composables/chatResearch'

const props = withDefaults(defineProps<{ draft: ChatDraft | (() => ChatDraft); compact?: boolean }>(), { compact: false })
const { t } = useI18n()
const router = useRouter()

async function open() {
  setChatDraft(typeof props.draft === 'function' ? props.draft() : props.draft)
  try {
    await router.push({ name: 'Chat' })
  } finally {
    setChatDraft(undefined)
  }
}
</script>
