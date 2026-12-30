import type { ChatQuery, ChatAttachment, ChatSelection, ChatResearch, TrackAction, ResearchTracking } from '../../shared/chat'
import type { Journal, Observation, Revision } from '../../shared/briefReview'
import type { Assumptions } from '../../shared/researchModels'
import type { BriefContext, Perspective, SavedBrief } from '../../shared/researchBrief'
import type { WyckoffQuery, WyckoffResult } from '../../shared/wyckoff'
import type { CapitalFlowQuery, CapitalFlowResult } from '../../shared/capitalFlows'
import type { ResearchCacheMode, ResearchData, ResearchFeed, ResearchSnapshot, ResearchSnapshotFeed, ResearchStock } from '../../shared/research.ts'
import type { PriceSpreadQuery, PriceSpreadResult } from '../../shared/priceSpread.ts'
import type {Watchlist, WatchQuote, WatchStock, StockValuation} from '../../shared/watchlist'
import axios from 'axios'
import { ref } from 'vue'
import type {LogPage, LogQuery} from '../../shared/logs.ts'
import type {SecretField, SecretKind} from '../../shared/configSecrets.ts'
import {message} from 'ant-design-vue'
import i18n from '../i18n'
import {readAgentStream, type StreamCallbacks} from '../composables/agentStream.ts'

declare module 'axios' {
  interface AxiosRequestConfig { silent?: boolean }
}
const service = axios.create({
  baseURL: '/api',
  timeout: 10000
})
export const marketDataRevision = ref(0)

// Avoid implicit form content types on bodyless actions, including fetch/SSE regeneration.
service.interceptors.request.use(config => {
  if (config.method === 'post' && config.data == null) config.data = {}
  return config
})

service.interceptors.response.use(
  response => {
    if (response.config.responseType === 'stream') return response
    const body = response.data
    if (body && body.code != null && body.code !== 200) {
      message.error(body.message || i18n.global.t('common.requestFailed'))
      const requestError = new Error(body.message || i18n.global.t('common.requestFailed'))
      Object.assign(requestError, {notified: true})
      return Promise.reject(requestError)
    }
    const { url, method } = response.config
    if (/^\/market-data(?:\/\d+)?$/.test(url ?? '') && ['post', 'put', 'delete'].includes(method ?? ''))
      marketDataRevision.value++
    return body
  },
  error => {
    if (!error.notified && !error.config?.silent && !axios.isCancel(error)) {
      message.error(error.response?.data?.message || error.message || i18n.global.t('common.requestFailed'))
      error.notified = true
    }
    return Promise.reject(error)
  }
)

export const searchStocks = (keyword: string, signal?: AbortSignal) => service.get('/stocks/search', { params: { keyword }, signal })

export const searchResearchStocks = (keyword: string, signal?: AbortSignal) =>
  service.get<ResearchStock[]>('/deep-research/search', { params: { keyword }, signal, timeout: 18000, silent: true })
export const getResearchFeed = <K extends ResearchFeed>(feed: K, thscode: string, signal?: AbortSignal) =>
  service.get<ResearchData[K]>(`/deep-research/${feed}`, {
    params: { thscode }, signal, timeout: feed === 'quote' ? 90000 : 75000, silent: true,
  })
export const getResearchSnapshot = <K extends ResearchSnapshotFeed>(feed: K, thscode: string, cacheMode: ResearchCacheMode, period?: string) =>
  service.get<ResearchSnapshot<ResearchData[K]> | null>(`/deep-research/${feed}`, {
    params: { thscode, cacheMode, period }, timeout: cacheMode === 'only' ? 10000 : feed === 'quote' ? 90000 : 75000, silent: true,
  })

export const getLogs = (params: LogQuery, signal: AbortSignal) =>
  service.get<LogPage>('/logs', {params, signal, silent: true})

function configApi(path: string) {
  return {
    list: () => service.get(path),
    create: (data: object) => service.post(path, data),
    update: (id: number, data: object) => service.put(`${path}/${id}`, data),
    remove: (id: number) => service.delete(`${path}/${id}`),
  }
}

export const settingsApi = {
  aiModel: configApi('/ai-model'),
  accounts: configApi('/portfolio/accounts'),
  marketData: configApi('/market-data'),
}
export const revealSetting = (kind: SecretKind, id: number, field: SecretField, signal: AbortSignal) =>
  service.post<{value: string}>('/settings/reveal', {kind, id, field}, {signal, silent: true})

export const getActiveAiModels = () => service.get('/ai-model/active')

export const testAiModelConfig = (data: {timeout: number}) => service.post('/ai-model/test', data, {timeout: data.timeout * 1000 + 5000})

export const getStockBasicPage = (keyword: string, page: number, size: number) => service.get('/stock-basic/page', { params: { keyword, page, size } })
export const syncStockBasic = () => service.post('/stock-basic/sync', null, { timeout: 180000 })
export const getSectorRotation = (signal?: AbortSignal) =>
  service.get('/market-insights/sector-rotation', { signal, timeout: 65000, silent: true })
export const getMarketIndexHistory = (signal?: AbortSignal) => service.get('/market-index/history', { signal, timeout: 130000, silent: true })
export const getMarketWorkbenchOverview = (thscode: string, signal?: AbortSignal, silent = false) => service.get('/market-workbench/overview', { params: { thscode }, signal, timeout: 90000, silent })
export const getMarketWorkbenchIntraday = (thscode: string) => service.get('/market-workbench/intraday', { params: { thscode }, timeout: 90000 })
export const getMarketWorkbenchValuation = (thscode: string, signal?: AbortSignal) =>
  service.get<StockValuation>('/market-workbench/valuation', { params: { thscode }, signal, timeout: 15000, silent: true })
export const getMarketWorkbenchHoldings = () => service.get('/market-workbench/holdings')
export const getMarketWorkbenchAnomalies = (signal?: AbortSignal) => service.get('/market-workbench/anomalies', { signal, timeout: 90000 })
export const getBrokerAccounts = settingsApi.accounts.list

export const watchlistApi = {
  list: (options: { signal?: AbortSignal; silent?: boolean } = {}) => service.get<Watchlist>('/watchlist', options),
  quotes: (signal: AbortSignal) => service.get<Record<string, WatchQuote>>('/watchlist/quotes', { signal, timeout: 90000 }),
  add: (data: Pick<WatchStock, 'stockCode' | 'stockName' | 'groupId'>) =>
    service.post<{ stock: WatchStock; created: boolean }>('/watchlist/stocks', data, { timeout: 90000 }),
  move: (id: number, groupId: number | null) => service.put(`/watchlist/stocks/${id}`, { groupId }),
  remove: (id: number) => service.delete(`/watchlist/stocks/${id}`),
  groups: configApi('/watchlist/groups'),
}

export const getPortfolioHoldings = (keyword?: string, accountId?: number) => service.get('/portfolio/holdings', { params: { keyword, accountId } })
export const createPortfolioHolding = (data: object) => service.post('/portfolio/holdings', data)
export const batchCreatePortfolioHolding = (accountId: number, items: object[]) => service.post('/portfolio/holdings/batch', items, { params: { accountId } })
export const deletePortfolioHolding = (id: number) => service.delete(`/portfolio/holdings/${id}`)
export const updateTakeProfitPlan = (id: number, data: object) => service.put(`/portfolio/holdings/${id}/take-profit-plan`, data)
export const applyDefaultTakeProfitPlans = () => service.post('/portfolio/holdings/take-profit-plans/default')
export const refreshPortfolioPrices = () => service.post('/portfolio/holdings/refresh-prices')
export const pollRefreshedPrices = (ids: number[]) => service.post('/portfolio/holdings/poll-refreshed', ids)

export const createChatSession = (data: object) => service.post('/chat/session', data)
export const listChatResearch = () => service.get<ChatResearch[]>('/chat/research')
export const saveChatResearch = (messageId: number, revision: string) => service.post<ChatResearch>('/chat/research', {messageId, revision})
export const getChatResearch = (id: number) => service.get('/chat/research/' + id)
export const trackChatResearch = (id: number, action: TrackAction) =>
  service.put<ResearchTracking>('/chat/research/' + id + '/tracking', { action }, { timeout: 130000 })
export const deleteChatResearch = (id: number) => service.delete('/chat/research/' + id)
export const updateChatSession = (id: number, patch: { sessionName?: string; pinned?: boolean }) =>
  service.put('/chat/session/' + id, patch)
export const listChatSessions = () => service.get('/chat/sessions')
export const deleteChatSession = (id: number) => service.delete(`/chat/session/${id}`)
export const getChatSessionMessages = (id: number) => service.get(`/chat/session/${id}/messages`)

export const deleteChatSessions = (ids: number[]) => service.post('/chat/sessions/delete', ids)

export const stopChatGeneration = (id: number) => service.post(`/chat/session/${id}/stop`)

export const sendChatMessage = async (sessionId: number, content: string, callbacks: StreamCallbacks, signal?: AbortSignal, regenerate = false, attachment?: ChatAttachment, selection?: ChatSelection, editOf?: number, query?: ChatQuery) => {
  try {
    const endpoint = regenerate ? `/chat/session/${sessionId}/regenerate` : '/chat/send'
    const response = await service.post(endpoint, regenerate ? null : { sessionId, content, attachment, selection, editOf, query, locale: i18n.global.locale.value }, {
      adapter: 'fetch', responseType: 'stream', timeout: 0, signal
    })
    if (!String(response.headers['content-type']).includes('text/event-stream')) {
      const body = await new Response(response.data).json()
      throw new Error(body.message || i18n.global.t('chat.streamError'))
    }
    return await readAgentStream(response.data, callbacks, signal)
  } catch (error) {
    if (signal?.aborted || axios.isCancel(error)) return { aborted: true }
    callbacks.onError?.(error)
    return { completed: false }
  }
}

export interface FinancialRecord {
  id: number
  stockCode: string
  stockName: string
  createTime: string
  updateTime: string
  status: 'ANALYZING' | 'READY' | 'COMPLETED' | 'FAILED'
  fetching?: boolean
  reports?: { name: string; periodEnd: string; disclosed: string }[]
  analysisResult?: string
  errorMessage?: string
}

const financialPath = '/financial-analysis'
export const getStockFinancialReport = (stockCode: string, signal: AbortSignal) =>
  service.get<FinancialRecord | null>(`${financialPath}/stock/${encodeURIComponent(stockCode)}`, { signal, silent: true })
export const getDiagnosis = (code:string,full:boolean,refresh:boolean,signal:AbortSignal) =>
  service.get<BriefContext>('/research-diagnosis/'+code, {params:{full:Number(full),refresh:Number(refresh)},signal,timeout:95000,silent:true})
const researchPath = (code:string) => '/research-brief/'+code
export const getBrief = (code:string,perspective:Perspective,locale:string,signal:AbortSignal,version?:number) =>
  service.get<SavedBrief|null>(researchPath(code),{params:{perspective,locale,version},signal,silent:true})
export const listBriefs = (code:string,perspective:Perspective,locale:string,signal:AbortSignal) =>
  service.get<Revision[]>(researchPath(code)+'/history',{params:{perspective,locale},signal,silent:true})
export const generateBrief = (code:string,perspective:Perspective,locale:string,signal:AbortSignal,revision?:string,assumptions?:Assumptions) =>
  service.post<SavedBrief>(researchPath(code),{perspective,locale,revision,assumptions},{signal,timeout:1060000,silent:true})
export function briefJournal(code:string,brief:SavedBrief,locale:string,signal:AbortSignal){
  const path=researchPath(code)+'/'+brief.version
  const params={perspective:brief.perspective,locale}
  return {
    get:()=>service.get<Journal>(path+'/journal',{params,signal,silent:true}),
    track:(index:number,item:Observation)=>service.put<Journal>(path+'/tracking',{...params,index,state:item.state,note:item.note},{signal}),
    ask:(question:string)=>service.post<Journal>(path+'/questions',{...params,question},{signal,timeout:690000}),
  }
}

export const quantApi = {
  status: (silent = false) => service.get('/quant/status', { silent }),
  sync: (data: object) => service.post('/quant/sync', data),
  strategies: () => service.get('/quant/strategies'),
  parseStrategy: (text: string) => service.post('/quant/strategies/parse', { text }, { timeout: 600000, silent: true }),
  saveStrategy: (data: object, id?: number) => id ? service.put('/quant/strategies/' + id, data) : service.post('/quant/strategies', data),
  deleteStrategy: (id: number) => service.delete('/quant/strategies/' + id),
  screen: (data: object) => service.post('/quant/screen', data, { timeout: 120000 }),
  priceSpreadStocks: (keyword: string, signal?: AbortSignal) =>
    service.get<ResearchStock[]>('/quant/price-diff/stocks', { params: { keyword }, signal, timeout: 18000, silent: true }),
  priceSpread: (params: PriceSpreadQuery, signal?: AbortSignal) =>
    service.get<PriceSpreadResult>('/quant/price-diff', { params, signal, timeout: 120000, silent: true }),
  backtestBatch: (runs: object[]) => service.post('/quant/backtest/batch', {runs,count:runs.length,confirmed:true}),
  backtest: (data: object) => service.post('/quant/backtest', data),
  tasks: (kind: 'sync' | 'backtest') => service.get('/quant/' + kind),
  task: (kind: 'sync' | 'backtest', id: number) => service.get('/quant/' + kind + '/' + id),
  taskAction: (kind: 'sync' | 'backtest', id: number, action: 'cancel' | 'retry' | 'delete') => action === 'delete' ? service.delete('/quant/' + kind + '/' + id) : service.post('/quant/' + kind + '/' + id + '/' + action),
  wyckoff: (params: WyckoffQuery, signal?: AbortSignal) => service.get<WyckoffResult>('/quant/wyckoff', { params, signal, timeout: 120000, silent: true }),
  capitalFlows: (params: CapitalFlowQuery, signal?: AbortSignal) => service.get<CapitalFlowResult>('/quant/capital-flows', { params, signal, timeout: 120000, silent: true }),
  holders: (params: object) => service.get('/quant/holders', { params, timeout: 60000 }),
  holderWatches: () => service.get('/quant/holders/watch'),
  watchHolder: (data: object) => service.post('/quant/holders/watch', data),
  unwatchHolder: (id: number) => service.delete('/quant/holders/watch/' + id),
  shortNews: (code: string) => service.get('/quant/short/news', { params: { code }, timeout: 60000 }),
  holder: (name: string) => service.get('/quant/holders/detail', { params: { name }, timeout: 120000 }),
  short: () => service.get('/quant/short', { timeout: 120000 }),
  shortSettings: () => service.get('/quant/short/settings'),
  saveShortSettings: (data: object) => service.put('/quant/short/settings', data),
  auction: (codes: string[]) => service.post('/quant/short/auction', { codes }, { timeout: 90000 }),
  shortRecords: (kind: 'plans' | 'trades' | 'reviews') => service.get('/quant/short/' + kind),
  saveShortRecord: (kind: 'plans' | 'trades' | 'reviews', data: object, id?: number) => id ? service.put('/quant/short/' + kind + '/' + id, data) : service.post('/quant/short/' + kind, data, { timeout: 180000 }),
  deleteShortRecord: (kind: 'plans' | 'trades', id: number) => service.delete('/quant/short/' + kind + '/' + id),
  tailPerformance: () => service.get('/quant/tail/performance', { timeout: 60000, silent: true }),
  rebuildTailPerformance: () => service.post('/quant/tail/performance/rebuild', {}, { timeout: 60000, silent: true }),
  tailSettings: () => service.get('/quant/tail/settings'),
  saveTailSettings: (data: object) => service.put('/quant/tail/settings', data),
  tail: (date?: string, time?: string) => service.get('/quant/tail', { params: { date, time }, timeout: 60000 }),
  tailMinutes: (date: string, time: string, code: string) => service.get('/quant/tail/minutes', { params: { date, time, code } }),
  runTail: (date?: string) => service.post('/quant/tail/run', { date }, { timeout: 180000 }),
}
