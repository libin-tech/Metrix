<template>
  <a-input
    :type="visible ? 'text' : 'password'"
    :value="revealed ?? value"
    :readonly="revealed !== null"
    :aria-label="label"
    autocomplete="new-password"
    autocapitalize="off"
    :spellcheck="false"
    @focus="selectMask"
    @update:value="value = $event"
  >
    <template #suffix>
      <button
        type="button"
        class="visibility"
        :aria-label="action"
        :title="action"
        :aria-pressed="visible"
        :disabled="loading"
        @mousedown.prevent
        @click="toggle"
      >
        <LoadingOutlined v-if="loading" />
        <EyeOutlined v-else-if="visible" />
        <EyeInvisibleOutlined v-else />
      </button>
    </template>
  </a-input>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { EyeInvisibleOutlined, EyeOutlined, LoadingOutlined } from '@ant-design/icons-vue'
import { revealSetting } from '../api'
import { secretMask, type SecretField, type SecretKind } from '../../shared/configSecrets.ts'

const props = withDefaults(
  defineProps<{
    kind: SecretKind
    recordId?: number
    field?: SecretField
    label: string
  }>(),
  { recordId: undefined, field: 'apiKey' },
)
const value = defineModel<string>('value', { default: '' })
const { t } = useI18n()
const stored = computed(() => !!props.recordId && value.value === secretMask)
const loading = ref(false)
const visible = ref(false)
// Keep the saved value separate from the editable payload and connection tests.
const revealed = ref<string | null>(null)
const action = computed(() =>
  t(visible.value ? 'config.hideSecret' : 'config.showSecret', { field: props.label }),
)
let request: AbortController | undefined
let timeout: number | undefined

function selectMask(event: FocusEvent) {
  if (stored.value && !visible.value) (event.target as HTMLInputElement).select()
}

function hide() {
  request?.abort()
  request = undefined
  window.clearTimeout(timeout)
  revealed.value = null
  visible.value = false
  loading.value = false
}

async function toggle() {
  if (visible.value) return hide()
  if (!stored.value || !props.recordId) {
    visible.value = true
    return
  }
  const controller = new AbortController()
  request = controller
  loading.value = true
  try {
    const { data } = await revealSetting(props.kind, props.recordId, props.field, controller.signal)
    if (controller.signal.aborted) return
    revealed.value = data.value
    visible.value = true
    timeout = window.setTimeout(hide, 30000)
  } catch (error) {
    if (controller.signal.aborted) return
    const response = (error as { response?: { status: number; data?: { timestamp?: number } } }).response
    const outdated = response?.status === 404 && !response.data?.timestamp
    const key = response?.status === 403 ? 'config.localOnly' : 'config.revealFailed'
    message.error(t(outdated ? 'config.outdatedServer' : key))
  } finally {
    if (request === controller) loading.value = false
  }
}

watch([stored, () => props.recordId], hide, { flush: 'sync' })
onMounted(() => document.addEventListener('visibilitychange', hide))
onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', hide)
  hide()
})
</script>

<style scoped>
.visibility {
  display: grid;
  place-items: center;
  padding: 4px;
  margin: -4px;
  background: none;
  color: var(--workspace-muted);
  border: none;
  border-radius: 4px;
  cursor: pointer;
}
.visibility:hover {
  color: var(--workspace-accent);
}
</style>
