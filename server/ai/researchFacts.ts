import { comparable, splitReversals } from './researchAssertions.js'
import { valuationBand } from '../../shared/researchEvidence.js'
import { verifyClaims, contributions, clarifyFlowReversal } from './researchClaims.js'
import type { Models, Message } from './model.js'
import type { Chapter, Citation, GenerationStats } from '../../shared/researchBrief.js'
import { offsetFinancialPeriod } from '../../shared/financialPeriods.js'
import { units, modes, balanceFields } from '../../shared/financialDiagnosis.js'
import { financialTypes, specialtyPercent, type Specialty } from '../../shared/researchModels.js'
import { Problem, requireValue } from '../core.js'

const metrics: Record<string, [string, string, string?]> = {
  revenue: ['营收', 'Revenue', 'revenueGrowth'],
  profit: ['归母净利润', 'Profit attributable to parent', 'profitGrowth'],
  netProfit: ['合并净利润', 'Consolidated net profit', 'netProfitGrowth'],
  adjustedProfit: ['扣非归母净利润', 'Adjusted parent profit', 'adjustedGrowth'],
  grossMargin: ['毛利率', 'Gross margin'],
  netMargin: ['合并净利率', 'Consolidated net margin'],
  debtRatio: ['资产负债率', 'Debt / assets'],
  currentRatio: ['流动比率', 'Current ratio'],
  quickRatio: ['速动比率', 'Quick ratio'],
  cashRatio: ['净现比（经营现金流 / 合并净利润）', 'Operating cash flow / consolidated profit'],
  coreRatio: ['扣非利润占比', 'Adjusted earnings share'],
  accrualRate: ['应计比率', 'Accrual ratio'],
  cashFlow: ['经营现金流净额', 'Operating cash flow', 'cashFlowGrowth'],
  salesCashRatio: ['销售收现比', 'Cash receipts / revenue'],
  cashSales: ['销售收现', 'Cash from sales', 'cashSalesGrowth'],
  freeCash: ['简化自由现金流', 'Simplified FCF'],
  researchFee: ['研发费用', 'R&D expenses'],
  rdRate: ['研发费用率', 'R&D to revenue'],
  capexRate: ['资本开支强度', 'Capex to revenue'],
  capitalExpenditure: ['购建长期资产支出', 'Capex'],
  receivables: ['应收账款', 'Trade receivables', 'receivablesGrowth'],
  inventory: ['存货', 'Inventory', 'inventoryGrowth'],
  prepayments: ['预付款项', 'Prepayments'],
  cashAssets: ['货币资金', 'Cash balances'],
  shortDebt: ['短借及一年内到期负债', 'Short loans and current maturities'],
  contractLiabilities: ['合同负债', 'Contract liabilities'],
  inventoryDays: ['存货周转天数', 'Inventory days'],
  cashCycle: ['现金周期', 'Cash cycle'],
  coverage: ['现金短债比', 'Cash to short debt'],
  roe: ['合并 ROE（未年化）', 'Consolidated ROE (not annualised)'],
  netInterestMargin: ['净息差', 'Net interest margin'],
  badLoans: ['不良贷款率', 'NPL ratio'],
  provisionCoverage: ['拨备覆盖率', 'Provision coverage'],
  coreCapital: ['核心一级资本充足率', 'CET1 ratio'],
  netInterestIncome: ['净利息收入', 'Net interest income'],
  creditLoss: ['信用减值损失', 'Credit impairment'],
  grossLoans: ['贷款总额', 'Gross loans'],
  deposits: ['存款总额', 'Deposits'],
  capitalAdequacy: ['资本充足率', 'Capital adequacy'],
  badLoanBalance: ['不良贷款余额', 'NPL balance'],
  newBusinessMargin: ['新业务价值率', 'New business margin'],
  earnedPremium: ['已赚保费', 'Earned premiums'],
  capitalLeverage: ['资本杠杆率', 'Capital leverage ratio'],
  liquidityCoverage: ['流动性覆盖率', 'Liquidity coverage ratio'],
  newBusinessValue: ['新业务价值', 'New business value'],
  investmentReturn: ['投资收益率', 'Investment return'],
  riskCoverage: ['风险覆盖率', 'Risk coverage'],
  netCapital: ['净资本', 'Net capital'],
  peTtm: ['滚动市盈率', 'P/E TTM'],
  pb: ['市净率', 'P/B'],
  pcf: ['市现率', 'P/CF'],
  scenarioMultiple: ['假设倍数', 'Assumed multiple'],
  scenarioMargin: ['假设净利率', 'Assumed profit margin'],
  scenarioGrowth: ['假设增长率', 'Assumed growth'],
  scenarioEquity: ['假设权益价值', 'Hypothetical equity value'],
  impliedGrowth: ['隐含增速', 'Implied growth'],
  grossProfitChange: ['毛利同比变动', 'Gross profit change YoY'],
  otherProfitChange: ['其余因素净影响', 'Other factors, net'],
  profitChange: ['归母净利润同比变动', 'Parent profit change YoY'],
  cashFlowChange: ['经营现金流同比变动', 'Operating cash flow change YoY'],
  capexChange: ['购建支出同比变动', 'Capex change YoY'],
  freeCashChange: ['简化自由现金流同比变动', 'Simplified FCF change YoY'],
  roeChange: ['合并 ROE 同比变动', 'ROE change YoY'],
  marginEffect: ['净利率贡献', 'Margin effect'],
  turnoverEffect: ['周转贡献', 'Turnover effect'],
  leverageEffect: ['杠杆贡献', 'Leverage effect'],
}
const scope: Record<string, [string, string]> = {
  cumulative: ['累计', 'YTD'],
  quarter: ['单季', 'Quarter'],
  ttm: ['滚动十二个月', 'TTM'],
  industryModel: ['行业指标', 'Sector'],
  industryPosition: ['同行', 'Peers'],
  valuation: ['估值', 'Market'],
  bear: ['悲观', 'Bear'],
  base: ['基准', 'Base'],
  bull: ['乐观', 'Bull'],
}
export const metricGuide = Object.fromEntries(
  Object.entries(metrics).map(([key, [name, , growth]]) => [
    key,
    growth ? name + '，对应同比 ' + growth : name,
  ]),
)
const categories: Record<string, string> = {
  ...units,
  ...Object.fromEntries(specialtyPercent.map((k) => [k, 'percent'])),
  peTtm: 'times',
  pb: 'times',
  pcf: 'times',
  impliedGrowth: 'percent',
  scenarioGrowth: 'percent',
  scenarioMargin: 'percent',
  scenarioMultiple: 'times',
}
function number(value: number, key: string, en: boolean) {
  const suffix: Record<string, string> = {
    percent: '%',
    times: '×',
    days: en ? ' days' : ' 天',
    pp: en ? ' pp' : ' 个百分点',
  }
  const unit = suffix[categories[key]]
  const amount = unit ? value : value / (en ? 1e6 : 1e8)
  const display = (n: number) =>
    n.toLocaleString(en ? 'en-US' : 'zh-CN', {
      minimumFractionDigits: unit === '%' ? 2 : 0,
      maximumFractionDigits: 2,
    })
  if (!unit && Math.abs(amount) < 0.01 && value !== 0) return display(value) + (en ? ' CNY' : ' 元')
  return display(amount) + (unit ?? (en ? ' million CNY' : ' 亿元'))
}

const flowSigns = [
  ['净流出', 'Net outflow'],
  ['收支相抵', 'Zero net flow'],
  ['净流入', 'Net inflow'],
]
const bandNames = {
  low: ['低分位', 'Low percentile'],
  middle: ['中分位', 'Middle percentile'],
  high: ['高分位', 'High percentile'],
  unknown: ['不可判定', 'Unclassified'],
}
export function factBook(evidence: Citation[], locale: string, type: Specialty = 'general') {
  const en = locale === 'en',
    lang = en ? 1 : 0
  const book: Record<string, { ref: string; line: string }> = {}
  const skip = new Set(
    financialTypes.includes(type)
      ? [
          'freeCash',
          'cashFlow',
          'cashSales',
          'salesCashRatio',
          'inventory',
          'prepayments',
          'shortDebt',
          'cashAssets',
          'coverage',
          'cashCycle',
          'capitalExpenditure',
          'pcf',
          'grossMargin',
          'freeCashChange',
          'cashFlowChange',
          'capexChange',
        ]
      : [],
  )
  for (const item of evidence) {
    const v = item.values
    const basis = scope[item.source === 'scenarioInput' ? (item.topic ?? '') : item.source]
    if (!basis || !v) continue
    for (const [key, label] of Object.entries(metrics)) {
      const n = v[key]
      if (n == null || skip.has(key)) continue
      const growth = label[2] ? v[label[2]] : null
      const change =
        growth == null
          ? ''
          : (en ? ' · YoY ' : ' · 同比 ') + (growth > 0 ? '+' : '') + number(growth, 'profitGrowth', en)
      const peer = item.source === 'industryPosition'
      const metricName = peer && key === 'roe' ? (en ? 'Weighted ROE' : '加权 ROE') : label[lang]
      const peerRank =
        peer && v.rank != null && v.count != null ? (en ? ' · Rank ' : ' · 排名 ') + v.rank + '/' + v.count : ''
      const rank =
        item.source === 'valuation' && v.percentile != null
          ? (en ? ' · Percentile ' : ' · 历史分位 ') +
            number(v.percentile, 'profitGrowth', en) +
            ' · ' +
            bandNames[valuationBand(item)][en ? 1 : 0]
          : ''
      const periodLabel = balanceFields.has(key) ? (en ? 'Period end' : '期末') : basis[lang]
      const sign =
        (key === 'cashFlow' || key === 'freeCash') && Number.isFinite(n)
          ? ' · ' + flowSigns[Math.sign(n) + 1][lang]
          : ''
      const line =
        item.date +
        ' ' +
        periodLabel +
        ' · ' +
        metricName +
        ' ' +
        number(n, key, en) +
        sign +
        change +
        rank +
        peerRank
      const assumptions =
        key === 'scenarioEquity'
          ? ['scenarioGrowth', 'scenarioMargin', 'scenarioMultiple', 'impliedGrowth'].flatMap((k) => {
              const value = v[k]
              if (value == null) return []
              const name =
                k === 'scenarioGrowth'
                  ? item.detail === 'PB'
                    ? en
                      ? 'Book growth'
                      : '净资产增速'
                    : en
                      ? 'Sales growth'
                      : '营收增速'
                  : metrics[k][lang]
              return [name + ' ' + number(value, k, en)]
            })
          : []
      book[item.id + '.' + key] = { ref: item.id, line: [line, ...assumptions].join(' · ') }
    }
  }
  const current = evidence.find((e) => e.source === 'cumulative')
  for (const { metric, ranked, change } of contributions(current?.values ?? {})) {
    if (!current || skip.has(metric) || (financialTypes.includes(type) && metric === 'profitChange')) continue
    const parts = ranked.map(
      ({ key, impact }) =>
        metrics[key][lang] +
        (key === 'capexChange' ? (en ? ' (reversed)' : '（反向）') : '') +
        ' ' +
        (impact > 0 ? '+' : '') +
        number(impact, key, en),
    )
    book[current.id + '.' + metric + 'Bridge'] = {
      ref: current.id,
      line:
        current.date +
        (en ? ' YTD · ' : ' 累计 · ') +
        metrics[metric][lang] +
        ' ' +
        number(change, metric, en) +
        (en ? ' · Contributions by magnitude · ' : ' · 按贡献绝对值排序 · ') +
        parts.join(' / '),
    }
  }
  return book
}
export type FactBook = ReturnType<typeof factBook>
export const writingRule =
  '所有金额、比率、历史分位（零至一百）、百分点及增速由系统填入，不写几成、几倍等近似值。经营与简化自由现金流的正负判断必须写明累计、单季或滚动期间。单季默认比较上季，累计及滚动默认同比。主因排序由系统展示，正文仅解释机制。市现率为负直接说倍数不适用。各倍数仅按各自 percentileBand 描述历史高、中、低分位，unknown 不判断，不自行换算。估值快照不能区分股价和分母变动的贡献，禁止把分位归因于其中一项。包括 findings 在内，禁止无期间的现金流正负表述。跟踪条件用“若”开头，区分假设和已发生事实。文本只写定性推理，不得写数字、数值、页码、股票代码或内部字段名，不手算。系统自动显示口径、期间、金额及对应同比。利润转正与同比增速转正必须严格区分。讨论现金流转正须写清单季或累计、经营或简化自由现金流。所有正文只代表节选，材料不足写“本次资料未覆盖”，不得断言公司披露与否。'
function clarifyCash(text: string, items: Citation[]) {
  return text.replace(
    /(经营现金流|(?:简化)?自由现金流)(仍|持续)?为([正负])/g,
    (full, name: string, ongoing: string, sign: string, offset: number) => {
      const prefix =
        text
          .slice(0, offset)
          .split(/[。！？；，,]/)
          .at(-1) ?? ''
      if (/累计|单季|滚动|本季度|年初|TTM|若|如能|是否|预计|可能/.test(prefix)) return full
      const key = name === '经营现金流' ? 'cashFlow' : 'freeCash'
      const positive = (value: number | null | undefined) =>
        value != null && value * (sign === '正' ? 1 : -1) > 0
      const latest = items.find((e) => e.source === 'cumulative')?.date
      const matches = modes.every((mode) => {
        const now = items.find((e) => e.source === mode && e.date === latest)
        if (!now || !positive(now.values?.[key])) return false
        const previous = offsetFinancialPeriod(now.date, mode === 'quarter' ? -1 : -4)
        return !ongoing || positive(items.find((e) => e.source === mode && e.date === previous)?.values?.[key])
      })
      return matches ? '累计、单季及滚动' + name + '均为' + sign : full
    },
  )
}
function clarifyProfit(text: string, evidence: Citation[]) {
  const claim =
    /(单季(?:度)?|本季度)((?:营收与)?(?:归母净?利润|利润|净利润|合并净利润|扣非归母净利润|营收))(同比)?(转正|转负)/g
  const { now, prior } = comparable(evidence, 'quarter', '环比')
  const byLabel: Record<string, string[]> = {
    扣非归母净利润: ['adjustedProfit'],
    归母净利润: ['profit'],
    归母利润: ['profit'],
    合并净利润: ['netProfit'],
    营收: ['revenue'],
  }
  return text.replace(
    claim,
    (original, scope: string, label: string, yoy: string, direction: string, offset: number) => {
      if (!yoy && (direction === '转负' || label.includes('营收'))) return original
      if (
        /若|假设|预计|可能|能否|是否|未来|有望|下期/.test(
          text
            .slice(0, offset)
            .split(/[。！？；，,]/)
            .at(-1) ?? '',
        )
      )
        return original
      const keys = label.split('与').flatMap((key) => byLabel[key] ?? ['profit', 'netProfit'])
      const sign = direction === '转负' ? -1 : 1
      const rates = keys.every((key) => {
        const rate = metrics[key][2]!
        return (
          (now?.values?.[key] ?? 0) > 0 &&
          (prior?.values?.[key] ?? 0) > 0 &&
          (now?.values?.[rate] ?? 0) * sign > 0 &&
          (prior?.values?.[rate] ?? 0) * sign < 0
        )
      })
      return rates ? scope + label + '同比增速' + direction : original
    },
  )
}
const views: Record<string, string> = {
  study: '重点研究',
  verify: '等待验证',
  insufficient: '数据不足',
  monitor: '持续跟踪',
  caution: '风险关注',
}
const internal = new RegExp(
  '(?<![a-zA-Z])(?:' +
    [
      ...Object.keys(metrics),
      ...Object.keys(units).filter((k) => /[A-Z]/.test(k)),
      'scenarioInput',
      'industryModel',
      'factBook',
      'checkpoints',
      'requiredRefs',
      'documentRefs',
    ].join('|') +
    ')(?![a-zA-Z])',
  'g',
)
export function verifyProse(text: string, evidence: Citation[] = [], linked?: Set<string>) {
  const translated = /[一-龥]/.test(text)
    ? text
        .replace(/\b(study|verify|insufficient|monitor|caution)\b/gi, (word) => views[word.toLowerCase()])
        .replace(/(?<=[一-龥]) +(?=[一-龥])/g, '')
    : text
  const pcf = evidence.find((e) => e.source === 'valuation' && e.id === 'pcf')
  const ttm = evidence.find((e) => e.source === 'ttm')
  const valuation =
    (pcf?.values?.pcf ?? 0) < 0 && (ttm?.values?.cashFlow ?? 0) < 0
      ? translated.replace(/市现率因现金流为负/g, '市现率因滚动经营现金流为负')
      : translated
  if (valuation !== translated) linked?.add('pcf')
  const snapshot = valuation.replace(
    /(^|[，,。！？；;])((?:但|不过)?)([低高]分位)(?:主要)?(?:源于|来自|归因于|由)[^，,。！？；;\n]{1,32}而非(?:股价|价格|估值|盈利|利润|现金流)[^，,。！？；;\n]{0,12}/g,
    '$1$2仅凭$3无法区分股价和估值分母变化的影响',
  )
  const normalized = clarifyProfit(clarifyCash(clarifyFlowReversal(snapshot, evidence), evidence), evidence)
    .replace(internal, (key) =>
      /[一-龥]/.test(text)
        ? (metrics[key]?.[0] ??
          (
            { scenarioInput: '情景假设', checkpoints: '跟踪条件', industryModel: '行业指标' } as Record<
              string,
              string
            >
          )[key] ??
          key)
        : key,
    )
    .replace(
      /(?:本次|所给|现有|提供的)?(?:摘录|节选|片段|材料|资料|摘要)(?:中)?未(?:明确)?披露/g,
      '本次资料未覆盖',
    )
  requireValue(
    !normalized.match(internal)?.some((k) => /[A-Z]/.test(k) || /[一-龥]/.test(text)),
    '正文包含内部字段名，请改用自然语言',
    502,
  )
  const prose = normalized
    .normalize('NFKC')
    .replace(/半成品/g, '')
    .replace(/\bQ[1-4]\b|\b(?:19|20)\d\d(?:-\d\d-\d\d|(?=年))/gi, '')
    .replace(/(^|\n)\s*[1-4][)、.](?!\d)/g, '')
  requireValue(
    !/\d|[零〇一二三四五六七八九十百千万亿两]+(?:亿元|万元|元|倍|个百分点)|[一二三四五六七八九十两半几]成(?!本|长|功|交|立|为|果|员)|[百千]分之|[％%‰]|(?:one|two|three|four|five|six|seven|eight|nine|ten|[a-z]+ty|[a-z]+teen)[ -]+(?:per ?cent(?:age)?|tenths?|times|bps)\b/i.test(
      prose,
    ),
    '模型正文包含未绑定证据的数值，请重新生成',
    502,
  )
  requireValue(
    !/未(?:予|有|曾|明确|单独|具体|对外)?(?:披露|公布|公开)|没有披露|不披露|(?:not|never|no|lack\w*)\b[^.\n]{0,64}\b(?:disclos\w*|report(?:ed)?\b)|undisclosed|didn.t disclose/i.test(
      prose,
    ),
    '摘录不足以确定公司是否披露，请重新生成',
    502,
  )
  for (const ref of verifyClaims(normalized, evidence)) linked?.add(ref)
  return normalized
}
export function renderFacts(
  text: string,
  refs: string[],
  keys: string[],
  book: FactBook,
  evidence: Citation[] = [],
  onRepair?: (before: string, after: string) => void,
) {
  const current = evidence.find((e) => e.source === 'cumulative')
  const prior =
    current &&
    evidence.find((e) => e.source === 'cumulative' && e.date === offsetFinancialPeriod(current.date, -4))
  const ratioKey = current?.id + '.salesCashRatio'
  const linkedRatio =
    book[ratioKey] && (current?.values?.salesCashRatio ?? 0) > 100 && (prior?.values?.salesCashRatio ?? 0) > 100
      ? text.replace(/销售收现比仍(?:高于|超过)(?:百分之百|百分之一百|100%)/g, '销售收现金额仍高于营收')
      : text
  const bound = linkedRatio === text ? [...keys] : [...keys, ratioKey, prior!.id + '.salesCashRatio']
  const quarter = evidence.find((e) => e.source === 'quarter' && e.date === current?.date)
  const quarterFree = quarter?.id + '.freeCash'
  const onlyQuarterFreeNegative =
    book[quarterFree] &&
    (quarter?.values?.freeCash ?? 0) < 0 &&
    [quarter?.values?.cashFlow, current?.values?.freeCash, current?.values?.cashFlow].every(
      (v) => v != null && v > 0,
    )
  const precise = onlyQuarterFreeNegative
    ? linkedRatio.replace(/(若[^。！？\n]{0,40}?(?:且|并且|及|、))现金流回正/g, '$1单季简化自由现金流回正')
    : linkedRatio
  if (precise !== linkedRatio) bound.push(quarterFree)
  const semanticRefs = new Set<string>()
  const prose = verifyProse(splitReversals(precise, evidence), evidence, semanticRefs)
  if (prose !== text) onRepair?.(text, prose)
  const lines = [...new Set(bound)].map((key) => {
    const alias = key
      .replace(/\.(revenue|netProfit|profit|receivables|inventory|cashFlow|cashSales)Growth$/, '.$1')
      .replace(/\.adjustedGrowth$/, '.adjustedProfit')
    const item = book[alias]
    requireValue(Object.hasOwn(book, alias) && item, '模型引用的数值无对应财务口径', 502)
    return item
  })
  const linked = [...new Set([...refs, ...semanticRefs, ...lines.map((x) => x.ref)])]
  requireValue(linked.length <= 8, '本节证据超过八项', 502)
  return { text: [prose, ...new Set(lines.map((x) => x.line))].join('\n'), refs: linked }
}

export function chapterFacts(
  chapter: Chapter,
  book: FactBook,
  evidence: Citation[],
  type: Specialty,
  refs: string[],
) {
  const latest = evidence.find((e) => e.source === 'cumulative')
  const current = latest?.id
  const industry = 'industry' + latest?.date
  const bank = type === 'bank'
  const financial = financialTypes.includes(type)
  const plans: Partial<Record<Chapter, string[]>> = {
    summary: bank
      ? ['netInterestMargin', 'badLoans', 'provisionCoverage'].map((k) => industry + '.' + k)
      : ['revenue', 'profit', ...(financial ? [] : ['cashFlow'])].map((k) => current + '.' + k),
    competition: evidence
      .filter((e) => e.source === 'industryPosition')
      .flatMap((e) => Object.keys(e.values ?? {}).map((k) => e.id + '.' + k))
      .filter((k) => book[k])
      .slice(0, 2),
    financial: [
      'revenue',
      'profit',
      'netProfit',
      'adjustedProfit',
      'profitChangeBridge',
      'roeChangeBridge',
      'freeCashChangeBridge',
      ...(financial && !bank ? Object.keys(evidence.find((e) => e.id === industry)?.values ?? {}) : []),
      ...(bank
        ? ['netInterestIncome', 'creditLoss']
        : financial
          ? []
          : ['cashFlow', 'freeCash', 'cashFlowChange', 'capexChange', 'freeCashChange']),
    ].map((k) => (financial && !bank && book[industry + '.' + k] ? industry + '.' + k : current + '.' + k)),
    risks: bank ? ['badLoanBalance', 'coreCapital'].map((k) => industry + '.' + k) : [],
    valuation: ['peTtm.peTtm', 'pb.pb', ...(financial ? [] : ['pcf.pcf'])],
    scenarios: ['scenario0.scenarioEquity', 'scenario1.scenarioEquity', 'scenario2.scenarioEquity'],
  }
  const linked = new Set(refs)
  return (plans[chapter] ?? []).filter((key) => {
    const fact = book[key]
    if (!fact || (!linked.has(fact.ref) && linked.size >= 8)) return false
    linked.add(fact.ref)
    return true
  })
}

export function modelEvidence(items: Citation[], type: Specialty) {
  const excluded = financialTypes.includes(type)
    ? [
        'freeCash',
        'freeRate',
        'capexRate',
        'cashRatio',
        'cashCycle',
        'cashFlow',
        'cashFlowGrowth',
        'capitalExpenditure',
        'coverage',
        'freeCashChange',
        'capexChange',
        'cashFlowChange',
        'dividendCover',
        'inventoryDays',
        'receivableDays',
        'payableDays',
        'cashSales',
        'salesCashRatio',
      ]
    : []
  return items
    .filter((item) => !(financialTypes.includes(type) && item.source === 'valuation' && item.id === 'pcf'))
    .map(({ url, values, ...entry }) => {
      const industrial = modes.some((m) => m === entry.source)
      return {
        ...entry,
        ...(entry.source === 'valuation' ? { percentileBand: valuationBand({ ...entry, values }) } : {}),
        values:
          values && industrial
            ? Object.fromEntries(Object.entries(values).filter(([k]) => !excluded.includes(k)))
            : values,
      }
    })
}

export function errorKind(error: unknown) {
  if (error instanceof Problem && error.status === 429) return 'limit'
  const message = error instanceof Problem ? error.message : ''
  const types: [RegExp, string][] = [
    [/429|额度/, 'limit'],
    [/超时/, 'timeout'],
    [/未返回正文/, 'empty'],
    [/章节|结构/, 'structure'],
    [/数值|口径|转正|主要驱动|支出方向|历史分位/, 'metric'],
    [/披露/, 'disclosure'],
    [/引用|证据|公告/, 'citation'],
    [/字段名/, 'field'],
  ]
  return types.find(([re]) => re.test(message))?.[1] ?? 'upstream'
}
export async function validatedGeneration<T>(
  models: Models,
  model: ReturnType<Models['current']>,
  prompt: Message[],
  parse: (content: string) => T,
  stats?: GenerationStats,
  allowRetry = true,
) {
  const start = performance.now()
  const run = async (messages: Message[]) => {
    if (stats) {
      stats.attempts++
      stats.inputChars += messages.reduce((sum, m) => sum + m.content.length, 0)
    }
    const reply = await models.run(messages, { model, reasoningEffort: 'low', research: true })
    if (stats && Number.isFinite(reply.tokens)) stats.tokens += reply.tokens
    return reply.content
  }
  try {
    const content = await run(prompt)
    try {
      return parse(content)
    } catch (error) {
      if (
        !allowRetry ||
        !(error instanceof Problem) ||
        error.status !== 502 ||
        (!content.includes('sections') && !content.includes('answer'))
      )
        throw error
      stats?.failures.push(errorKind(error))
      const retry = await run([
        ...prompt,
        {
          role: 'user',
          content:
            '上次输出未通过校验。' + error.message + '。请按原结构完整重写，不写数字、字段名或未披露断言。',
        },
      ])
      return parse(retry)
    }
  } catch (error) {
    stats?.failures.push(errorKind(error))
    if (error instanceof Problem && error.message.includes('HTTP 429'))
      throw new Problem('模型服务限流或用量已达上限，请检查模型配置或稍后重试（HTTP 429）', 429, error.retryAt)
    throw error
  } finally {
    if (stats) stats.elapsedMs += Math.round(performance.now() - start)
  }
}
