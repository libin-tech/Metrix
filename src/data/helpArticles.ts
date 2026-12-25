import type {ProductPreviewId} from './productPreviews'
import {
  BookOutlined, DatabaseOutlined, FundOutlined, FilterOutlined, LineChartOutlined,
  TeamOutlined, ThunderboltOutlined, ClockCircleOutlined, FileSearchOutlined,
  WalletOutlined, MessageOutlined, RiseOutlined, DollarOutlined, SwapOutlined,
} from '@ant-design/icons-vue'

export const helpCategories = ['start', 'tools', 'concepts', 'strategies'] as const
export type HelpCategory = typeof helpCategories[number]

export const helpArticles = [
  {id: 'getting-started', category: 'start', icon: BookOutlined, tool: '/workspace'},
  {id: 'data-sync', category: 'start', icon: DatabaseOutlined, tool: '/settings/quant-data'},
  {id: 'market', category: 'tools', icon: FundOutlined, tool: '/market-workbench'},
  {id: 'factor-filter', category: 'tools', icon: FilterOutlined, tool: '/quant/factor-filter'},
  {id: 'strategy-library', category: 'tools', icon: BookOutlined, tool: '/quant/strategy-library'},
  {id: 'backtest', category: 'tools', icon: LineChartOutlined, tool: '/quant/backtest'},
  {id: 'price-spread', category: 'tools', icon: SwapOutlined, tool: '/quant/price-diff'},
  {id: 'wyckoff', category: 'tools', icon: RiseOutlined, tool: '/quant/wyckoff'},
  {id: 'capital-flows', category: 'tools', icon: DollarOutlined, tool: '/quant/capital-flows'},
  {id: 'holders', category: 'tools', icon: TeamOutlined, tool: '/quant/holders'},
  {id: 'short-term', category: 'tools', icon: ThunderboltOutlined, tool: '/quant/short-term'},
  {id: 'tail-selection', category: 'tools', icon: ClockCircleOutlined, tool: '/quant/tail-selection'},
  {id: 'research', category: 'tools', icon: FileSearchOutlined, tool: '/deep-research'},
  {id: 'portfolio', category: 'tools', icon: WalletOutlined, tool: '/portfolio'},
  {id: 'ai-chat', category: 'tools', icon: MessageOutlined, tool: '/chat'},
  {id: 'pe-pb-guide', category: 'concepts', icon: DollarOutlined, tool: '/quant/factor-filter'},
  {id: 'roe-guide', category: 'concepts', icon: RiseOutlined, tool: '/quant/factor-filter'},
  {id: 'market-cap-guide', category: 'concepts', icon: FundOutlined, tool: '/quant/factor-filter'},
  {id: 'volume-price-guide', category: 'concepts', icon: LineChartOutlined, tool: '/quant/factor-filter'},
  {id: 'turnover-guide', category: 'concepts', icon: SwapOutlined, tool: '/quant/factor-filter'},
  {id: 'main-capital-guide', category: 'concepts', icon: WalletOutlined, tool: '/quant/capital-flows'},
  {id: 'main-player-intent', category: 'concepts', icon: LineChartOutlined, tool: '/market-workbench'},
  {id: 'shareholder-guide', category: 'concepts', icon: TeamOutlined, tool: '/deep-research'},
  {id: 'price-diff-guide', category: 'concepts', icon: SwapOutlined, tool: '/quant/price-diff'},
  {id: 'multifactor-model-guide', category: 'concepts', icon: FilterOutlined, tool: '/quant/factor-filter'},
  {id: 'stock-selection', category: 'strategies', icon: BookOutlined, tool: '/quant/factor-filter'},
  {id: 'factor-strategies', category: 'strategies', icon: FundOutlined, tool: '/quant/factor-filter'},
  {id: 'value-quality', category: 'strategies', icon: DollarOutlined, tool: '/quant/factor-filter'},
  {id: 'momentum', category: 'strategies', icon: RiseOutlined, tool: '/quant/factor-filter'},
  {id: 'reversal', category: 'strategies', icon: SwapOutlined, tool: '/quant/factor-filter'},
] as const satisfies readonly {id: string; category: HelpCategory; icon: unknown; tool: string}[]

export type HelpArticleId = typeof helpArticles[number]['id']

// Images are placed beside the relevant section and shared across translated articles.
export const helpSectionPreviews: Partial<Record<HelpArticleId, Partial<Record<number, readonly ProductPreviewId[]>>>> = {
  'getting-started': {0: ['market-settings', 'ai-settings'], 1: ['market']},
  'data-sync': {0: ['data-sync']},
  market: {0: ['rotation'], 1: ['market']},
  'factor-filter': {0: ['factor-filter', 'factor-score'], 1: ['factor-editor']},
  'strategy-library': {0: ['strategy-library'], 1: ['strategy-create']},
  backtest: {0: ['backtest-params', 'backtest-history'], 1: ['backtest-report'], 2: ['backtest-compare']},
  'price-spread': {1: ['price-spread']},
  wyckoff: {0: ['wyckoff']},
  'capital-flows': {0: ['capital-flows'], 1: ['margin-flows']},
  holders: {0: ['holders'], 1: ['holders-ranking']},
  'short-term': {0: ['short-term'], 1: ['short-plan']},
  'tail-selection': {0: ['tail-settings'], 1: ['tail-selection'], 2: ['tail-performance']},
  research: {0: ['research'], 1: ['financial-analysis']},
  portfolio: {0: ['portfolio-account', 'portfolio-add'], 1: ['portfolio']},
  'ai-chat': {0: ['chat-hero']},
  'stock-selection': {1: ['factor-filter', 'backtest-report', 'research']},
  'value-quality': {1: ['factor-editor']},
  momentum: {1: ['momentum-rules']},
  reversal: {1: ['reversal-rules']},
}

export const helpArticleAliases: Partial<Record<HelpArticleId, string>> = {
  'factor-filter': 'factor-filter-guide',
  'stock-selection': 'stock-picking-guide',
  holders: 'holder-hall',
}

export const helpRelatedArticles: Partial<Record<HelpArticleId, readonly HelpArticleId[]>> = {
  'factor-filter': ['strategy-library', 'multifactor-model-guide', 'factor-strategies'],
  'strategy-library': ['factor-filter', 'factor-strategies', 'backtest'],
  backtest: ['strategy-library', 'factor-filter', 'data-sync'],
  'price-spread': ['price-diff-guide', 'market', 'data-sync'],
  wyckoff: ['volume-price-guide', 'turnover-guide', 'market'],
  'capital-flows': ['main-capital-guide', 'market', 'holders'],
  'stock-selection': ['pe-pb-guide', 'roe-guide', 'factor-filter'],
  holders: ['shareholder-guide', 'main-capital-guide', 'factor-filter'],
  'price-diff-guide': ['price-spread', 'momentum', 'reversal'],
  'volume-price-guide': ['turnover-guide', 'momentum', 'factor-strategies'],
  'factor-strategies': ['factor-filter', 'multifactor-model-guide', 'backtest'],
  'pe-pb-guide': ['roe-guide', 'value-quality', 'stock-selection'],
  'roe-guide': ['pe-pb-guide', 'value-quality', 'stock-selection'],
  'main-capital-guide': ['capital-flows', 'main-player-intent', 'shareholder-guide'],
  'main-player-intent': ['main-capital-guide', 'volume-price-guide', 'wyckoff'],
  'shareholder-guide': ['holders', 'main-capital-guide', 'reversal'],
  'market-cap-guide': ['pe-pb-guide', 'turnover-guide', 'multifactor-model-guide'],
  'turnover-guide': ['volume-price-guide', 'market-cap-guide', 'momentum'],
  'multifactor-model-guide': ['factor-filter', 'factor-strategies', 'backtest'],
}

export function helpPathForTool(path: string) {
  const aliases: Record<string, string> = {
    '/sector-rotation': '/market-workbench',
  }
  const tool = aliases[path] ?? path
  const article = helpArticles.find(item => item.tool === tool)
  return article ? '/help/' + article.id : '/help'
}
