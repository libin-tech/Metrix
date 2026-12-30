<template>
  <section class="workspace-split agent-chat" :class="{ 'sidebar-open': sidebarOpen }" @keydown.esc="closeHistory">
    <div v-if="sidebarOpen" class="sidebar-backdrop" aria-hidden="true" @click="closeHistory"></div>
    <aside id="chat-history" class="chat-sidebar" :aria-label="t('chat.history')">
      <div class="sidebar-brand">
        <span class="agent-mark"><RiseOutlined aria-hidden="true" /></span>
        <strong>{{ t('menu.chat') }}</strong>
        <button ref="historyClose" type="button" class="history-close" :aria-label="t('chat.closeHistory')" @click="closeHistory"><CloseOutlined /></button>
      </div>
      <a-button block class="new-chat" :disabled="busy" @click="newChat"><PlusOutlined />{{ t('chat.newSession') }}</a-button>
      <a-segmented v-model:value="library" block size="small" class="history-heading" :options="[
        { label: t('chat.history'), value: 'history' }, { label: t('chat.library'), value: 'saved' }
      ]" />
      <a-input v-model:value="query" size="small" class="history-search" :placeholder="t('chat.search')" :aria-label="t('chat.search')" allow-clear>
        <template #prefix><SearchOutlined /></template>
      </a-input>
      <a-modal v-model:open="renaming" :title="t('chat.rename')" :ok-button-props="{ disabled: !newName.trim() }"
        :confirm-loading="updating" @ok="rename">
        <a-input v-model:value="newName" :maxlength="80" :aria-label="t('chat.rename')" @pressEnter="rename" />
      </a-modal>
      <nav v-if="library === 'saved'" class="session-list">
        <div v-for="item in filteredSaved" :key="item.id" class="session-row" :class="{ active: researchId === item.id }">
          <button type="button" class="session-link saved-link" :title="item.title" :disabled="busy" @click="switchSession(item.id, true)">
            <small>{{ item.tracking ? t(item.failed ? 'chat.retryTracking' : 'chat.tracking') + ' · ' : '' }}{{ item.checked || item.createTime }}</small><span>{{ item.title }}</span>
          </button>
          <a-button size="small" type="text" :disabled="busy" :aria-label="t('chat.deleteSaved')" @click="removeSaved(item.id)"><DeleteOutlined /></a-button>
        </div>
        <div v-if="!filteredSaved.length" class="history-empty">{{ t(query ? 'chat.noMatches' : 'chat.emptySaved') }}</div>
      </nav>
      <div v-if="library === 'history' && filtered.length" class="session-toolbar">
        <a-checkbox :checked="allSelected" :indeterminate="selectedIds.size > 0 && !allSelected" :disabled="busy" @change="toggleAll">{{ t('chat.selectAll') }}</a-checkbox>
        <a-button v-if="selectedIds.size" size="small" type="text" danger :disabled="busy" @click="deleteSelected">{{ t('chat.batchDelete') }}</a-button>
      </div>
      <nav v-if="library === 'history'" class="session-list">
        <div v-for="session in filtered" :key="session.id" class="session-row" :class="{ active: currentSessionId === session.id }">
          <a-checkbox :checked="selectedIds.has(session.id)" :disabled="busy" :aria-label="t('chat.selectSession', { name: session.sessionName })" @change="toggleSelected(session.id)" />
          <button type="button" class="session-link" :disabled="busy" :aria-current="currentSessionId === session.id ? 'true' : undefined" :title="session.sessionName" @click="switchSession(session.id)"><PushpinOutlined v-if="session.pinned" :aria-label="t('chat.pinned')" /><span>{{ session.sessionName }}</span></button>
          <a-dropdown :trigger="['click']" :disabled="busy">
            <a-button size="small" type="text" :aria-label="t('chat.sessionActions', { name: session.sessionName })"><EllipsisOutlined /></a-button>
            <template #overlay>
              <a-menu>
                <a-menu-item key="pin" @click="pin(session)"><PushpinOutlined /> {{ t(session.pinned ? 'chat.unpin' : 'chat.pin') }}</a-menu-item>
                <a-menu-item key="rename" @click="editName(session)"><EditOutlined /> {{ t('chat.rename') }}</a-menu-item>
                <a-menu-item key="delete" danger @click="deleteOne(session.id)"><DeleteOutlined /> {{ t('chat.deleteSession') }}</a-menu-item>
              </a-menu>
            </template>
          </a-dropdown>
        </div>
        <div v-if="!filtered.length" class="history-empty">{{ t(query ? 'chat.noMatches' : 'chat.noSession') }}</div>
      </nav>
      <div class="sidebar-scope"><SafetyCertificateOutlined aria-hidden="true" /><span :title="t('chat.scopeDetail')">{{ t('chat.scopeDetailShort') }}</span></div>
    </aside>

    <main class="conversation">
      <header class="conversation-header">
        <div class="header-left"><button ref="historyToggle" type="button" class="history-toggle" :aria-label="t('chat.history')" :aria-expanded="sidebarOpen" aria-controls="chat-history" @click="openHistory"><MenuOutlined /></button><span class="scope-pill" :title="t('chat.scope')"><i aria-hidden="true"></i><span>{{ t('chat.scope') }}</span></span></div>
        <span class="state-label" role="status" aria-live="polite"><LoadingOutlined v-if="busy" spin />{{ t(`chat.states.${currentState}`) }}<span v-if="busy">{{ elapsed }}s</span></span>
      </header>
      <div ref="messageListRef" class="message-list" @scroll="trackScroll">
        <div v-if="!messages.length" class="welcome">
          <span class="welcome-mark"><RiseOutlined /></span>
          <h1>{{ t('chat.welcome') }}</h1>
          <p>{{ t('chat.welcomeDetail') }}</p>
          <div v-if="!attachment" class="suggestions"><button v-for="key in exampleKeys" :key="key" :disabled="busy" @click="applyDraft({ question: t(`chat.examples.${key}`) })"><ArrowUpOutlined />{{ t(`chat.examples.${key}`) }}</button></div>
        </div>
        <div v-else ref="messageColumnRef" class="message-column">
          <article v-for="(msg, index) in messages" :key="msg.id" class="message" :class="msg.role">
            <template v-if="msg.role === 'user'">
              <a-button v-if="!researchId && !busy && Number.isInteger(msg.id)" class="edit-question" type="text" size="small"
                :title="t('chat.editQuestion')" :aria-label="t('chat.editQuestion')" @click="editQuestion(msg)"><EditOutlined /></a-button>
              <div class="user-bubble">{{ msg.content }}</div>
            </template>
            <template v-else>
              <div class="assistant-heading"><span class="assistant-mark"><RiseOutlined /></span><strong>{{ t('menu.chat') }}</strong></div>
              <details v-if="msg.steps.length || msg.streaming" class="thinking-card">
                <summary><span><LoadingOutlined v-if="msg.streaming" spin /><CheckCircleOutlined v-else-if="msg.status === 'completed' && !msg.steps.some(step => step.status === 'failed')" />{{ msg.streaming ? stepLabel(msg.steps.findLast(step => step.status === 'running') || {}) : t('chat.thinking') }}
                  <small v-if="msg.streaming">{{ elapsed }}s</small>
                  <small v-if="msg.steps.some(step => step.status === 'failed')" class="step-warning">{{ t('chat.failedCount', { count: msg.steps.filter(step => step.status === 'failed').length }) }}</small></span><DownOutlined /></summary>
                <ol class="thinking-steps">
                  <li v-for="(step, stepIndex) in msg.steps" :key="stepIndex" :class="{ failed: step.status === 'failed' }">
                    <LoadingOutlined v-if="step.status === 'running' && msg.streaming" spin />
                    <span v-else class="step-dot"></span>
                    <span>{{ stepLabel(step) }}</span>
                    <small v-if="step.status === 'failed'">{{ t('chat.stepFailed') }}</small>
                    <small v-if="step.elapsed != null">{{ (step.elapsed / 1000).toFixed(1) }}s</small>
                  </li>
                </ol>
              </details>
              <ChatTracking v-if="researchId && baseline" :key="researchId" class="answer-next" :id="researchId" :baseline="baseline" :tracking="msg.tracking" @updated="updatedTracking" />
              <ChatStrategy v-if="msg.screen" class="answer-next" :screen="msg.screen" :revision="msg.revision" :disabled="busy"
                :job="backtests.get(msg.revision)" @draft="applyDraft" @rerun="rerun($event, msg.screen.backtestYears)" @reload="reloadBacktests" />
              <ChatStudy v-if="msg.study && !researchId && !msg.streaming && msg.status==='completed'" :key="msg.revision" :study="msg.study" :revision="msg.revision"
                :jobs="studyJobs" :disabled="busy" @draft="applyDraft" @reload="reloadBacktests" />
              <ChatAnswer class="answer-card" :scope="msg.scope" :generated="msg.steps?.some(step=>step.stage==='generate')" :content="msg.content" :sources="msg.sources" :streaming="msg.streaming"
                :citation-warning="msg.citationWarning" :issues="msg.citationIssues" @copy="copyText" @navigate="followOutput = false" />
              <div v-if="msg.error" class="message-error" role="alert">{{ msg.error }}</div>
              <div v-if="!msg.streaming" class="answer-actions">
                <span class="answer-state">{{ t(`chat.states.${msg.status || 'completed'}`) }}</span>
                <a-button v-if="hasCharts(scopedSources(msg))" type="text" size="small" @click="jumpToChart"><LineChartOutlined />{{ t('chat.visuals') }}</a-button>
                <a-button v-if="msg.content" type="text" size="small" @click="copyAnswer(msg)"><CopyOutlined />{{ t('chat.copy') }}</a-button>
                <a-button v-if="msg.content && (!msg.study || msg.sources?.length) && msg.status === 'completed' && !researchId" type="text" size="small"
                  :loading="saving === msg.id" :disabled="busy || !!saving || isSaved(msg)" @click="saveAnswer(msg)">
                  <BookOutlined />{{ t(isSaved(msg) ? 'chat.saved' : 'chat.save') }}
                </a-button>
                <a-button v-if="!researchId && index === messages.length - 1" type="text" size="small" :disabled="busy" @click="regenerate(index)"><ReloadOutlined />{{ t('chat.regenerate') }}</a-button>
              </div>
              <ChatNext v-if="!msg.screen && !msg.streaming && msg.status === 'completed' && index === messages.length - 1"
                class="answer-next" :question="messages[index - 1]?.content" :sources="scopedSources(msg)" :attachment="messages[index - 1]?.attachment" :disabled="busy" @draft="applyDraft" />
            </template>
          </article>
        </div>
      </div>
      <div class="composer-area">
        <a-button v-if="!followOutput && messages.length" class="jump-bottom" shape="circle" :aria-label="t('chat.jumpBottom')" @click="jumpBottom"><ArrowDownOutlined /></a-button>
        <div v-if="researchId" class="saved-footer">
          <span>{{ t('chat.snapshot') }}</span>
          <a-button size="small" @click="repeatSaved">{{ t(messages[1]?.screen ? 'chat.runScreen' : 'chat.askAgain') }}</a-button>
        </div>
        <div v-else class="composer">
          <div v-if="editOf" class="attachment">
            <span>{{ t('chat.editNotice') }}</span>
            <a-button size="small" type="text" :aria-label="t('chat.cancelEdit')" @click="cancelEdit"><CloseOutlined /></a-button>
          </div>
          <div v-if="attachment" class="attachment">
            <a-popover v-if="attachment.tool !== 'portfolio'" trigger="click" placement="topLeft">
              <template #content><ul class="preview"><li v-for="(fact, i) in attachment.facts" :key="i">{{ fact }}</li></ul></template>
              <a-button type="link" size="small">{{ t('chat.tools.' + attachment.tool) }} · {{ attachment.asOf }} <DownOutlined /></a-button>
            </a-popover>
            <span v-else>{{ t('chat.selectedHoldings', { count: attachment.holdingIds.length }) }}</span>
            <a-button type="text" size="small" :aria-label="t('chat.detach')" @click="detach"><CloseOutlined /></a-button>
          </div>
          <ChatScopeEditor v-if="activeScope && !attachment && !screenMode && !editOf && !busy && !inputText.trim()" :scope="activeScope" @run="runScope" />
          <ChatInput ref="composerInput" v-model="inputText" :placeholder="t(screenMode ? 'quant.strategyIdeaPlaceholder' : 'chat.inputPlaceholder')" :busy="busy" @send="send()" />
          <div class="composer-actions"><a-button v-if="!attachment" class="research-chip" type="text" size="small" :aria-pressed="screenMode" :disabled="busy" @click="screenMode = !screenMode"><FilterOutlined />{{ t('quant.filter') }}</a-button><a-button v-if="!attachment && !editOf && !screenMode && !inputText" class="research-chip" type="text" size="small" :disabled="busy" @click="applyDraft({question:t('study.prompt')})">{{ t('study.title') }}</a-button><span class="keyboard-hint">{{ t('chat.enterHint') }}</span><a-button v-if="busy" class="stop-button" :loading="stopping" @click="stopGeneration"><PauseOutlined />{{ t('chat.stop') }}</a-button><a-button v-else type="primary" shape="circle" :disabled="!inputText.trim()" :aria-label="t('chat.send')" @click="send"><ArrowUpOutlined /></a-button></div>
        </div>
        <p class="disclaimer">{{ t('chat.disclaimer') }}</p>
      </div>
    </main>
  </section>
</template>

<script setup lang="ts">
import {computed, defineAsyncComponent, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useI18n} from 'vue-i18n'
import {message, Modal} from 'ant-design-vue'
import {EditOutlined, EllipsisOutlined, PushpinOutlined, SearchOutlined, BookOutlined, FilterOutlined, LineChartOutlined, ArrowDownOutlined, ArrowUpOutlined, CheckCircleOutlined, CloseOutlined, CopyOutlined, DeleteOutlined, DownOutlined, LoadingOutlined, MenuOutlined, PauseOutlined, PlusOutlined, ReloadOutlined, RiseOutlined, SafetyCertificateOutlined} from '@ant-design/icons-vue'
import type { StrategyDefinition } from '../../shared/quant'
import { useChatBacktests } from '../composables/useChatBacktests'
import { scopedSources, trackingSnapshot, type ResearchTracking, requestsHoldings, type ChatQuery, type ChatSelection, type ChatAttachment, type ChatSource, type ChatResearch } from '../../shared/chat'
import { takeChatDraft, type ChatDraft } from '../composables/chatResearch'
import ChatNext from '../components/ChatNext.vue'
import {updateChatSession, deleteChatResearch, getChatResearch, listChatResearch, saveChatResearch} from '../api'
import ChatAnswer from '../components/ChatAnswer.vue'
import ChatInput from '../components/ChatInput.vue'
import {visibleSessions} from '../composables/chatReading'
import {createChatSession, deleteChatSession, deleteChatSessions, getChatSessionMessages, listChatSessions, sendChatMessage, stopChatGeneration} from '../api/index.ts'
import {restoreAgentMessage, updateStep, type Step} from '../composables/agentStream.ts'


const ChatStrategy = defineAsyncComponent(() => import('../components/ChatStrategy.vue'))
const ChatScopeEditor = defineAsyncComponent(() => import('../components/ChatScopeEditor.vue'))
const ChatStudy = defineAsyncComponent(() => import('../components/ChatStudy.vue'))
const ChatTracking = defineAsyncComponent(() => import('../components/ChatTracking.vue'))

const {t} = useI18n()

type Session = {id: number; sessionName: string; pinned?: boolean}
const sessions = ref<Session[]>([])
const query = ref('')
const filtered = computed(() => visibleSessions(sessions.value, query.value))
const filteredSaved = computed(() => saved.value.filter(row => row.title.toLowerCase().includes(query.value.trim().toLowerCase())))
const renaming = ref(false)
const newName = ref('')
const updating = ref(false)
const editOf = ref<number>()
let renameId: number
const elapsed = ref(0)
let ticker: ReturnType<typeof setInterval> | undefined
const messages = ref([])
const activeScope = computed(() => {
  const latest = messages.value.findLast(m => m.role === 'assistant' && m.status === 'completed' && (m.screen || m.scope?.tools.length))
  const scope = latest?.scope
  if (!latest?.screen && scope?.stocks.length && !scope.tools.includes('portfolio')) return scope
})
function runScope(criteria: ChatQuery, text: string) {
  void submit(text, false, undefined, undefined, undefined, criteria)
}
const currentSessionId = ref(null)
const draft = takeChatDraft()
const attachment = ref<ChatAttachment | undefined>(draft?.attachment)
const inputText = ref(draft?.question ?? '')
const composerInput = ref()
const saved = ref<ChatResearch[]>([])
const library = ref('history')
const researchId = ref<number>()
const saving = ref<number>()
const busy = ref(false)
const stopping = ref(false)
const sidebarOpen = ref(false)
const historyClose = ref(null)
const historyToggle = ref(null)
const selectedIds = ref(new Set())
const messageListRef = ref<HTMLElement | null>(null)
const messageColumnRef = ref(null)
const followOutput = ref(true)
const screenMode = ref(false)
const exampleKeys = ['stock', 'compare', 'index', 'screen']
const { jobs:studyJobs, latest: backtests, reload: reloadBacktests } = useChatBacktests(() =>
  messages.value.filter(msg => msg.screen || msg.study).map(msg => msg.revision))
const baseline = computed(() => researchId.value && messages.value[1] ? trackingSnapshot(messages.value[1], messages.value[1].createTime) : undefined)
function updatedTracking(id: number, tracking: ResearchTracking) {
  if (researchId.value === id) messages.value[1].tracking = tracking
  void loadSaved()
}
const allSelected = computed(() => filtered.value.length > 0 && selectedIds.value.size === filtered.value.length)
watch([query, library], () => { selectedIds.value = new Set() })
watch(busy, value => {
  clearInterval(ticker)
  if (!value) return
  elapsed.value = 0
  const start = Date.now()
  ticker = setInterval(() => { elapsed.value = Math.floor((Date.now() - start) / 1000) }, 1000)
})
const currentState = computed(() => messages.value.at(-1)?.status || (busy.value ? 'identifying' : 'idle'))
let controller
let loadVersion = 0
let disposed = false
let resizeObserver
let forceFollow = false

watch(messageColumnRef, element => {
  resizeObserver?.disconnect()
  if (!element || typeof ResizeObserver === 'undefined') return
  resizeObserver = new ResizeObserver(scrollToBottom)
  resizeObserver.observe(element)
}, {flush: 'post'})

const hasCharts = (sources?: ChatSource[]) => sources?.some(source => source.datasets?.length)

async function jumpToChart(event: MouseEvent) {
  if (!(event.currentTarget instanceof Element)) return
  const panel = event.currentTarget.closest('article')?.querySelector<HTMLElement>('.answer-visuals')
  const button = panel?.querySelector<HTMLButtonElement>('[aria-expanded]')
  const list = messageListRef.value
  if (!panel || !button || !list) return
  followOutput.value = false
  if (button.getAttribute('aria-expanded') === 'false') button.click()
  await nextTick()
  button.focus({preventScroll: true})
  list.scrollTop += panel.getBoundingClientRect().top - list.getBoundingClientRect().top - 8
}

function stepLabel(step: Step) {
  if (step.stage === 'screen') return t('chat.runScreen')
  if (step.stage === 'generate') return t('chat.generate')
  if (step.stage === 'collect') return t('chat.collect')
  if (step.tool) return [step.stock?.name, t('chat.tools.' + step.tool)].filter(Boolean).join(' · ')
  return step.content || step.title || t('chat.identify')
}

async function loadSessions() {
  try { sessions.value = (await listChatSessions()).data || [] } catch { /* The shared API interceptor displays the error. */ }
}

async function pin(session: Session) {
  await updateChatSession(session.id, {pinned: !session.pinned})
  await loadSessions()
}
function editName(session: Session) {
  renameId = session.id
  newName.value = session.sessionName
  renaming.value = true
}
async function rename() {
  if (updating.value || !newName.value.trim()) return
  updating.value = true
  try {
    await updateChatSession(renameId, {sessionName: newName.value.trim()})
    renaming.value = false
    await loadSessions()
  } finally { updating.value = false }
}
function editQuestion(msg) {
  applyDraft({ question: msg.content, attachment: msg.attachment })
  editOf.value = msg.id
  screenMode.value = !!msg.selection
}
function cancelEdit() {
  applyDraft({ question: '' })
}
function applyDraft(value: ChatDraft) {
  editOf.value = undefined
  if (researchId.value) newChat()
  screenMode.value = false
  inputText.value = value.question
  attachment.value = value.attachment
  nextTick(() => composerInput.value?.focus())
}
function detach() {
  if (attachment.value?.tool === 'portfolio') inputText.value = ''
  attachment.value = undefined
}
async function loadSaved() {
  try { saved.value = (await listChatResearch()).data }
  catch { /* The shared API interceptor displays the error. */ }
}
type Answer = { id: number; revision?: string }
const revisionOf = (answer: Answer) => answer.revision ?? String(answer.id)
const isSaved = (answer: Answer) => saved.value.some(row => row.revision === revisionOf(answer))

async function saveAnswer(answer: Answer) {
  saving.value = answer.id
  try {
    const { data } = await saveChatResearch(answer.id, revisionOf(answer))
    saved.value = [data, ...saved.value.filter(row => row.id !== data.id)]
    message.success(t('chat.saveSuccess'))
  } catch { /* The shared API interceptor displays the error. */ }
  finally { saving.value = undefined }
}
function removeSaved(id: number) {
  Modal.confirm({ title: t('chat.deleteSaved'), content: t('chat.deleteSavedDetail'), async onOk() {
    await deleteChatResearch(id)
    saved.value = saved.value.filter(item => item.id !== id)
    if (researchId.value === id) newChat()
  } })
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
  query.value = ''
  editOf.value = undefined
  currentSessionId.value = null
  researchId.value = undefined
  library.value = 'history'
  screenMode.value = false
  attachment.value = undefined
  messages.value = []
  inputText.value = ''
  followOutput.value = true
  closeHistory()
}

async function switchSession(id: number, snapshot = false) {
  if (busy.value) return
  const version = ++loadVersion
  try {
    const response = await (snapshot ? getChatResearch(id) : getChatSessionMessages(id))
    if (version !== loadVersion || busy.value) return
    editOf.value = undefined
    currentSessionId.value = snapshot ? null : id
    researchId.value = snapshot ? id : undefined
    screenMode.value = false
    inputText.value = ''
    attachment.value = undefined
    messages.value = (response.data || []).map(restoreAgentMessage)
    closeHistory()
    followOutput.value = !snapshot
    if (snapshot && messageListRef.value) messageListRef.value.scrollTop = 0
    if (!snapshot) jumpBottom()
  } catch { /* The shared API interceptor displays the error. */ }
}

function toggleSelected(id) {
  const selection = new Set(selectedIds.value)
  selection.has(id) ? selection.delete(id) : selection.add(id)
  selectedIds.value = selection
}
function toggleAll() { selectedIds.value = allSelected.value ? new Set() : new Set(filtered.value.map(session => session.id)) }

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

async function send(override, regenerate = false) {
  const text = typeof override === 'string' ? override : inputText.value.trim()
  if (!text || busy.value || researchId.value) return
  const context = regenerate ? messages.value.at(-2)?.attachment : attachment.value
  if (context?.tool === 'portfolio' || (!context && requestsHoldings(text))) {
    const scope = context ? t('chat.selectedHoldings', { count: context.holdingIds.length }) : t('chat.allHoldings')
    Modal.confirm({
      title: t('chat.confirmHoldings'), content: [scope, t('chat.privateDetail')].join(' · '),
      okText: t('chat.send'), onOk: () => { void submit(text, regenerate, context, undefined, editOf.value) },
    })
    return
  }
  await submit(text, regenerate, context, !regenerate && screenMode.value ? true : undefined, regenerate ? undefined : editOf.value)
}

function repeatSaved() {
  const [user, answer] = messages.value
  if (answer.screen) return rerun(answer.screen.strategy, answer.screen.backtestYears)
  applyDraft({ question: user.content, attachment: user.attachment })
}
function rerun(strategy: StrategyDefinition, backtestYears?: number) {
  if (researchId.value) newChat()
  void submit(t('chat.rerunScreen', { name: strategy.name }), false, undefined, { ...strategy, backtestYears })
}

async function submit(text: string, regenerate: boolean, context?: ChatAttachment, selection?: ChatSelection, original?: number, criteria?: ChatQuery) {
  if (busy.value || disposed) return
  busy.value = true
  loadVersion++
  let assistant
  const previousAnswer = regenerate ? messages.value.at(-1) : null
  try {
    if (!currentSessionId.value) {
      const response = await createChatSession({sessionName: t('chat.sessionName')})
      currentSessionId.value = response.data.id
    }
    if (disposed) return
    if (!regenerate) {
      editOf.value = undefined
      screenMode.value = false
      inputText.value = ''
      attachment.value = undefined
    }
    forceFollow = false
    followOutput.value = true
    if (regenerate) messages.value.pop()
    else messages.value.push({id: `user-${Date.now()}`, role: 'user', content: text, attachment: context, selection, query:criteria})
    messages.value.push({id: `agent-${Date.now()}`, role: 'assistant', content: '', steps: [], status: 'identifying', streaming: true})
    assistant = messages.value.at(-1)
    scrollToBottom()
    controller = new AbortController()
    await sendChatMessage(currentSessionId.value, text, {
      onThinking(step) { updateStep(assistant.steps, step); assistant.status = step.state || 'analyzing'; scrollToBottom() },
      onSources(data) { assistant.sources = data.sources },
      onFinal(data) { assistant.content = data.delta ? assistant.content + data.content : data.content; assistant.status = data.status || 'generating'; scrollToBottom() },
      onDone(data) { if (data.questionId && !regenerate) messages.value.at(-2).id = data.questionId; assistant.study = data.study; assistant.scope = data.scope; assistant.citationIssues = data.citationIssues; assistant.screen = data.screen; assistant.id = data.messageId ?? assistant.id; assistant.revision = data.revision; assistant.citationWarning = data.citationWarning; assistant.streaming = false; assistant.status = data.status || 'completed'; assistant.steps = (data.steps || assistant.steps).filter(step => step.stage !== 'complete'); scrollToBottom() },
      onError(error) { assistant.status = 'error'; assistant.error = ['streamInterrupted', 'streamError'].includes(error.message) ? t(`chat.${error.message}`) : (error.message || t('chat.streamError')); assistant.streaming = false }
    }, controller.signal, regenerate, context, selection, original, criteria)
    if (assistant.streaming) { assistant.streaming = false; assistant.status = controller.signal.aborted ? 'stopped' : 'error' }
    if (assistant.status === 'stopped') {
      assistant.steps = assistant.steps.map(step => step.status === 'running' ? {...step, status: 'stopped'} : step)
    }
    await loadSessions()
  } catch (error) {
    if (assistant) { assistant.streaming = false; assistant.status = 'error'; assistant.error = error.message || t('chat.streamError') }
  } finally {
    if (previousAnswer && assistant && ['error', 'stopped'].includes(assistant.status)) {
      messages.value.splice(-1, 1, previousAnswer)
      if (assistant.error) message.error(assistant.error)
    }
    busy.value = false
    stopping.value = false
    controller = null
  }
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
  const sources = (msg.sources || []).map(source => [
    '['+source.id+']', source.stock?.name, source.stock?.code, t('chat.tools.' + source.tool), source.asOf, source.warning
  ].filter(Boolean).join(' '))
  const picks = msg.screen ? [msg.screen.strategy.name, msg.screen.date, msg.screen.strategy.description,
    ...msg.screen.rows.map(row => row.name + ' ' + row.code)].join('\n') : ''
  const text = [msg.content, picks, sources.join('\n')].filter(Boolean).join('\n\n')
  await copyText(text)
}
async function copyText(text: string) {
  try { await navigator.clipboard.writeText(text); message.success(t('chat.copied')) }
  catch { message.error(t('chat.copyFailed')) }
}
function trackScroll() {
  const el = messageListRef.value
  if (el) followOutput.value = el.scrollHeight - el.scrollTop - el.clientHeight < 100
}
function scrollToBottom() {
  if (!followOutput.value) return
  nextTick(() => {
    const el = messageListRef.value
    if (!el || !followOutput.value) return
    const latest = el.querySelector<HTMLElement>('.message.assistant:last-child')
    if (busy.value && !forceFollow && latest && latest.offsetHeight > el.clientHeight) {
      el.scrollTop += latest.getBoundingClientRect().top - el.getBoundingClientRect().top - 6
      followOutput.value = false
      return
    }
    el.scrollTop = el.scrollHeight
  })
}
function jumpBottom() { forceFollow = true; followOutput.value = true; scrollToBottom() }

onMounted(() => {
  void loadSessions()
  void loadSaved()
  if (draft) composerInput.value?.focus()
})
onBeforeUnmount(() => { clearInterval(ticker); disposed = true; resizeObserver?.disconnect(); loadVersion++; controller?.abort(); if (busy.value && currentSessionId.value) stopChatGeneration(currentSessionId.value).catch(() => {}) })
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
.history-search { margin: 4px 0 6px; }
.edit-question { margin: 6px 5px 0 0; color: var(--workspace-muted); }
.step-warning { color: var(--theme-amber); }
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
.saved-link { display: grid; gap: 1px; padding: 6px 4px; }
.saved-link small { font-variant-numeric: tabular-nums; color: var(--workspace-muted); }
.attachment, .saved-footer { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 4px; margin-bottom: 6px; color: var(--workspace-muted); font-size: .81rem; }
.preview { width: min(28rem, 76vw); max-height: 38vh; overflow: auto; padding-left: 18px; overflow-wrap: anywhere; }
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
.message-column { max-width: 53rem; margin-inline: auto; }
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

.message { margin-bottom: 20px; }
.user-bubble { font-size: .875rem; }
.message.user { display: flex; justify-content: flex-end; }
.user-bubble { max-width: 85%; padding: 7px 10px; border-radius: var(--workspace-radius); background: var(--workspace-soft-accent); line-height: 1.65; white-space: pre-wrap; overflow-wrap: anywhere; }
.assistant-heading { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: .85rem; }
.thinking-card { margin: 0 0 12px 40px; color: var(--workspace-muted); }
.thinking-card summary { display: flex; align-items: center; width: fit-content; gap: 8px; padding: 3px 0; cursor: pointer; list-style: none; font-size: .83rem; }
.thinking-card summary::-webkit-details-marker { display: none; }
.thinking-card summary > span { display: flex; align-items: center; gap: 7px; }
.thinking-card summary > .anticon { font-size: .72rem; transition: transform var(--workspace-response); }
.thinking-card[open] summary > .anticon { transform: rotate(180deg); }
.thinking-steps { margin: 0; padding: 0 12px 10px; list-style: none; }
.thinking-steps li { display: flex; align-items: baseline; gap: 8px; padding: 5px 0; font-size: .8rem; overflow-wrap: anywhere; }
.thinking-steps li > span:nth-child(2) { flex: 1; }
.step-dot { flex: none; width: 5px; height: 5px; border-radius: 50%; background: var(--workspace-accent); }
.thinking-steps small { font-size: .72rem; white-space: nowrap; }
.thinking-steps li.failed { color: var(--theme-amber); }
.answer-card, .answer-actions, .answer-next, .message-error { margin-inline-start: 40px; }
.answer-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; margin-top: 5px; color: var(--workspace-muted); }
.answer-actions :deep(.ant-btn), .answer-state { font-size: .75rem; }
.message-error { margin-top: 10px; color: var(--theme-red); font-size: .82rem; }
.composer-area { position: relative; justify-self: center; width: min(100%, 55rem); padding: 6px 14px 8px; }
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
.research-chip[aria-pressed="true"] { color: var(--workspace-accent); background: var(--workspace-soft-accent); }
.composer-actions :deep(.ant-btn:last-child) { margin-inline-start: auto; }
.keyboard-hint + :deep(.ant-btn:last-child) { margin-inline-start: 0; }
.disclaimer { margin: 5px 0 0; text-align: center; text-wrap: pretty; }
.jump-bottom { position: absolute; inset: -33px auto auto calc(50% - 18px); box-shadow: var(--workspace-shadow); }

@media (hover: hover) and (pointer: fine) {
  .session-row:hover:not(.active), .suggestions button:hover { background: var(--workspace-soft-accent); }
}

@media (max-width: 1120px) {
  .keyboard-hint { display: none; }
  .keyboard-hint + :deep(.ant-btn:last-child) { margin-inline-start: auto; }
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
  .thinking-card, .answer-card, .answer-actions, .answer-next, .message-error { margin-inline-start: 0; }
  .composer-area { padding: 6px 9px 9px; }
  .composer { padding: 10px; }
  .user-bubble { max-width: 92%; }
}

@media (max-width: 600px), (pointer: coarse) {
  .composer :deep(textarea.ant-input) { font-size: max(16px, 1rem); }
}

@media (prefers-reduced-motion: reduce) {
  .chat-sidebar { transition: none; }
}
</style>
