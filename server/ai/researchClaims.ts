import { valuationBand } from '../../shared/researchEvidence.js'
import type { Citation } from '../../shared/researchBrief.js'
import type { Values } from '../../shared/financialDiagnosis.js'
import { comparable, assertFinancial, canonicalTerms } from './researchAssertions.js'
import { requireValue } from '../core.js'

const methods: Record<string, [string, string, RegExp]> = {
  PE: [
    '市盈率情景采用营收增速、归母净利率和市盈率倍数。',
    'P/E scenarios use sales growth, the parent profit margin and the earnings multiple.',
    /净资产(?!收益率)|账面价值|市净率|市销率|book value|\bP\/?[BS]\b/i,
  ],
  PB: [
    '市净率情景以净资产增速和估值倍数为假设。需结合内生资本积累和净资产收益率变化检验假设。',
    'P/B scenarios vary book value growth and the multiple. Check capital accumulation and changes in ROE.',
    /市盈率|市销率|净利率|(?:盈利|利润|营收|收入)(?:增长|增速|下滑|上升|持平|改善|下降)|(?:earnings|profit|sales|revenue) (?:growth|margin)|\bP\/?[ES]\b/i,
  ],
  PS: [
    '市销率情景采用营收增速和市销率倍数。',
    'P/S scenarios use sales growth and the sales multiple.',
    /净资产(?!收益率)|账面价值|市净率|市盈率|净利率|利润率|book value|profit margin|\bP\/?[EB]\b/i,
  ],
}
export function scenarioRule(method?: string, locale = 'zh-CN') {
  return method && methods[method]?.[locale === 'en' ? 1 : 0]
}
export function wrongScenario(text: string, method: string) {
  return methods[method]?.[2].test(text)
}

type Check = (now: number, prior: number | null | undefined) => boolean
const states: [RegExp, Check][] = [
  [/扭亏|转盈|转正|回正|turned positive/i, (a, b) => a > 0 && b != null && b < 0],
  [/转亏|转负|turned negative/i, (a, b) => a < 0 && b != null && b > 0],
  [/亏损.{0,4}(扩大|加剧|加深)|增亏|loss(?:es)? widened/i, (a, b) => b != null && b < 0 && a < b],
  [/亏损.{0,4}(收窄|缩小|减少)|减亏|loss(?:es)? narrowed/i, (a, b) => b != null && a < 0 && a > b],
  [/放缓|减速|slowed/i, (a, b) => b != null && a >= 0 && a < b],
  [/加快|提速|加速|accelerated/i, (a, b) => b != null && a > 0 && a > b],
  [/为负|净流出|录得亏损|negative/i, (a) => a < 0],
  [/为正|净流入|positive/i, (a) => a > 0],
]
const fields: [RegExp, string[]][] = [
  [/营收(?:与|及|和|、)归母(?:净)?利润/, ['revenue', 'profit']],
  [/营收(?:与|及|和|、)(?:净)?利润/, ['revenue', 'profit', 'netProfit']],
  [
    /经营(?:活动)?(?:现金流(?:净额)?)?(?:与|及|和|、)(?:单季|累计|滚动)?(?:简化)?自由现金流/,
    ['cashFlow', 'freeCash'],
  ],
  [/其余因素|其他因素|残差|residual/i, ['otherProfitChange']],
  [/合并ROE|ROE|净资产收益率|净资产回报率/i, ['roe']],
  [/净利率|net margin/i, ['netMargin']],
  [/毛利率|gross margin/i, ['grossMargin']],
  [/自由现金流|\bFCF\b|free cash flow/i, ['freeCash']],
  [
    /经营(?:活动)?(?:产生的)?(?:性)?(?:现金流|净现金)|经营性净流量|经营净现金流|经营现金净额|operating cash flow|\bOCF\b/i,
    ['cashFlow'],
  ],
  [/非经常性损益(?:项)?对/, ['profit']],
  [/扣非(?:归母)?(?:净)?(?:利润)?|adjusted profit/i, ['adjustedProfit']],
  [/归母(?:净)?(?:利润)?|parent profit/i, ['profit']],
  [/合并净利润|consolidated net profit/i, ['netProfit']],
  [/净利润|利润(?!率)|盈利|扭亏|由盈转亏|亏损|earnings|profit|loss(?:es)?/i, ['profit', 'netProfit']],
  [/营收|营业收入|revenue|sales/i, ['revenue']],
]
const scopes: [RegExp, string][] = [
  [/单季|本季度|环比|quarter|\bQoQ\b/i, 'quarter'],
  [/滚动|TTM/i, 'ttm'],
  [/累计|年初至今|YTD/i, 'cumulative'],
]
const growth: Record<string, string> = {
  profit: 'profitGrowth',
  netProfit: 'netProfitGrowth',
  adjustedProfit: 'adjustedGrowth',
  cashFlow: 'cashFlowGrowth',
  revenue: 'revenueGrowth',
}
const predicate =
  /(?:由[正负盈亏]转[正负盈亏]|扭亏(?:为盈)?|(?<!周)转正|回正|(?<!周)转负|转亏|转盈|(?:持续亏损|仍然?亏损|连续亏损|继续亏损)|(?:仍然?|持续|继续|连续|依然)?(?:为正|为负|净流出|净流入|录得亏损)|亏损(?:幅度|同比|环比|进一步|明显|显著|大幅|有所)?(?:收窄|减少|扩大|加深|加剧|缩小)|增亏|减亏|(?:增长|增速|增幅)(?:明显|有所|持续|同比|环比|进一步)?(?:放缓|减速|加速|加快|提速)|turned (?:positive|negative)|remains? (?:positive|negative)|growth (?:slowed|accelerated)|loss(?:es)? (?:widened|narrowed))/gi
function subjectFields(subject: string, claim: string) {
  const context = subject.slice(0, -claim.length)
  const candidates = fields.flatMap(([re, keys]) => {
    const last = [...context.matchAll(new RegExp(re.source, re.flags + 'g'))].at(-1)
    return last ? [{ keys, end: last.index + last[0].length }] : []
  })
  return candidates.sort((a, b) => b.end - a.end)[0]?.keys ?? fields.find(([re]) => re.test(claim))?.[1]
}
const effects: [RegExp, string][] = [
  [/净利率/, 'marginEffect'],
  [/周转/, 'turnoverEffect'],
  [/杠杆|权益乘数/, 'leverageEffect'],
]
function checkEffects(clause: string, items: Citation[], refs: Set<string>) {
  return clause.replace(
    /((?:净利率|周转(?:率)?|(?:财务)?杠杆|权益乘数)(?:(?:与|及|、|和)(?:净利率|周转(?:率)?|杠杆|权益乘数))*)(?:因素)?(?:贡献(?:为|呈)?([正负])|(?:有|为)?([正负])贡献)/g,
    (_, names: string, first: string, last: string) => {
      const source = scopes.find(([re]) => re.test(clause))?.[1] ?? 'cumulative'
      const row = items.find((e) => e.source === source)
      const sign = (first || last) === '正' ? 1 : -1
      requireValue(
        row && effects.filter(([re]) => re.test(names)).every(([, key]) => (row.values?.[key] ?? 0) * sign > 0),
        '杜邦贡献方向与分解数值不符，请区分贡献和指标本身',
        502,
      )
      refs.add(row.id)
      return ''
    },
  )
}
const valuationNames: [RegExp, string][] = [
  [/市盈率|\bP\/?E\b/i, 'peTtm'],
  [/市净率|\bP\/?B\b/i, 'pb'],
  [/市现率|\bP\/?CF\b/i, 'pcf'],
  [/市销率|\bP\/?S\b/i, 'ps'],
]
function checkValuation(clause: string, items: Citation[], refs: Set<string>) {
  const bands: Record<string, string> = { 高: 'high', 低: 'low', 中: 'middle', mid: 'middle' }
  let start = 0
  for (const m of clause.matchAll(
    /(?<!中)([高中低])(?:等|位|段|历史)?分位|分位(?:处于|位于|偏|很|极|为|较)?([高中低])|\b(high|low|middle|mid)\s+(?:historical\s+)?percentile/gi,
  )) {
    const subject = clause.slice(start, m.index)
    start = m.index + m[0].length
    if (/同行|同业|行业分位|peer|sector/i.test(subject) || /(?:并非|不是|不在|非|not)\s*$/i.test(subject))
      continue
    const value = (m[1] || m[2] || m[3]).toLowerCase()
    for (const [pattern, key] of valuationNames) {
      if (!pattern.test(subject)) continue
      const row = items.find((e) => e.source === 'valuation' && e.id === key)
      requireValue(
        row && valuationBand(row) === (bands[value] ?? value),
        '历史分位与系统分档不符，请逐项核对 ' + key + ' 的 percentileBand',
        502,
      )
      refs.add(row.id)
    }
  }
}
const changes: [RegExp, string, string][] = [
  [/经营现金流/, 'cashFlow', 'cashRatio'],
  [/(?:简化)?自由现金流/, 'freeCash', 'freeRate'],
  [/(?:研发费用|研发投入|R&D (?:expenses?|spending))/i, 'researchFee', 'rdRate'],
  [/(?:资本开支|资本支出|购建支出|capex)/i, 'capitalExpenditure', 'capexRate'],
  [/(?:销售收现|销售商品提供劳务收到的现金|cash from sales)/i, 'cashSales', 'salesCashRatio'],
]
const directionClaims = changes.map(([name, amount, ratio]) => ({
  amount,
  ratio,
  pattern: new RegExp(
    name.source +
      '(率|比|强度|占比| ratio| intensity)?(?:金额|总额)?(?:同比|环比|仍|实际|明显|有所|继续|同步|大幅|显著| )*(并未|未见|未|没有|并非|不再|did not )?(?:明显|出现|有所|继续|发生| )*(下降|减少|下滑|削减|缩减|收缩|回落|走弱|上升|增加|增长|扩大|提升|改善|走强|持平|rose|fell|declined|increased)',
    'gi',
  ),
}))
export function clarifyFlowReversal(text: string, items: Citation[]) {
  return text.replace(
    /(单季|累计|滚动)((?:归母|扣非|盈利|利润|营收|毛利率)(?:增长|减亏|改善|回升|转正|下滑|下降|承压)、|同比|环比)?现金流(转正|回正|转负)/g,
    (original, period: string, qualifier: string, claim: string, offset: number) => {
      const prefix =
        text
          .slice(0, offset)
          .split(/[。！？；，,]/)
          .at(-1) ?? ''
      if (/若|假设|预计|可能|能否|是否|未来|有望|下期|上期|上季|上年同期/.test(prefix)) return original
      const source = scopes.find(([pattern]) => pattern.test(period))![1]
      const { now, prior } = comparable(items, source, original)
      const sign = claim === '转负' ? -1 : 1
      const agree = ['cashFlow', 'freeCash'].every(
        (key) => (now?.values?.[key] ?? 0) * sign > 0 && (prior?.values?.[key] ?? 0) * sign < 0,
      )
      requireValue(agree, '现金流方向缺少同口径依据，请明确经营或简化自由现金流', 502)
      return (
        period +
        (qualifier?.endsWith('、') ? qualifier + period : (qualifier ?? '')) +
        '经营现金流与简化自由现金流均' +
        claim
      )
    },
  )
}
function checkDirections(clause: string, items: Citation[], refs: Set<string>) {
  if (/未来|下期|假设|计划|预算|若|上调|下调/.test(clause)) return
  for (const { pattern, amount, ratio } of directionClaims) {
    for (const m of clause.matchAll(pattern)) {
      const subject = clause.slice(0, m.index + m[0].length)
      const specified = scopes.filter(([re]) => re.test(subject)).map(([, source]) => source)
      const flow = amount === 'cashFlow' || amount === 'freeCash'
      if (flow && (!specified.length || m[1])) continue
      requireValue(!/累计.*环比/.test(subject), '累计环比不可跨财季直接比较，请使用单季口径', 502)
      const key = m[1] ? ratio : amount
      const prefix = /(?:而非|并非|不是|并不意味着|不代表|rather than|not)\s*$/i.test(clause.slice(0, m.index))
      const negate = prefix !== Boolean(m[2])
      const rising = /上升|增长|增加|扩大|提升|改善|走强|rose|increased/i.test(m[3])
      const direction = m[3] === '持平' ? 0 : rising ? 1 : -1
      for (const scope of specified.length ? specified : ['cumulative'])
        assertFinancial(
          items,
          refs,
          { scope, key, subject, predicate: m[3], negated: negate, comparison: true },
          (a, b) => Math.sign(a - b) === direction,
          flow
            ? '现金流金额变化缺乏同口径依据'
            : '支出或销售收现方向缺乏同口径依据，请区分金额、比率及否定表述',
        )
    }
  }
}
function checkNonRecurring(clause: string, items: Citation[], refs: Set<string>) {
  const contribution =
    /非经常性损益(?:项)?对(?:归母(?:净)?利润(?:变动|增长)?|亏损收窄|减亏)(?:形成|产生|带来|作出|有)?([正负])向?贡献/.exec(
      clause,
    )
  if (!contribution) return
  const scope = scopes.find(([re]) => re.test(clause))?.[1] ?? 'cumulative'
  const { now, prior } = comparable(items, scope, clause)
  const net = (v?: Values) =>
    v?.profit != null && v.adjustedProfit != null ? v.profit - v.adjustedProfit : NaN
  const effect = net(now?.values) - net(prior?.values)
  requireValue(
    now && prior && Math.sign(effect) === (contribution[1] === '正' ? 1 : -1),
    '非经常性损益贡献与归母和扣非利润差额的同口径变动不符',
    502,
  )
  refs.add(now.id)
  refs.add(prior.id)
}
function normalizeFlows(clause: string) {
  return clause.replace(
    /(?:由|从)(上年同期|去年同期|上年同季|上季|上期)?的?(净流入|净流出|为?[正负])(?:转为|转至|变为|转成|转)(?:本期|本季|当期)?的?(净流入|净流出|为?[正负])/g,
    (_, period: string, before: string, after: string) => {
      const comparison = /上年|去年/.test(period) ? '同比' : period === '上季' ? '环比' : ''
      const sign = (value: string) => (/入|正/.test(value) ? '正' : '负')
      return comparison + (sign(before) === sign(after) ? '仍为' : '转') + sign(after)
    },
  )
}
function checkClause(clause: string, items: Citation[], refs: Set<string>) {
  if (
    /(?:触发条件|验证条件|可转观察|可上调|可下调|则上调|则下调|上调条件|下调条件|到期报告期|下一报告期|下季若|或将)|^(?:若|如果|如能|倘若|待|需验证|关注是否|一旦|if |should )|能否|是否|有望|预计|可能|可望/i.test(
      clause,
    )
  )
    return
  requireValue(
    !/(?:经营现金流|经营活动现金流)(?:同比|环比)?(?:转负|减少|下降|走弱|收缩|恶化)(?:主要)?(?:源于|因|来自|系|由)[^，。；]{0,16}(?:资本开支|购建支出|资本支出)/.test(
      clause,
    ),
    '购建支出影响简化自由现金流，不能直接归因到经营现金流口径',
    502,
  )
  checkDirections(clause, items, refs)
  checkValuation(clause, items, refs)
  checkNonRecurring(clause, items, refs)
  clause = clause.replace(
    /(?:需|有待|依赖)(?:后续|未来|下期|下一期)?(?:累计|单季|滚动)(?:经营现金(?:流净额|流|净额)|(?:简化)?自由现金流)(?:回正|转正)(?:验证|支撑|确认|佐证)/g,
    '',
  )
  clause = normalizeFlows(clause)
  clause = checkEffects(clause, items, refs)
  let start = 0
  for (const match of clause.matchAll(predicate)) {
    const claim = match[0],
      subject = clause.slice(start, match.index + claim.length)
    start = match.index + claim.length
    if (/汇兑(?:损益)?(?:由盈)?转亏/.test(subject)) {
      const source = items.find(
        (e) =>
          e.source === 'filingExcerpt' &&
          e.id.startsWith('current-') &&
          /汇兑(?:损益)?由盈转亏/.test(e.detail ?? ''),
      )
      requireValue(source, '汇兑损益转亏缺少当期报告原文依据', 502)
      refs.add(source.id)
      continue
    }
    const segments = items.filter(
      (e) => e.source === 'businessComposition' && e.detail && subject.includes(e.detail),
    )
    if (segments.length && /毛利率/.test(subject)) {
      const check = states.find(([re]) => re.test(claim))?.[1]
      for (const segment of segments) {
        const value = segment.values?.grossMargin
        requireValue(value != null && check?.(value, null), '分部毛利率方向与对应披露口径不符', 502)
        refs.add(segment.id)
      }
      continue
    }
    const keys = subjectFields(subject, claim)
    if (!keys && !/现金流/.test(subject)) continue
    requireValue(keys, '现金流口径不明，请明确经营或简化自由现金流', 502)
    const specified = scopes.filter(([re]) => re.test(subject)).map(([, s]) => s)
    requireValue(
      !(/累计/.test(subject) && /环比/.test(subject)),
      '累计环比不可跨财季直接比较，请使用单季口径',
      502,
    )
    const flow = keys.some((k) => k === 'freeCash' || k === 'cashFlow')
    requireValue(!flow || specified.length, '现金流口径不明，请写清累计、单季或滚动期间', 502)
    const rate = /增速|增幅|增长率|增长.{0,4}(?:放缓|加速|加快|提速)|growth/i.test(subject)
    const ongoing = /持续|仍|继续|连续|依然|remain/i.test(claim) && !/增速|增长|增幅/.test(claim)
    const check = states.find(([re]) => re.test(claim))?.[1]
    for (const scope of specified.length ? specified : ['cumulative']) {
      const negated = /(?:未能|尚未|并未|没有|并非|未|did not |not )(?:出现|实现)?$/i.test(
        subject.slice(0, -claim.length),
      )
      const comparison = ongoing || !/^(?:为正|为负|净流入|净流出|录得亏损|positive|negative)$/i.test(claim)
      for (const field of keys) {
        const key = rate ? growth[field] : field
        const sign = /为负|流出|亏损|negative/i.test(claim) ? -1 : 1
        requireValue(key && (ongoing || check), '缺少可验证的指标口径', 502)
        assertFinancial(
          items,
          refs,
          { scope, key, subject, predicate: claim, negated, comparison },
          (a, b) => (ongoing ? a * sign > 0 && b * sign > 0 : !!check?.(a, b)),
          '财务方向缺少同口径依据，请核对本期与可比期',
        )
      }
    }
  }
}

const bridges: [string, RegExp, [string, number, RegExp][]][] = [
  [
    'freeCashChange',
    /自由现金流|FCF|free cash flow/i,
    [
      ['cashFlowChange', 1, /经营|OCF|operating cash/i],
      ['capexChange', -1, /购建|资本开支|资本支出|capex/i],
    ],
  ],
  [
    'profitChange',
    /归母(?:净)?利(?:润)?|parent profit/i,
    [
      ['grossProfitChange', 1, /毛利|gross profit/i],
      ['otherProfitChange', 1, /其他因素|其余因素|残差|residual/i],
    ],
  ],
  [
    'roeChange',
    /ROE|净资产收益率|净资产回报/i,
    [
      ['marginEffect', 1, /净利率|margin/i],
      ['turnoverEffect', 1, /周转|turnover/i],
      ['leverageEffect', 1, /杠杆|权益乘数|leverage/i],
    ],
  ],
]
export function contributions(values: Values) {
  return bridges.flatMap(([metric, , parts]) => {
    const change = values[metric]
    if (change == null || parts.some(([key]) => values[key] == null)) return []
    const ranked = parts
      .map(([key, sign]) => ({ key, impact: values[key]! * sign }))
      .sort((a, b) => Math.abs(b.impact) - Math.abs(a.impact))
    return [{ metric, change, ranked }]
  })
}
function checkAttribution(sentence: string, items: Citation[], refs: Set<string>) {
  const driver =
    /主要(?:受|因|源于|由|来自|系|是|归因于|取决于)|主因|最大拖累|首要因素|主导|主驱动|primarily|mainly|chiefly|main driver/i.exec(
      sentence,
    )
  if (!driver || /若|假设|可能|需验证|是否/.test(sentence)) return
  const left = sentence.slice(0, driver.index).split(/[，,]/).filter(Boolean).at(-1) ?? ''
  const right = sentence.slice(driver.index + driver[0].length).split(/[，,]/)[0]
  const subject = driver[0] === '主导' ? right : left
  const claim = driver[0] === '主导' ? left : right
  const bridge = bridges.find(([, re]) => re.test(subject))
  if (!bridge) return
  const scope = scopes.find(([re]) => re.test(subject))?.[1] ?? 'cumulative'
  const row = items.find((e) => e.source === scope)
  const part = bridge[2]
    .filter(([, , re]) => re.test(claim))
    .sort((a, b) => claim.search(a[2]) - claim.search(b[2]))[0]
  if (!part) return
  const result = contributions(row?.values ?? {}).find((x) => x.metric === bridge[0])
  const delta = row?.values?.[part[0]]
  const direction = claim.split(/超过|且|及|与|和/)[0]
  const falling = /下降|减少|下滑|缩减|回落|declin|drop/i.test(direction)
  const rising = /增加|上升|增长|扩大|攀升|上行|increas|rose/i.test(direction)
  const signValid = delta != null && (!falling || delta < 0) && (!rising || delta > 0)
  const leaders = result?.ranked.filter((x) => x.impact * result.change > 0) ?? []
  requireValue(
    row &&
      signValid &&
      leaders[0]?.key === part[0] &&
      Math.abs(leaders[0].impact) !== Math.abs(leaders[1]?.impact),
    '主要驱动与同口径实际贡献不符，请只说明分解项，交由系统排序',
    502,
  )
  refs.add(row.id)
}
export function verifyClaims(text: string, items: Citation[]) {
  const method = items.find((e) => e.source === 'scenarioInput')?.detail
  const refs = new Set<string>()
  for (const sentence of canonicalTerms(text).split(/[。！？.!?\n；;]/)) {
    if (method && /情景|假设|测算|隐含增速|scenario|assum|model input/i.test(sentence))
      requireValue(!wrongScenario(sentence, method), '情景估值口径与所选模型不符', 502)
    checkAttribution(sentence, items, refs)
    let priorFlow = ''
    let inherited = ''
    const clauses = sentence.replace(
      /(?<!累计|单季|滚动|TTM|现金流)(并且|且|但|而|、|及|与|和)(?=(?:单季|本季度|累计|滚动|TTM))/gi,
      '，$1',
    )
    let conditional = false
    for (const clause of clauses.split(/[，,]/)) {
      let current = clause.trim()
      if (conditional && /^(?:或|同时|且|并且|并伴随|并出现|、|及|与|和|从而|进而|使|令|带动)/.test(current))
        continue
      current = current.replace(/^(?:并且|且|、|及|与|和)(?=单季|本季度|累计|滚动|TTM)/i, '')
      conditional = /若|如果|假设|一旦|能否|是否/.test(current)
      const continuation = /^(?:但|而|实际|但实际)?(?:累计|单季|滚动)(?:仍|持续|已|为|转)/.test(current)
      const periods = scopes.filter(([pattern]) => pattern.test(current))
      if (conditional) inherited = ''
      else if (periods.length) inherited = periods.length === 1 ? current.match(periods[0][0])![0] : ''
      const flows = [...new Set(current.match(/经营现金流|简化自由现金流|自由现金流/g))]
      if (continuation && priorFlow) current = priorFlow + current
      if (!periods.length && inherited && flows.length && !conditional) current = inherited + current
      checkClause(current, items, refs)
      priorFlow = !conditional && flows.length === 1 ? flows[0] : ''
    }
  }
  return refs
}
