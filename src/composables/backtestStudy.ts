import type { BacktestParams, BacktestResult, ConditionGroup, FactorCondition } from '../../shared/quant.ts'
import type { ChatStudy } from '../../shared/chat.ts'
export type CompletedRun = {
  id: number
  params: BacktestParams & { variant?: string }
  result: BacktestResult
}
export function comparisonSeries(rows: CompletedRun[], label: (row: CompletedRun) => string) {
  const dates = [...new Set(rows.flatMap((r) => r.result.equity.map((p) => p.date)))].sort()
  return {
    xAxis: { type: 'category', data: dates },
    yAxis: { type: 'value', axisLabel: { formatter: '{value}%' } },
    series: rows.map((r) => ({
      name: label(r),
      type: 'line',
      showSymbol: false,
      data: r.result.equity.map((p) => [
        p.date,
        Math.round((p.value / r.params.initialCash - 1) * 10000) / 100,
      ]),
    })),
  }
}
export function thresholds(
  group: ConditionGroup,
): { rule: FactorCondition; field: 'lower' | 'upper'; value: number }[] {
  return group.conditions.flatMap((rule) => {
    if ('logic' in rule) return thresholds(rule)
    if (rule.operand.type !== 'value' || typeof rule.operand.value !== 'number') return []
    const values: ReturnType<typeof thresholds> = [{ rule, field: 'lower', value: rule.operand.value }]
    if (rule.operator === 'between' && rule.upper != null)
      values.push({ rule, field: 'upper', value: rule.upper })
    return values
  })
}
export type Variant = { params: BacktestParams; label: string }
export function variants(
  base: BacktestParams,
  kind: ChatStudy['kind'],
  text: string,
  index: number,
  split: string,
): Variant[] {
  const copy = (): BacktestParams => JSON.parse(JSON.stringify(base))
  if (kind === 'review') return [{ params: copy(), label: base.strategy.name }]
  if (kind === 'split') {
    if (!split || split <= base.start || split >= base.end || !Number.isFinite(Date.parse(split))) return []
    const end = new Date(Date.parse(split) - 86400000).toISOString().slice(0, 10)
    if (end <= base.start) return []
    return [
      { params: { ...copy(), end }, label: 'inSample' },
      { params: { ...copy(), start: split }, label: 'outSample' },
    ]
  }
  const values = text.trim().split(/[,，、\s]+/)
  if (
    values.length < 2 ||
    values.length > 5 ||
    values.some((v) => !/^[-+]?\d+(\.\d+)?$/.test(v) || !Number.isFinite(Number(v))) ||
    new Set(values.map(Number)).size !== values.length
  )
    return []
  const rows: Variant[] = []
  for (const val of values) {
    const n = Number(val),
      params = copy()
    if (kind === 'threshold') {
      const target = thresholds(params.strategy.conditions)[index]
      if (!target || target.rule.operand.type !== 'value') return []
      const { rule, field } = target
      if (field === 'upper') rule.upper = n
      else rule.operand = { type: 'value', value: n }
      if (
        rule.operator === 'between' &&
        rule.operand.type === 'value' &&
        Number(rule.operand.value) > rule.upper!
      )
        return []
    } else params[kind] = n
    if (
      [params.holdingDays, params.rebalanceDays].some((n) => !Number.isInteger(n) || n < 1 || n > 252) ||
      params.rebalanceDays > params.holdingDays
    )
      return []
    rows.push({ params, label: val })
  }
  return rows
}
