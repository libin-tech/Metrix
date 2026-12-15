import axios from 'axios'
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

export const getAnalysisById = (id: number) => service.get(`/analysis/${id}`)
export const getAllAnalysis = () => service.get('/analysis')
export const getAnalysisCursor = (cursor: string | number | null, limit = 10) => service.get('/analysis/cursor', { params: { cursor, limit } })
export const createAnalysis = (data: object) => service.post('/analysis', data)
export const deleteAnalysis = (id: number) => service.delete(`/analysis/${id}`)
export const pushToFeishu = (id: number) => service.post(`/analysis/${id}/push-feishu`)
export const getAnalysisDetail = (id: number) => service.get(`/analysis/${id}/detail`)
export const getQueueStatus = () => service.get('/analysis/queue/status')

export const searchStocks = (keyword: string, signal?: AbortSignal) => service.get('/stocks/search', { params: { keyword }, signal })

export const getAiModelConfigs = () => service.get('/ai-model')
export const createAiModelConfig = (data: object) => service.post('/ai-model', data)
export const updateAiModelConfig = (id: number, data: object) => service.put(`/ai-model/${id}`, data)
export const deleteAiModelConfig = (id: number) => service.delete(`/ai-model/${id}`)

export const getNotificationConfigs = () => service.get('/notification')
export const createNotificationConfig = (data: object) => service.post('/notification', data)
export const updateNotificationConfig = (id: number, data: object) => service.put(`/notification/${id}`, data)
export const deleteNotificationConfig = (id: number) => service.delete(`/notification/${id}`)

export const getNewsSourceConfigs = () => service.get('/news-source')
export const createNewsSourceConfig = (data: object) => service.post('/news-source', data)
export const updateNewsSourceConfig = (id: number, data: object) => service.put(`/news-source/${id}`, data)
export const deleteNewsSourceConfig = (id: number) => service.delete(`/news-source/${id}`)

export const getMarketDataConfigs = () => service.get('/market-data')
export const createMarketDataConfig = (data: object) => service.post('/market-data', data)
export const updateMarketDataConfig = (id: number, data: object) => service.put(`/market-data/${id}`, data)
export const deleteMarketDataConfig = (id: number) => service.delete(`/market-data/${id}`)

export const testAiModelConfig = (data: {timeout: number}) => service.post('/ai-model/test', data, {timeout: data.timeout * 1000 + 5000})

export const getStockBasicPage = (keyword: string, page: number, size: number) => service.get('/stock-basic/page', { params: { keyword, page, size } })
export const syncStockBasic = () => service.post('/stock-basic/sync', null, { timeout: 180000 })
export const getSectorRotation = (signal?: AbortSignal) =>
  service.get('/market-insights/sector-rotation', { signal, timeout: 65000, silent: true })
export const getMarketIndexHistory = (signal?: AbortSignal) => service.get('/market-index/history', { signal, timeout: 130000, silent: true })
export const getMarketWorkbenchOverview = (thscode: string, signal?: AbortSignal) => service.get('/market-workbench/overview', { params: { thscode }, signal, timeout: 90000 })
export const getMarketWorkbenchIntraday = (thscode: string) => service.get('/market-workbench/intraday', { params: { thscode }, timeout: 90000 })
export const getMarketWorkbenchValuation = (thscode: string, signal?: AbortSignal) =>
  service.get('/market-workbench/valuation', { params: { thscode }, signal, timeout: 15000, silent: true })
export const getMarketWorkbenchHoldings = () => service.get('/market-workbench/holdings')
export const getMarketWorkbenchAnomalies = (signal?: AbortSignal) => service.get('/market-workbench/anomalies', { signal, timeout: 90000 })
export const getBrokerAccounts = () => service.get('/portfolio/accounts')
export const createBrokerAccount = (data: object) => service.post('/portfolio/accounts', data)
export const updateBrokerAccount = (id: number, data: object) => service.put(`/portfolio/accounts/${id}`, data)
export const deleteBrokerAccount = (id: number) => service.delete(`/portfolio/accounts/${id}`)

export const getPortfolioHoldings = (keyword?: string, accountId?: number) => service.get('/portfolio/holdings', { params: { keyword, accountId } })
export const createPortfolioHolding = (data: object) => service.post('/portfolio/holdings', data)
export const batchCreatePortfolioHolding = (accountId: number, items: object[]) => service.post('/portfolio/holdings/batch', items, { params: { accountId } })
export const deletePortfolioHolding = (id: number) => service.delete(`/portfolio/holdings/${id}`)
export const updateTakeProfitPlan = (id: number, data: object) => service.put(`/portfolio/holdings/${id}/take-profit-plan`, data)
export const applyDefaultTakeProfitPlans = () => service.post('/portfolio/holdings/take-profit-plans/default')
export const refreshPortfolioPrices = () => service.post('/portfolio/holdings/refresh-prices')
export const pollRefreshedPrices = (ids: number[]) => service.post('/portfolio/holdings/poll-refreshed', ids)

export const createChatSession = (data: object) => service.post('/chat/session', data)
export const listChatSessions = () => service.get('/chat/sessions')
export const deleteChatSession = (id: number) => service.delete(`/chat/session/${id}`)
export const getChatSessionMessages = (id: number) => service.get(`/chat/session/${id}/messages`)

export const deleteChatSessions = (ids: number[]) => service.post('/chat/sessions/delete', ids)

export const stopChatGeneration = (id: number) => service.post(`/chat/session/${id}/stop`)

export const sendChatMessage = async (sessionId: number, content: string, callbacks: StreamCallbacks, signal?: AbortSignal, regenerate = false) => {
  try {
    const endpoint = regenerate ? `/chat/session/${sessionId}/regenerate` : '/chat/send'
    const response = await service.post(endpoint, regenerate ? null : { sessionId, content }, {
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

export const getMarketReviews = () => service.get('/market-review')
export const getMarketReviewCursor = (cursor: string | number | null, limit = 10) => service.get('/market-review/cursor', { params: { cursor, limit } })
export const getMarketReviewDetail = (id: number) => service.get(`/market-review/${id}`)
export const deleteMarketReview = (id: number) => service.delete(`/market-review/${id}`)
export const triggerMarketReview = () => service.post('/market-review/trigger', {}, {timeout: 65000})
export const createMarketReview = (reviewDate: string) => service.post('/market-review/create', null, { params: { reviewDate } })
