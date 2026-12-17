<template>
  <section class="config-panel">
    <header class="panel-heading">
      <h2>{{ $t(`settingsHub.entries.${kind}.title`) }}</h2>
      <a-button type="primary" @click="openEditor()"
        ><PlusOutlined aria-hidden="true" />{{ $t(addTitle) }}</a-button
      >
    </header>
    <a-alert v-if="failed" type="error" show-icon :message="$t('config.loadFailed')">
      <template #action
        ><a-button size="small" @click="load">{{ $t('config.retry') }}</a-button></template
      >
    </a-alert>
    <a-spin v-else :spinning="loading">
      <ul class="config-list">
        <li v-if="!records.length" class="placeholder">
          {{ loading ? $t('common.listLoading') : $t(emptyText) }}
        </li>
        <li v-for="record in visibleRecords" :key="record.id" class="config-row">
          <div class="summary">
            <div class="name-line">
              <strong><slot name="name" :record="record" /></strong>
              <span v-if="supportsActivation" class="status" :class="{ active: record.isActive }">
                {{ record.isActive ? $t('config.active') : $t('config.inactive') }}
              </span>
            </div>
            <div class="detail"><slot name="detail" :record="record" /></div>
          </div>
          <div class="actions">
            <a-button type="text" @click="openEditor(record)">{{ $t('config.edit') }}</a-button>
            <a-button
              type="text"
              class="remove"
              :aria-label="$t('config.delete')"
              :title="$t('config.delete')"
              @click="remove(record.id)"
            >
              <template #icon><DeleteOutlined /></template>
            </a-button>
          </div>
        </li>
      </ul>
      <a-pagination
        v-model:current="page"
        :page-size="pageSize"
        :total="records.length"
        hide-on-single-page
        :show-size-changer="false"
        size="small"
      />
    </a-spin>
    <a-modal
      :open="editing"
      destroy-on-close
      :title="$t(original ? editTitle : addTitle)"
      :ok-text="$t('config.save')"
      :cancel-text="$t('common.cancel')"
      :confirm-loading="saving"
      :closable="!saving"
      :cancel-button-props="{ disabled: saving }"
      :mask-closable="false"
      :keyboard="!saving"
      centered
      @ok="save"
      @cancel="closeEditor"
    >
      <a-form class="editor" layout="vertical" :model="form" :disabled="saving">
        <slot :form="form" :original="original" />
        <div v-if="supportsActivation" class="enable-line">
          <label :for="`config-${kind}-active`">{{ $t('config.enable') }}</label>
          <a-switch
            :id="`config-${kind}-active`"
            v-model:checked="form.isActive"
            :aria-label="$t('config.enable')"
          />
        </div>
      </a-form>
    </a-modal>
  </section>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { message, Modal } from 'ant-design-vue'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons-vue'
import { settingsApi } from '../api'

type Fields = Record<string, any>
type Row = Fields & { id: number; isActive?: boolean }
const props = withDefaults(
  defineProps<{
    kind: keyof typeof settingsApi
    defaults: Fields
    addTitle?: string
    editTitle?: string
    emptyText?: string
    deleteMessage?: string
    prepare?: (form: Fields, original: Row | null) => Fields | null | Promise<Fields | null>
  }>(),
  {
    addTitle: 'config.addTitle',
    editTitle: 'config.editTitle',
    emptyText: 'config.empty',
    deleteMessage: 'config.confirmDeleteContent',
    prepare: (form: Fields) => form,
  },
)
const emit = defineEmits<{ changed: [] }>()
const { t } = useI18n()
const api = settingsApi[props.kind]
const supportsActivation = Object.hasOwn(props.defaults, 'isActive')
const records = ref<Row[]>([])
const page = ref(1)
const pageSize = 10
const visibleRecords = computed(() => records.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const loading = ref(true)
const failed = ref(false)
const editing = ref(false)
const saving = ref(false)
const original = ref<Row | null>(null)
const form = ref({ ...props.defaults })

async function load() {
  loading.value = true
  failed.value = false
  try {
    const response = await api.list()
    records.value = response.data
    page.value = Math.min(page.value, Math.ceil(records.value.length / pageSize) || 1)
  } catch {
    failed.value = true
  } finally {
    loading.value = false
  }
}

function openEditor(record?: Row) {
  original.value = record ?? null
  form.value = Object.fromEntries(
    Object.entries(props.defaults).map(([key, value]) => [key, record?.[key] ?? value]),
  )
  editing.value = true
}

function closeEditor() {
  editing.value = false
  original.value = null
  form.value = { ...props.defaults }
}

async function save() {
  if (saving.value) return
  saving.value = true
  try {
    const payload = await props.prepare({ ...form.value }, original.value)
    if (!payload) return
    if (original.value) await api.update(original.value.id, payload)
    else await api.create(payload)
    if (!original.value) page.value = 1
    emit('changed')
    closeEditor()
    message.success(t('config.saveSuccess'))
    await load()
  } catch (error) {
    if (!(error as { notified?: boolean }).notified) message.error(t('config.saveFailed'))
  } finally {
    saving.value = false
  }
}

function remove(id: number) {
  Modal.confirm({
    title: t('config.confirmDelete'),
    content: t(props.deleteMessage),
    okText: t('config.delete'),
    okType: 'danger',
    cancelText: t('common.cancel'),
    onOk: async () => {
      await api.remove(id)
      emit('changed')
      message.success(t('config.deleteSuccess'))
      await load()
    },
  })
}
onMounted(load)
</script>

<style scoped>
.config-panel {
  max-width: 56rem;
  margin-inline: auto;
}
.panel-heading,
.config-row,
.enable-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}
.panel-heading {
  margin-bottom: 18px;
  flex-wrap: wrap;
}
.panel-heading h2 {
  margin: 0;
  font-size: 1.32rem;
  font-weight: 680;
  letter-spacing: -0.02em;
}
.config-list {
  padding: 0 18px;
  margin: 0;
  list-style: none;
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
}
.config-row {
  padding-block: 16px;
}
.config-row + .config-row {
  border-top: 1px solid var(--workspace-line);
}
.summary {
  flex: 1;
  min-width: 0;
}
.name-line,
.actions,
.status {
  display: flex;
  align-items: center;
}
.name-line {
  gap: 6px 10px;
  flex-wrap: wrap;
}
.name-line strong {
  font-size: 0.95rem;
  font-weight: 630;
  overflow-wrap: anywhere;
}
.status {
  gap: 5px;
  font-size: 0.76rem;
  color: var(--workspace-muted);
}
.status::before {
  content: '';
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--workspace-placeholder);
}
.status.active {
  color: var(--theme-green);
}
.status.active::before {
  background: currentColor;
}
.detail {
  font-size: 0.8125rem;
  margin-top: 4px;
  color: var(--workspace-muted);
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
.actions .ant-btn {
  padding-inline: 10px;
  color: var(--workspace-accent);
}
.actions .remove {
  color: var(--workspace-muted);
  padding: 0;
}
.actions .remove:hover {
  background: var(--theme-red-surface);
  color: var(--theme-red);
}
.placeholder {
  padding: 36px 0;
  text-align: center;
  color: var(--workspace-muted);
}
.ant-pagination {
  margin-top: 12px;
  text-align: right;
}
.editor {
  padding-top: 8px;
}
.editor :deep(.ant-form-item) {
  margin-bottom: 14px;
}
.editor :deep(.ant-form-item-label) {
  padding-bottom: 4px;
}
.editor :deep(.ant-form-item-extra) {
  min-height: 0;
  color: var(--workspace-muted);
  font-size: 0.78rem;
  padding-top: 4px;
}
.editor :deep(.ant-input-number) {
  width: 100%;
}
.editor :deep(.field-pair) {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 155px), 1fr));
  gap: 0 14px;
}
.enable-line {
  padding: 14px 0 4px;
  border-top: 1px solid var(--workspace-line);
}
@media (max-width: 520px) {
  .config-list {
    padding-inline: 12px;
  }
  .config-row {
    align-items: flex-start;
    gap: 4px;
  }
  .actions .ant-btn:not(.remove) {
    padding-inline: 6px;
  }
}
</style>
