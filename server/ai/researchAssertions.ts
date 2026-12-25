import type { Citation } from '../../shared/researchBrief.js'
import { offsetFinancialPeriod } from '../../shared/financialPeriods.js'
import { requireValue } from '../core.js'

export function comparable(items: Citation[], scope: string, subject: string) {
  const rows = items.filter((e) => e.source === scope).sort((a, b) => b.date.localeCompare(a.date))
  const reference = items
    .filter((e) => e.source === 'cumulative')
    .map((e) => e.date)
    .sort()
    .at(-1)
  const now = reference ? rows.find((e) => e.date === reference) : rows[0]
  const sequential =
    scope === 'quarter' &&
    (!/同比|上年同|去年同|YoY|累计|年初至今|YTD/i.test(subject) || /同比(?:增速|增幅|增长率)/.test(subject))
  const prior = now && rows.find((e) => e.date === offsetFinancialPeriod(now.date, sequential ? -1 : -4))
  return { now, prior }
}

type Assertion = {
  scope: string
  key: string
  subject: string
  predicate: string
  negated: boolean
  comparison: boolean
}
export function assertFinancial(
  items: Citation[],
  refs: Set<string>,
  claim: Assertion,
  check: (now: number, previous: number) => boolean,
  message: string,
) {
  const { scope, key, subject, negated, comparison } = claim
  const { now, prior } = comparable(items, scope, subject)
  const value = now?.values?.[key],
    previous = prior?.values?.[key]
  const valid =
    now &&
    value != null &&
    Number.isFinite(value) &&
    (!comparison || Number.isFinite(previous)) &&
    check(value, previous ?? NaN) !== negated
  requireValue(valid, message + ' ' + scope + ' ' + key + ' ' + claim.predicate, 502)
  refs.add(now.id)
  if (comparison && prior) refs.add(prior.id)
}

export function canonicalTerms(text: string) {
  return text
    .replace(/经营(?:活动产生的)?(?:现金流净额|现金净额|净额)/g, '经营现金流')
    .replace(/销售商品[、，,]?提供劳务收到的现金/g, '销售收现')
}

const periodNames: Record<string, string> = { 累计: 'cumulative', 滚动: 'ttm', 单季: 'quarter' }
const flowNames: Record<string, string> = { 经营现金流: 'cashFlow', 简化自由现金流: 'freeCash' }

// Only separate a bundled reversal if all end signs match and exactly one series changed sign.
export function splitReversals(text: string, items: Citation[]) {
  return text.replace(
    /(累计|单季|滚动)(?:及|与|和|、)?(滚动|单季|累计)?经营(?:现金流(?:净额)?|现金净额|净额)(?:(?:及|与|和|、)((?:简化)?自由现金流))?(?:均)?转([正负])/g,
    (original, first: string, second: string, free: string, sign: string, offset: number) => {
      const before =
        text
          .slice(0, offset)
          .split(/[。！？；]/)
          .at(-1) ?? ''
      if (
        Boolean(second) === Boolean(free) ||
        /若|未|不|非$|假设|能否|预计|未来|是否|有望|可能|下期|上期|上年|上季|需验证|待验证/.test(before)
      )
        return original
      const terms = [
        [first, '经营现金流'],
        [second || first, free ? '简化自由现金流' : '经营现金流'],
      ]
      const direction = sign === '正' ? 1 : -1
      const parts = terms.map(([period, label]) => {
        const { now, prior } = comparable(items, periodNames[period], original)
        const key = flowNames[label],
          a = now?.values?.[key],
          b = prior?.values?.[key]
        if (a == null || b == null || a * direction <= 0 || !b) return
        return { flipped: b * direction < 0, label: period + label }
      })
      const [a, b] = parts
      if (!a || !b || a.flipped === b.flipped) return original
      return [a, b].map((x) => x.label + (x.flipped ? '转' : '仍为') + sign).join('，')
    },
  )
}
