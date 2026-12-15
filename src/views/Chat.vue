<template>
  <section class="workspace-split agent-chat" :class="{ 'sidebar-open': sidebarOpen }" @keydown.esc="closeHistory">
    <div v-if="sidebarOpen" class="sidebar-backdrop" aria-hidden="true" @click="closeHistory"></div>
    <aside id="chat-history" class="chat-sidebar" :aria-label="t('chat.history')">
      <div class="sidebar-brand">
        <span class="agent-mark"><RiseOutlined aria-hidden="true" /></span>
        <strong>{{ t('chat.title') }}</strong>
        <button ref="historyClose" type="button" class="history-close" :aria-label="t('chat.closeHistory')" @click="closeHistory"><CloseOutlined /></button>
      </div>
      <a-button block class="new-chat" :disabled="busy" @click="newChat"><PlusOutlined />{{ t('chat.newSession') }}</a-button>
      <div class="history-heading">{{ t('chat.history') }}</div>
      <div v-if="sessions.length" class="session-toolbar">
        <a-checkbox :checked="allSelected" :indeterminate="selectedIds.size > 0 && !allSelected" :disabled="busy" @change="toggleAll">{{ t('chat.selectAll') }}</a-checkbox>
        <a-button v-if="selectedIds.size" size="small" type="text" danger :disabled="busy" @click="deleteSelected">{{ t('chat.batchDelete') }}</a-button>
      </div>
      <nav class="session-list">
        <div v-for="session in sessions" :key="session.id" class="session-row" :class="{ active: currentSessionId === session.id }">
          <a-checkbox :checked="selectedIds.has(session.id)" :disabled="busy" :aria-label="t('chat.selectSession', { name: session.sessionName })" @change="toggleSelected(session.id)" />
          <button type="button" class="session-link" :disabled="busy" :aria-current="currentSessionId === session.id ? 'true' : undefined" :title="session.sessionName" @click="switchSession(session.id)"><span>{{ session.sessionName }}</span></button>
          <a-button size="small" type="text" :disabled="busy" :aria-label="t('chat.deleteConfirm')" @click="deleteOne(session.id)"><DeleteOutlined /></a-button>
        </div>
        <div v-if="!sessions.length" class="history-empty">{{ t('chat.noSession') }}</div>
      </nav>
      <div class="sidebar-scope"><SafetyCertificateOutlined aria-hidden="true" /><span :title="t('chat.scopeDetail')">{{ t('chat.scopeDetailShort') }}</span></div>
    </aside>

    <main class="conversation">
      <header class="conversation-header">
        <div class="header-left"><button ref="historyToggle" type="button" class="history-toggle" :aria-label="t('chat.history')" :aria-expanded="sidebarOpen" aria-controls="chat-history" @click="openHistory"><MenuOutlined /></button><span class="scope-pill" :title="t('chat.scope')"><i aria-hidden="true"></i><span>{{ t('chat.scope') }}</span></span></div>
        <span class="state-label" role="status" aria-live="polite"><LoadingOutlined v-if="busy" spin />{{ t(`chat.states.${currentState}`) }}</span>
      </header>
      <div ref="messageListRef" class="message-list" @scroll="trackScroll">
        <div v-if="!messages.length" class="welcome">
          <span class="welcome-mark"><RiseOutlined /></span>
          <h1>{{ t('chat.welcome') }}</h1>
          <p>{{ t('chat.welcomeDetail') }}</p>
          <div class="suggestions"><button v-for="key in exampleKeys" :key="key" :disabled="busy" @click="inputText = t(`chat.examples.${key}`)"><ArrowUpOutlined />{{ t(`chat.examples.${key}`) }}</button></div>
        </div>
        <div v-else ref="messageColumnRef" class="message-column">
          <article v-for="(msg, index) in messages" :key="msg.id" class="message" :class="msg.role">
            <div v-if="msg.role === 'user'" class="user-bubble">{{ msg.content }}</div>
            <template v-else>
              <div class="assistant-heading"><span class="assistant-mark"><RiseOutlined /></span><strong>{{ t('chat.agentName') }}</strong></div>
              <details v-if="msg.steps.length || msg.streaming" class="thinking-card" open>
                <summary><span><LoadingOutlined v-if="msg.streaming" spin /><CheckCircleOutlined v-else />{{ t('chat.thinking') }}</span><DownOutlined /></summary>
                <p class="thinking-hint">{{ t('chat.publicSteps') }}</p>
                <ol class="thinking-steps"><li v-for="(step, stepIndex) in msg.steps" :key="stepIndex" :class="{ failed: step.status === 'failed' }"><span class="step-dot"></span><span>{{ step.content || step.title }}</span><small v-if="step.elapsed != null">{{ (step.elapsed / 1000).toFixed(1) }}s</small></li></ol>
              </details>
              <div v-if="msg.content" class="answer-card" :class="msg.status">
                <div class="answer-heading">{{ t('chat.report') }}</div>
                <div class="answer-body"><MarkdownRender :fade="false" :is-dark="isDark" :content="msg.content" :final="!msg.streaming" /></div>
              </div>
              <div v-if="msg.error" class="message-error" role="alert">{{ msg.error }}</div>
              <div v-if="!msg.streaming" class="answer-actions">
                <span class="answer-state">{{ t(`chat.states.${msg.status || 'completed'}`) }}</span>
                <a-button v-if="msg.content" type="text" size="small" @click="copyAnswer(msg)"><CopyOutlined />{{ t('chat.copy') }}</a-button>
                <a-button v-if="index === messages.length - 1" type="text" size="small" :disabled="busy" @click="regenerate(index)"><ReloadOutlined />{{ t('chat.regenerate') }}</a-button>
              </div>
            </template>
          </article>
        </div>
      </div>
      <div class="composer-area">
        <a-button v-if="!followOutput && messages.length" class="jump-bottom" shape="circle" :aria-label="t('chat.jumpBottom')" @click="jumpBottom"><ArrowDownOutlined /></a-button>
        <div class="composer">
          <a-textarea v-model:value="inputText" :auto-size="{ minRows: 2, maxRows: 6 }" :maxlength="2000" :placeholder="t('chat.inputPlaceholder')" :aria-label="t('chat.inputPlaceholder')" @keydown="handleKeydown" />
          <div class="composer-actions"><span class="research-chip"><NodeIndexOutlined />{{ t('chat.research') }}</span><span class="keyboard-hint">{{ t('chat.enterHint') }}</span><a-button v-if="busy" class="stop-button" :loading="stopping" @click="stopGeneration"><PauseOutlined />{{ t('chat.stop') }}</a-button><a-button v-else type="primary" shape="circle" :disabled="!inputText.trim()" :aria-label="t('chat.send')" @click="send"><ArrowUpOutlined /></a-button></div>
        </div>
        <p class="disclaimer">{{ t('chat.disclaimer') }}</p>
      </div>
    </main>
  </section>
</template>

<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {message, Modal} from 'ant-design-vue'
import {ArrowDownOutlined, ArrowUpOutlined, CheckCircleOutlined, CloseOutlined, CopyOutlined, DeleteOutlined, DownOutlined, LoadingOutlined, MenuOutlined, NodeIndexOutlined, PauseOutlined, PlusOutlined, ReloadOutlined, RiseOutlined, SafetyCertificateOutlined} from '@ant-design/icons-vue'
import MarkdownRender from 'markstream-vue'
import {createChatSession, deleteChatSession, deleteChatSessions, getChatSessionMessages, listChatSessions, sendChatMessage, stopChatGeneration} from '../api/index.ts'
import {restoreAgentMessage} from '../composables/agentStream.ts'
import {useTheme} from '../composables/useTheme'

const {t} = useI18n()
const {isDark} = useTheme()
const sessions = ref([])
const messages = ref([])
const currentSessionId = ref(null)
const inputText = ref('')
const busy = ref(false)
const stopping = ref(false)
const sidebarOpen = ref(false)
const historyClose = ref(null)
const historyToggle = ref(null)
const selectedIds = ref(new Set())
const messageListRef = ref(null)
const messageColumnRef = ref(null)
const followOutput = ref(true)
const exampleKeys = ['stock', 'compare', 'index']
const allSelected = computed(() => sessions.value.length > 0 && selectedIds.value.size === sessions.value.length)
const currentState = computed(() => messages.value.at(-1)?.status || (busy.value ? 'identifying' : 'idle'))
let controller
let loadVersion = 0
let disposed = false
let resizeObserver

watch(messageColumnRef, element => {
  resizeObserver?.disconnect()
  if (!element || typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(scrollToBottom)
  resizeObserver.observe(element)
}, {flush: 'post'})

async function loadSessions() {
  try { sessions.value = (await listChatSessions()).data || [] } catch { /* The shared API interceptor displays the error. */ }
}

async function openHistory() {
  sidebarOpen.value = true
  await nextTick()
  historyClose.value?.focus()
}

function closeHistory() {
  if (!sidebarOpen.value) return
  sidebarOpen.value = false
  historyToggle.value?.focus()
}

function newChat() {
  if (busy.value) return
  loadVersion++
  currentSessionId.value = null
  messages.value = []
  inputText.value = ''
  followOutput.value = true
  closeHistory()
}

async function switchSession(id) {
  if (busy.value) return
  const version = ++loadVersion
  try {
    const response = await getChatSessionMessages(id)
    if (version !== loadVersion || busy.value) return
    currentSessionId.value = id
    messages.value = (response.data || []).map(restoreAgentMessage)
    closeHistory()
    jumpBottom()
  } catch { /* The shared API interceptor displays the error. */ }
}

function toggleSelected(id) {
  const selection = new Set(selectedIds.value)
  selection.has(id) ? selection.delete(id) : selection.add(id)
  selectedIds.value = selection
}
function toggleAll() { selectedIds.value = allSelected.value ? new Set() : new Set(sessions.value.map(session => session.id)) }

function confirmDelete(ids, action, title) {
  Modal.confirm({ title, content: t('chat.batchDeleteDesc', {count: ids.length}), async onOk() {
    await action()
    if (ids.includes(currentSessionId.value)) newChat()
    selectedIds.value = new Set()
    await loadSessions()
  } })
}
function deleteOne(id) { confirmDelete([id], () => deleteChatSession(id), t('chat.deleteConfirm')) }
function deleteSelected() {
  const ids = [...selectedIds.value]
  confirmDelete(ids, () => deleteChatSessions(ids), t('chat.batchDeleteConfirm'))
}

function handleKeydown(event) {
  if (event.key !== 'Enter' || event.shiftKey || event.isComposing || event.keyCode === 229) return
  event.preventDefault()
  if (!busy.value) send()
}

async function send(override, regenerate = false) {
  const text = typeof override === 'string' ? override : inputText.value.trim()
  if (!text || busy.value) return
  busy.value = true
  loadVersion++
  let assistant
  try {
    if (!currentSessionId.value) {
      const response = await createChatSession({sessionName: t('chat.sessionName')})
      currentSessionId.value = response.data.id
    }
    if (disposed) return
    inputText.value = ''
    followOutput.value = true
    if (regenerate) messages.value.pop()
    else messages.value.push({id: `user-${Date.now()}`, role: 'user', content: text})
    messages.value.push({id: `agent-${Date.now()}`, role: 'assistant', content: '', steps: [], status: 'identifying', streaming: true})
    assistant = messages.value.at(-1)
    scrollToBottom()
    controller = new AbortController()
    await sendChatMessage(currentSessionId.value, text, {
      onThinking(step) { assistant.steps.push(step); assistant.status = step.state || 'analyzing'; scrollToBottom() },
      onFinal(data) { assistant.content = data.delta ? assistant.content + data.content : data.content; assistant.status = data.status || 'generating'; scrollToBottom() },
      onDone(data) { assistant.streaming = false; assistant.status = data.status || 'completed'; assistant.steps = (data.steps || assistant.steps).filter(step => step.stage !== 'complete'); scrollToBottom() },
      onError(error) { assistant.status = 'error'; assistant.error = ['streamInterrupted', 'streamError'].includes(error.message) ? t(`chat.${error.message}`) : (error.message || t('chat.streamError')); assistant.streaming = false }
    }, controller.signal, regenerate)
    if (assistant.streaming) { assistant.streaming = false; assistant.status = controller.signal.aborted ? 'stopped' : 'error' }
    await loadSessions()
  } catch (error) {
    if (assistant) { assistant.streaming = false; assistant.status = 'error'; assistant.error = error.message || t('chat.streamError') }
  } finally { busy.value = false; stopping.value = false; controller = null }
}

async function stopGeneration() {
  if (!currentSessionId.value || stopping.value) return
  stopping.value = true
  try { await stopChatGeneration(currentSessionId.value); controller?.abort() }
  catch { stopping.value = false }
}

function regenerate(index) {
  const previous = messages.value.slice(0, index).findLast(msg => msg.role === 'user')
  if (previous) send(previous.content, true)
}
async function copyAnswer(msg) {
  try { await navigator.clipboard.writeText(msg.content); message.success(t('chat.copied')) }
  catch { message.error(t('chat.copyFailed')) }
}
function trackScroll() {
  const el = messageListRef.value
  if (el) followOutput.value = el.scrollHeight - el.scrollTop - el.clientHeight < 100
}
function scrollToBottom() {
  if (!followOutput.value) return
  nextTick(() => { const el = messageListRef.value; if (el) el.scrollTop = el.scrollHeight })
}
function jumpBottom() { followOutput.value = true; scrollToBottom() }

onMounted(loadSessions)
onBeforeUnmount(() => { disposed = true; resizeObserver?.disconnect(); loadVersion++; controller?.abort(); if (busy.value && currentSessionId.value) stopChatGeneration(currentSessionId.value).catch(() => {}) })
</script>

<style scoped>
.agent-chat {
  position: relative;
  height: calc(100dvh - 140px);
  min-height: 465px;
  overflow: hidden;
  color: var(--workspace-ink);
  background: var(--workspace-surface);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  box-shadow: var(--workspace-shadow);
}

.chat-sidebar {
  display: flex;
  flex-direction: column;
  min-width: 0;
  min-height: 0;
  padding: 10px 8px;
  background: var(--workspace-raised);
  border-inline-end: 1px solid var(--workspace-line);
}

.sidebar-brand { display: flex; align-items: center; gap: 6px; margin: 0 3px 8px; font-size: 1rem; white-space: nowrap; }
.agent-mark, .assistant-mark, .welcome-mark {
  display: inline-grid;
  flex: none;
  place-items: center;
  color: var(--workspace-accent);
  background: var(--workspace-soft-accent);
}

.agent-mark, .assistant-mark { width: 32px; height: 32px; border-radius: 10px; }
.new-chat { min-height: 34px; color: var(--workspace-accent); background: var(--workspace-surface); }
.history-heading { margin: 10px 5px 4px; color: var(--workspace-muted); font-size: .75rem; font-weight: 620; }
.session-toolbar { display: flex; align-items: center; justify-content: space-between; gap: 4px; padding: 0 4px 4px; font-size: .75rem; white-space: nowrap; }
.session-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; overscroll-behavior: contain; }
.session-row { display: flex; align-items: center; gap: 5px; padding: 2px 5px; margin-block: 2px; border-radius: var(--workspace-control-radius); }
.session-row.active { color: var(--workspace-accent); background: var(--workspace-soft-accent); }
.session-link {
  display: flex;
  align-items: center;
  flex: 1;
  gap: 7px;
  min-width: 0;
  min-height: 30px;
  padding: 3px 0;
  color: inherit;
  background: transparent;
  border: 0;
  cursor: pointer;
  text-align: start;
  font: inherit;
  font-size: .83rem;
}

.session-link span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.session-link:disabled { opacity: .6; cursor: default; }
.session-row :deep(.anticon), .session-row :deep(.ant-btn) { flex: none; }
.session-row :deep(.ant-btn) { color: var(--workspace-muted); }
.history-empty, .sidebar-scope { padding: 10px 8px; color: var(--workspace-muted); font-size: .75rem; line-height: 1.6; }
.sidebar-scope { display: flex; align-items: center; gap: 5px; padding: 5px 3px 0; }
.sidebar-scope .anticon { flex: none; }
.sidebar-scope > span:last-child { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.conversation { display: grid; grid-template-rows: auto minmax(0, 1fr) auto; min-width: 0; min-height: 0; }
.conversation-header { display: flex; align-items: center; justify-content: space-between; gap: 8px; min-height: 42px; padding: 4px 14px; border-bottom: 1px solid var(--workspace-line); }
.header-left, .scope-pill, .state-label { display: flex; align-items: center; gap: 7px; }
.scope-pill, .state-label { color: var(--workspace-muted); font-size: .76rem; }
.header-left, .scope-pill { min-width: 0; }
.scope-pill > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.state-label { flex: none; white-space: nowrap; }
.scope-pill > i { flex: none; width: 6px; height: 6px; border-radius: 50%; background: var(--workspace-accent); }
.history-toggle, .history-close, .sidebar-backdrop { display: none; }
.message-list { min-height: 0; overflow-y: auto; padding: 13px 15px 8px; overscroll-behavior: contain; }
.message-column { max-width: 64rem; margin-inline: auto; }
.welcome { max-width: 560px; margin: clamp(10px, 3vh, 34px) auto 10px; text-align: center; }
.welcome-mark { width: 44px; height: 44px; border-radius: var(--workspace-radius); font-size: 21px; }
.welcome h1 { margin: 9px 0 5px; font-size: var(--workspace-title-size); line-height: 1.12; font-weight: 700; letter-spacing: -.055em; text-wrap: balance; }
.welcome p { max-width: 47ch; margin-inline: auto; color: var(--workspace-muted); line-height: 1.65; text-wrap: pretty; }
.suggestions { display: flex; justify-content: center; flex-wrap: wrap; gap: 6px; margin-top: 10px; }
.suggestions button {
  padding: 9px 12px;
  color: var(--workspace-ink);
  background: var(--workspace-raised);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-control-radius);
  cursor: pointer;
  font: inherit;
  font-size: .8rem;
}
.suggestions button:active { background: var(--workspace-soft-accent); }
.suggestions .anticon { margin-inline-end: 6px; color: var(--workspace-accent); }

.message { margin-bottom: 12px; }
.message.user { display: flex; justify-content: flex-end; }
.user-bubble { max-width: 85%; padding: 7px 10px; border-radius: var(--workspace-radius); background: var(--workspace-soft-accent); line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.assistant-heading { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: .85rem; }
.thinking-card { margin: 0 0 7px 38px; color: var(--workspace-muted); background: var(--workspace-raised); border: 1px solid var(--workspace-line); border-radius: var(--workspace-control-radius); }
.thinking-card summary { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 6px 8px; cursor: pointer; list-style: none; font-size: .83rem; }
.thinking-card summary::-webkit-details-marker { display: none; }
.thinking-card summary > span { display: flex; align-items: center; gap: 7px; }
.thinking-card summary > .anticon { font-size: .72rem; transition: transform var(--workspace-response); }
.thinking-card[open] summary > .anticon { transform: rotate(180deg); }
.thinking-hint { margin: 1px 12px 8px; font-size: .75rem; }
.thinking-steps { margin: 0; padding: 0 12px 10px; list-style: none; }
.thinking-steps li { display: flex; align-items: baseline; gap: 8px; padding: 5px 0; font-size: .8rem; overflow-wrap: anywhere; }
.thinking-steps li > span:nth-child(2) { flex: 1; }
.step-dot { flex: none; width: 5px; height: 5px; border-radius: 50%; background: var(--workspace-accent); }
.thinking-steps small { font-size: .72rem; white-space: nowrap; }
.thinking-steps li.failed { color: var(--theme-amber); }
.answer-card, .answer-actions, .message-error { margin-inline-start: 40px; }
.answer-heading { margin-bottom: 8px; color: var(--workspace-accent); font-size: .75rem; font-weight: 650; }
.answer-body { line-height: 1.75; overflow-wrap: anywhere; }
.answer-body :deep(h2) { margin: 20px 0 10px; color: inherit; font-size: 1.12rem; font-weight: 660; }
.answer-body :deep(table) { display: block; max-width: 100%; overflow-x: auto; }
.answer-body :deep(pre) { max-width: 100%; overflow-x: auto; }
.answer-body :deep(blockquote) { padding-inline-start: 12px; border-inline-start: 3px solid var(--workspace-accent); color: var(--workspace-muted); }
.answer-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin-top: 5px; color: var(--workspace-muted); }
.answer-actions :deep(.ant-btn), .answer-state { font-size: .75rem; }
.message-error { margin-top: 10px; color: var(--theme-red); font-size: .82rem; }
.composer-area { position: relative; justify-self: center; width: min(100%, 66rem); padding: 6px 14px 8px; }
.composer {
  padding: 7px 10px;
  background: var(--workspace-raised);
  border: 1px solid var(--workspace-line);
  border-radius: var(--workspace-radius);
  box-shadow: var(--workspace-shadow);
}
.composer:focus-within { border-color: var(--workspace-accent); box-shadow: 0 0 0 2px var(--workspace-soft-accent); }
.composer :deep(textarea.ant-input) { padding: 0; color: inherit; background: transparent; border: 0; box-shadow: none; line-height: 1.6; resize: none; }
.composer-actions { display: flex; align-items: center; gap: 6px; margin-top: 4px; }
.research-chip, .keyboard-hint, .disclaimer { color: var(--workspace-muted); font-size: .72rem; }
.research-chip { display: inline-flex; align-items: center; gap: 6px; }
.keyboard-hint { margin-inline-start: auto; }
.composer-actions :deep(.ant-btn) { margin-inline-start: auto; }
.keyboard-hint + :deep(.ant-btn) { margin-inline-start: 0; }
.disclaimer { margin: 5px 0 0; text-align: center; text-wrap: pretty; }
.jump-bottom { position: absolute; inset: -33px auto auto calc(50% - 18px); box-shadow: var(--workspace-shadow); }

@media (hover: hover) and (pointer: fine) {
  .session-row:hover:not(.active), .suggestions button:hover { background: var(--workspace-soft-accent); }
}

@media (max-width: 1120px) {
  .keyboard-hint { display: none; }
  .keyboard-hint + :deep(.ant-btn) { margin-inline-start: auto; }
}

@media (max-width: 56rem) {
  .agent-chat { display: block; height: calc(100dvh - 135px - env(safe-area-inset-top)); min-height: 350px; }
  .conversation { height: 100%; }
  .chat-sidebar {
    position: absolute;
    z-index: 3;
    inset: 0 auto 0 0;
    width: min(var(--workspace-detail-sidebar-width), 87%);
    visibility: hidden;
    transform: translateX(-100%);
    transition: transform 200ms ease-out, visibility 200ms;
  }
  .sidebar-open .chat-sidebar { visibility: visible; transform: translateX(0); }
  .sidebar-backdrop { position: absolute; z-index: 2; inset: 0; display: block; background: rgb(14 23 36 / 36%); }
  .history-toggle, .history-close {
    display: inline-grid;
    flex: none;
    place-items: center;
    width: 40px;
    height: 40px;
    padding: 0;
    color: var(--workspace-ink);
    background: transparent;
    border: 0;
    border-radius: var(--workspace-control-radius);
    cursor: pointer;
  }
  :is(.history-toggle, .history-close):active { background: var(--workspace-soft-accent); }
  .history-close { margin-inline-start: auto; }
  .conversation-header { min-height: 48px; padding: 3px 9px; }
  .message-list { padding: 16px 12px 8px; }
  .thinking-card, .answer-card, .answer-actions, .message-error { margin-inline-start: 0; }
  .composer-area { padding: 6px 9px 9px; }
  .composer { padding: 10px; }
  .user-bubble { max-width: 92%; }
}

@media (pointer: coarse) {
  .composer :deep(textarea.ant-input) { font-size: max(16px, 1rem); }
}

@media (prefers-reduced-motion: reduce) {
  .chat-sidebar { transition: none; }
}
</style>
