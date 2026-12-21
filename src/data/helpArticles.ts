import type {ProductPreviewId} from './productPreviews'
import {
  BookOutlined, DatabaseOutlined, FundOutlined, FilterOutlined, LineChartOutlined,
  TeamOutlined, ThunderboltOutlined, ClockCircleOutlined, FileSearchOutlined,
  WalletOutlined, MessageOutlined, RiseOutlined, DollarOutlined, SwapOutlined,
} from '@ant-design/icons-vue'

export const helpCategories = ['start', 'tools', 'strategies'] as const
export type HelpCategory = typeof helpCategories[number]

export const helpArticles = [
  {id: 'getting-started', category: 'start', icon: BookOutlined, tool: '/workspace'},
  {id: 'data-sync', category: 'start', icon: DatabaseOutlined, tool: '/settings/quant-data'},
  {id: 'market', category: 'tools', icon: FundOutlined, tool: '/market-workbench'},
  {id: 'factor-filter', category: 'tools', icon: FilterOutlined, tool: '/quant/factor-filter'},
  {id: 'backtest', category: 'tools', icon: LineChartOutlined, tool: '/quant/backtest'},
  {id: 'holders', category: 'tools', icon: TeamOutlined, tool: '/quant/holders'},
  {id: 'short-term', category: 'tools', icon: ThunderboltOutlined, tool: '/quant/short-term'},
  {id: 'tail-selection', category: 'tools', icon: ClockCircleOutlined, tool: '/quant/tail-selection'},
  {id: 'research', category: 'tools', icon: FileSearchOutlined, tool: '/deep-research'},
  {id: 'portfolio', category: 'tools', icon: WalletOutlined, tool: '/portfolio'},
  {id: 'ai-chat', category: 'tools', icon: MessageOutlined, tool: '/chat'},
  {id: 'stock-selection', category: 'strategies', icon: BookOutlined, tool: '/quant/factor-filter'},
  {id: 'value-quality', category: 'strategies', icon: DollarOutlined, tool: '/quant/factor-filter'},
  {id: 'momentum', category: 'strategies', icon: RiseOutlined, tool: '/quant/factor-filter'},
  {id: 'reversal', category: 'strategies', icon: SwapOutlined, tool: '/quant/factor-filter'},
] as const satisfies readonly {id: string; category: HelpCategory; icon: unknown; tool: string}[]

export type HelpArticleId = typeof helpArticles[number]['id']

// Images are placed beside the relevant section and shared across translated articles.
export const helpSectionPreviews: Record<HelpArticleId, Partial<Record<number, readonly ProductPreviewId[]>>> = {
  'getting-started': {0: ['market-settings', 'ai-settings'], 1: ['market']},
  'data-sync': {0: ['data-sync']},
  market: {0: ['rotation'], 1: ['market']},
  'factor-filter': {0: ['factor-filter', 'factor-score'], 1: ['factor-editor']},
  backtest: {0: ['backtest-params', 'backtest-history'], 1: ['backtest-report'], 2: ['backtest-compare']},
  holders: {0: ['holders'], 1: ['holders-ranking']},
  'short-term': {0: ['short-term'], 1: ['short-plan']},
  'tail-selection': {0: ['tail-settings'], 1: ['tail-selection']},
  research: {0: ['research'], 1: ['financial-analysis']},
  portfolio: {0: ['portfolio-account', 'portfolio-add'], 1: ['portfolio']},
  'ai-chat': {0: ['chat-hero']},
  'stock-selection': {1: ['factor-filter', 'backtest-report', 'research']},
  'value-quality': {1: ['factor-editor']},
  momentum: {1: ['momentum-rules']},
  reversal: {1: ['reversal-rules']},
}

export function helpPathForTool(path: string) {
  const tool = path === '/sector-rotation' ? '/market-workbench' : path
  const article = helpArticles.find(item => item.tool === tool)
  return article ? '/help/' + article.id : '/help'
}
