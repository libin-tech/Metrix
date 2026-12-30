import { z } from 'zod'
import {
  factorByKey,
  operators,
  type ConditionGroup,
  type FactorCondition,
  type FactorRow,
  type FactorValue,
  type StrategyDefinition,
} from '../../shared/quant.js'
import { requireValue } from '../core.js'
import { ticker } from '../market/fuyao.js'

const key = z.string().refine((value) => factorByKey.has(value), '未知因子')
const condition = z
  .object({
    factor: key,
    operator: z.enum(operators),
    operand: z.discriminatedUnion('type', [
      z.object({
        type: z.literal('value'),
        value: z.union([z.number().finite(), z.string().max(200), z.boolean()]),
      }),
      z.object({ type: z.literal('factor'), factor: key }),
    ]),
    upper: z.number().finite().optional(),
  })
  .superRefine((value, ctx) => {
    const details = factorByKey.get(value.factor)
    if (!details) return
    const expected = details.kind === 'text' ? 'string' : details.kind
    const operand = value.operand
    const validType =
      operand.type === 'factor'
        ? factorByKey.get(operand.factor)?.kind === details.kind
        : typeof operand.value === expected
    if (!validType) ctx.addIssue({ code: 'custom', message: '因子类型不匹配' })
    if (
      value.operator === 'between' &&
      (details.kind !== 'number' ||
        operand.type !== 'value' ||
        value.upper == null ||
        typeof operand.value !== 'number' ||
        value.upper < operand.value)
    )
      ctx.addIssue({ code: 'custom', message: '区间范围无效' })
    if (value.operator === 'contains' && details.kind !== 'text')
      ctx.addIssue({ code: 'custom', message: '只支持文本包含条件' })
    if (!['eq', 'ne', 'contains'].includes(value.operator) && details.kind !== 'number')
      ctx.addIssue({ code: 'custom', message: '比较方式不适用' })
  })
const group: z.ZodType<ConditionGroup> = z.lazy(() =>
  z.object({ logic: z.enum(['and', 'or']), conditions: z.array(z.union([condition, group])).max(50) }),
)
export const strategySchema = z
  .object({
    name: z.string().trim().max(120),
    description: z.string().trim().max(2000).default(''),
    conditions: group,
    weights: z
      .array(
        z.object({
          factor: key.refine((value) => factorByKey.get(value)?.kind === 'number'),
          weight: z.number().positive().max(100),
          direction: z.enum(['asc', 'desc']),
        }),
      )
      .max(20),
    sizeNeutral: z.boolean().optional(),
    excludeSt: z.boolean().default(true),
    sort: z.object({ factor: key, direction: z.enum(['asc', 'desc']) }),
    limit: z.number().int().min(1).max(1000),
    markets: z.array(z.enum(['SH', 'SZ', 'BJ'])).max(3),
    codes: z.array(ticker).max(10000),
    mode: z.enum(['daily', 'tail']),
  })
  .superRefine((value, ctx) => {
    let count = 0
    function check(node: ConditionGroup, depth: number): boolean {
      count += node.conditions.length
      if (depth > 5 || count > 100) return false
      return node.conditions.every((child) => !('logic' in child) || check(child, depth + 1))
    }
    if (!check(value.conditions, 1)) ctx.addIssue({ code: 'custom', message: '条件组过多' })
    if (
      value.mode === 'daily' &&
      requiredFactors(value).some((item) => factorByKey.get(item)?.category === 'intraday')
    )
      ctx.addIssue({ code: 'custom', message: '盘中因子需要分钟级策略' })
  })

const comparisons: Record<string, (left: FactorValue, right: FactorValue, upper?: number) => boolean> = {
  eq: (a, b) => a === b,
  ne: (a, b) => a !== b,
  gte: (a, b) => Number(a) >= Number(b),
  lte: (a, b) => Number(a) <= Number(b),
  gt: (a, b) => Number(a) > Number(b),
  lt: (a, b) => Number(a) < Number(b),
  between: (a, b, upper) => Number(a) >= Number(b) && Number(a) <= Number(upper),
  contains: (a, b) => String(a).toLowerCase().includes(String(b).toLowerCase()),
}
function matchesCondition(row: FactorRow, rule: FactorCondition) {
  const left = row.values[rule.factor]
  const right = rule.operand.type === 'factor' ? row.values[rule.operand.factor] : rule.operand.value
  return left != null && right != null && comparisons[rule.operator](left, right, rule.upper)
}
export function matches(row: FactorRow, rules: ConditionGroup): boolean {
  const evaluate = (rule: FactorCondition | ConditionGroup) =>
    'logic' in rule ? matches(row, rule) : matchesCondition(row, rule)
  return rules.logic === 'and' ? rules.conditions.every(evaluate) : rules.conditions.some(evaluate)
}
// In the first screening pass, an unavailable operand cannot rule out a candidate.
export function mayMatch(row: FactorRow, rules: ConditionGroup): boolean {
  const evaluate = (rule: FactorCondition | ConditionGroup): boolean => {
    if ('logic' in rule) return mayMatch(row, rule)
    const left = row.values[rule.factor],
      right = rule.operand.type === 'factor' ? row.values[rule.operand.factor] : rule.operand.value
    return left == null || right == null || matchesCondition(row, rule)
  }
  return rules.logic === 'and' ? rules.conditions.every(evaluate) : rules.conditions.some(evaluate)
}
export function inUniverse(row: FactorRow, strategy: StrategyDefinition) {
  return (
    (!strategy.markets.length || strategy.markets.includes(row.code.slice(-2))) &&
    (!strategy.codes.length || strategy.codes.includes(row.code))
  )
}
export function allowsRiskStatus(row: FactorRow, strategy: StrategyDefinition) {
  return strategy.excludeSt === false || row.values.isSt === false
}
function order(left: FactorValue | undefined, right: FactorValue | undefined, direction: 'asc' | 'desc') {
  if (left == null || right == null) return Number(left == null) - Number(right == null)
  const cmp =
    typeof left === 'number' && typeof right === 'number'
      ? left - right
      : String(left).localeCompare(String(right))
  return direction === 'asc' ? cmp : -cmp
}
export function select(rows: FactorRow[], strategy: StrategyDefinition) {
  const includeDetails = strategy.mode === 'daily' && strategy.weights.length > 0
  let eligible: FactorRow[] = rows
    .filter((row) => inUniverse(row, strategy) && allowsRiskStatus(row, strategy) && matches(row, strategy.conditions))
    .map((row) => ({ ...row, score: null, scoreDetails: includeDetails ? [] : undefined }))
  if (strategy.weights.length) {
    eligible = eligible.filter((row) =>
      strategy.weights.every((weight) => typeof row.values[weight.factor] === 'number'),
    )
    const scorePopulation = (population: FactorRow[]) => {
      const totalWeight = strategy.weights.reduce((sum, item) => sum + item.weight, 0)
      for (const weight of strategy.weights) {
        const weightPercent = (weight.weight * 100) / totalWeight
        const values = population.map((row) => Number(row.values[weight.factor])).sort((a, b) => a - b)
        const ranks = new Map<number, number>()
        for (let index = 0; index < values.length;) {
          let next = index + 1
          while (next < values.length && values[next] === values[index]) next++
          ranks.set(
            values[index],
            values.length === 1 ? 100 : ((index + next - 1) / (2 * (values.length - 1))) * 100,
          )
          index = next
        }
        for (const row of population) {
          const value = Number(row.values[weight.factor])
          const rank = ranks.get(value)!
          const score = population.length === 1 || weight.direction === 'desc' ? rank : 100 - rank
          const contribution = (score * weight.weight) / totalWeight
          row.score = (row.score ?? 0) + contribution
          row.scoreDetails?.push({
            factor: weight.factor,
            value,
            direction: weight.direction,
            score,
            weightPercent,
            contribution,
          })
        }
      }
    }
    if (strategy.sizeNeutral) {
      eligible = eligible.filter((row) => typeof row.values.marketCap === 'number' && row.values.marketCap > 0)
      const bands = [[], [], []] as FactorRow[][]
      for (const row of eligible) {
        const cap = Number(row.values.marketCap)
        bands[cap<200 ? 0 : cap<=1000 ? 1 : 2].push(row)
      }
      bands.forEach(scorePopulation)
    } else scorePopulation(eligible)
  }
  eligible.sort(
    (a, b) =>
      order(a.score, b.score, 'desc') ||
      order(a.values[strategy.sort.factor], b.values[strategy.sort.factor], strategy.sort.direction) ||
      a.code.localeCompare(b.code),
  )
  return eligible.map((row) => ({
    ...row,
    score: row.score == null ? null : Math.round(row.score * 100) / 100,
  }))
}
export function requiredFactors(strategy: StrategyDefinition) {
  const keys = new Set([strategy.sort.factor, ...strategy.weights.map((weight) => weight.factor)])
  if (strategy.sizeNeutral && strategy.weights.length) keys.add('marketCap')
  if (strategy.excludeSt !== false) keys.add('isSt')
  function visit(group: ConditionGroup) {
    for (const rule of group.conditions) {
      if ('logic' in rule) visit(rule)
      else {
        keys.add(rule.factor)
        if (rule.operand.type === 'factor') keys.add(rule.operand.factor)
      }
    }
  }
  visit(strategy.conditions)
  return [...keys]
}
export function completeRows(rows: FactorRow[], strategy: StrategyDefinition) {
  const keys = requiredFactors(strategy)
  const universe = rows.filter((row) => inUniverse(row, strategy))
  const missing: Record<string,number> = {}
  let evaluated = 0
  for (const row of universe) {
    const gaps = keys.filter(key => row.values[key] == null)
    if (!gaps.length) evaluated++
    for (const key of gaps) missing[key] = (missing[key] ?? 0) + 1
  }
  return {universe:universe.length,evaluated,missing}
}
export function checkName(name: string) {
  requireValue(name.trim(), '请输入策略名称')
}
