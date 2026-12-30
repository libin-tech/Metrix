import type { CompletedRun } from './backtestStudy.ts'
import { diagnosticFacts, drawdownWindow } from '../../shared/backtestDiagnosis.ts'
import type {
  BacktestParams,
  BacktestResult,
  ConditionGroup,
  FactorRow,
  StrategyDefinition,
} from '../../shared/quant.ts'
import type { ChatAttachment } from '../../shared/chat.ts'
import { fmt } from '../views/quant/format.ts'

type Translate = (key: string) => string
type DraftTranslate = (key: string, values: Record<string, string>) => string

export function screeningDraft(
  row: FactorRow,
  strategy: StrategyDefinition,
  t: Translate & DraftTranslate,
  key?: string,
) {
  return {
    question: t('chat.prompts.screen', { stock: row.name + ' (' + row.code + ')' }),
    attachment: screenSnapshot(row, strategy, t, key),
  }
}
export function resultDraft(
  detail: { id: number; params: BacktestParams; result: BacktestResult },
  t: Translate & DraftTranslate,
  strategy = detail.params.strategy.name,
) {
  return { question: t('chat.prompts.backtest', { strategy }), attachment: backtestSnapshot(detail, t) }
}

function compact(facts: string[], t: Translate) {
  let remaining = 11500
  const result: string[] = []
  for (const fact of facts.filter(Boolean)) {
    const length = Math.min(3800, remaining)
    if (length < 1 || result.length === 62) return [...result, t('chat.truncated')]
    result.push(fact.length > length ? fact.slice(0, length) + '… ' + t('chat.truncated') : fact)
    remaining -= fact.length
  }
  return result
}

// Keep the unit next to each number so cited values can be verified without guessing a label's unit.
const percentLabel = /\s*[（(]%[）)]$/
const valueLabel = (label: string) => label.replace(percentLabel, '')
function withUnit(label: string, value: string) {
  return percentLabel.test(label) && value !== '—' ? value + '%' : value
}

export function strategyFacts(strategy: StrategyDefinition, t: Translate, row?: FactorRow) {
  const display = (value: unknown) => (typeof value === 'boolean' ? t('quant.' + value) : fmt(value, 4))
  const factor = (key: string) => {
    const label = t('quant.factors.' + key)
    return row ? valueLabel(label) + ' (' + withUnit(label, display(row.values[key])) + ')' : label
  }
  function describe(group: ConditionGroup): string {
    const parts = group.conditions.map((item) => {
      if ('logic' in item) return describe(item)
      const label = t('quant.factors.' + item.factor)
      const value =
        item.operand.type === 'factor'
          ? factor(item.operand.factor)
          : withUnit(label, display(item.operand.value))
      return [
        row || item.operand.type === 'factor' ? factor(item.factor) : valueLabel(label),
        t('quant.op.' + item.operator),
        value,
        item.operator === 'between' ? '– ' + withUnit(label, String(item.upper)) : '',
      ]
        .join(' ')
        .trim()
    })
    return parts.length ? '(' + parts.join(' ' + t('quant.' + group.logic) + ' ') + ')' : ''
  }
  return [
    [
      strategy.name,
      strategy.markets.join('/'),
      strategy.excludeSt !== false && t('quant.excludeSt'),
      strategy.sizeNeutral && t('quant.sizeNeutral'),
      t('quant.limit') + ' ' + strategy.limit,
    ]
      .filter(Boolean)
      .join(' · '),
    describe(strategy.conditions),
    strategy.weights.length
      ? strategy.weights
          .map((w) => [factor(w.factor), t('quant.' + w.direction), t('quant.weight'), w.weight].join(' '))
          .join(' · ')
      : [t('quant.sort'), factor(strategy.sort.factor), t('quant.' + strategy.sort.direction)].join(' '),
  ]
}

export function screenSnapshot(
  row: FactorRow,
  strategy: StrategyDefinition,
  t: Translate,
  key?: string,
): ChatAttachment {
  const facts = [
    [row.name, row.code, t('quant.score'), fmt(row.score)].join(' '),
    ...strategyFacts(strategy, t, row),
    ...(row.scoreDetails ?? []).map((d) =>
      [
        t('quant.factors.' + d.factor),
        fmt(d.value, 4),
        t('quant.scoreContribution'),
        fmt(d.contribution, 4),
      ].join(' '),
    ),
  ]
  return {
    tool: 'screen',
    stock: { name: row.name, code: row.code },
    asOf: row.date,
    facts: compact(facts, t),
    strategy: key,
  }
}

export const metricKeys = [
  'totalReturn',
  'annualReturn',
  'excessReturn',
  'maxDrawdown',
  'sharpe',
  'winRate',
  'profitRatio',
] as const
export const formatMetric = (key: string, value: number | null | undefined) =>
  fmt(value) + (value != null && !['sharpe', 'profitRatio'].includes(key) ? '%' : '')

export function comparisonDraft(runs: CompletedRun[], t: Translate) {
  const facts = runs.flatMap(({ id, params, result }) => [
    [
      '#' + id,
      params.strategy.name,
      params.variant,
      result.coverage.start + ' – ' + result.coverage.end,
      params.benchmark,
      t('quant.holdingDays') + ' ' + params.holdingDays,
      t('quant.rebalanceDays') + ' ' + params.rebalanceDays,
      t('study.gaps') + ' ' + result.missingDates.length,
    ]
      .filter(Boolean)
      .join(' · '),
    metricKeys.map((key) => t('quant.' + key) + ' ' + formatMetric(key, result.metrics[key])).join(' · '),
  ])
  const attachment: ChatAttachment = {
    tool: 'backtest',
    taskIds: runs.map((r) => r.id),
    asOf: runs
      .map((r) => r.result.coverage.end)
      .sort()
      .at(-1)!,
    facts: compact(facts, t),
  }
  return { question: t('study.comparePrompt'), attachment }
}

export function backtestSnapshot(
  detail: { id: number; params: BacktestParams; result: BacktestResult },
  t: Translate,
): ChatAttachment {
  const { params, result, id } = detail
  const { coverage, metrics, equity, missingDates } = result
  const window = drawdownWindow(equity, params.initialCash)
  const facts = [
    [coverage.start, '–', coverage.end, t('quant.benchmark'), params.benchmark].join(' '),
    metricKeys.map((key) => t('quant.' + key) + ' ' + formatMetric(key, metrics[key])).join(' · '),
    metrics.maxDrawdown > 0 && window
      ? [
          t('chat.drawdownWindow'),
          window.peakDate,
          window.troughDate,
          window.recovered ?? t('chat.unrecovered'),
        ].join(' · ')
      : '',
    ['holdingDays', 'rebalanceDays', 'maxPositions', 'commission', 'stampDuty', 'slippage']
      .map((key) => {
        const label = t('quant.' + key)
        return valueLabel(label) + ' ' + withUnit(label, String(params[key as keyof BacktestParams]))
      })
      .join(' · '),
    t('chat.snapshotCoverage') +
      ' ' +
      coverage.days +
      ' · ' +
      t('chat.partialDates') +
      ' ' +
      missingDates.length,
    ...diagnosticFacts(result, params.initialCash, t('study.language') === 'en'),
    ...strategyFacts(params.strategy, t),
  ]
  return { tool: 'backtest', asOf: coverage.end, facts: compact(facts, t), taskId: id }
}
