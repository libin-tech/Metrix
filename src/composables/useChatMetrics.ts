import { formatPercent, formatPrice, signedPercent } from './dailyCandles'
import { useFinancialLabels } from './useFinancialLabels'
import type { ChatTool } from '../../shared/chat'

export function useChatMetrics() {
  const { t, label, format, numeric } = useFinancialLabels()
  const signed = new Set(['priceReturn', 'changePct'])
  const labels: Record<string, string> = {
    support: 'quant.wyckoff.support',
    resistance: 'quant.wyckoff.resistance',
    volumeRatio: 'quant.wyckoff.volumeRatio',
    volumeBalance: 'quant.wyckoff.volumeBalance',
    correlation: 'chat.correlation',
    spread: 'chat.priceSpread',
    spreadZ: 'chat.spreadZ',
    ratio: 'chat.priceRatio',
    latest: 'marketWorkbench.latestPrice',
    changePct: 'marketWorkbench.change',
    close: 'marketWorkbench.close',
    strengthTotal: 'deepResearch.priceStrength',
    priceReturn: 'chat.periodReturn',
    rsi: 'chat.rsi',
  }
  function metricName(key: string): string {
    if (/^ma\d+$/.test(key)) return key.toUpperCase()
    if (key.endsWith('Percentile')) return label(key.slice(0, -10)) + ' · ' + label('percentile')
    return labels[key] ? t(labels[key]) : label(key)
  }
  function metricValue(tool: ChatTool, key: string, value: number | null | undefined) {
    if (!Number.isFinite(value)) return '—'
    if (['volumeRatio', 'ratio'].includes(key)) return numeric(value!, 2) + '×'
    if (['institutionParticipation', 'volumeBalance'].includes(key)) return formatPercent(value)
    if (['correlation', 'spreadZ'].includes(key)) return numeric(value!, 2)
    if (['chips', 'spread', 'wyckoff'].includes(tool)) return formatPrice(value)
    if (signed.has(key)) return signedPercent(value)
    if (key === 'maxPriceDrawdown' || key.endsWith('Percentile')) return formatPercent(value)
    return tool === 'quote' || tool === 'market' ? formatPrice(value) : format(key, value)
  }
  return { t, label, signed, metricName, metricValue }
}
