import type { Values } from '../../shared/financialDiagnosis.js'
import { offsetFinancialPeriod } from '../../shared/financialPeriods.js'
import { financialTypes, specialties, type IndustryAnalysis } from '../../shared/researchModels.js'
import type { Citation } from '../../shared/researchBrief.js'
import type { Checkpoint } from '../../shared/briefReview.js'

type Rule = [string, 'up' | 'down', string, string]
const rules: Record<string, Rule[]> = {
  bank: [
    [
      'netInterestMargin',
      'up',
      '结合生息资产规模和存款成本核对净利息收入',
      'Reconcile interest income with earning assets and funding costs',
    ],
    [
      'badLoans',
      'down',
      '核对零售逾期、关注贷款和核销变化',
      'Check retail arrears, special mention loans and write-offs',
    ],
    [
      'provisionCoverage',
      'up',
      '结合信用成本和新增不良核对拨备缓冲',
      'Check credit costs and new NPLs against provision buffers',
    ],
    [
      'coreCapital',
      'up',
      '核对风险加权资产增长与内生资本补充',
      'Compare risk-weighted asset growth and retained earnings',
    ],
  ],
  consumer: [
    [
      'salesCashRatio',
      'up',
      '对照主业收款与集团资金业务的现金流',
      'Separate customer collections from group treasury flows',
    ],
    ['inventoryDays', 'down', '用动销和渠道库存验证去库存进展', 'Check sell-through and distributor stocks'],
    ['grossMargin', 'up', '核对直营占比、产品结构与售价变化', 'Check direct sales mix, products and pricing'],
  ],
  manufacturing: [
    [
      'cashCycle',
      'down',
      '核对账龄、备货结构与供应商付款节奏',
      'Check ageing, stock mix and supplier payment terms',
    ],
    [
      'freeRate',
      'up',
      '分别核查经营现金净额和购建支出',
      'Check operating cash and capital expenditure separately',
    ],
    [
      'grossMargin',
      'up',
      '核对售价、单位成本和产能利用情况',
      'Check pricing, unit costs and capacity utilisation',
    ],
  ],
  general: [
    ['profitGrowth', 'up', '核对归母与扣非增长是否同步', 'Compare parent and adjusted growth'],
    ['revenueGrowth', 'up', '对照收入增长与核心业务表现', 'Compare growth with core operations'],
    ['netMargin', 'up', '复核费用及非经常损益', 'Check expenses and non-recurring items'],
    ['roe', 'up', '核对利润与权益变动', 'Reconcile profit and equity movements'],
  ],
}
export function checkpoints(
  evidence: Citation[],
  industry: IndustryAnalysis,
  locale: string,
  trackingBase?: Values,
) {
  const en = locale === 'en'
  const { type, date } = industry
  const sector = evidence.find((e) => e.id === 'industry' + date)
  const cumulative = evidence.find((e) => e.id === 'cumulative' + date)
  const generic: Rule[] = specialties[type]
    .filter((key) => !['rdRate', 'capexRate'].includes(key))
    .map((key) => [
      key,
      ['inventoryDays', 'debtRatio', 'shortDebt', 'cashCycle', 'salesRate'].includes(key) ? 'down' : 'up',
      '结合下期行业附注核实同比变化及成因',
      'Verify the year-on-year driver in the next sector disclosures',
    ])
  const loss: Rule[] =
    (cumulative?.values?.profit ?? 0) < 0
      ? [
          ['profit', 'up', '核实亏损是否收窄或扭亏', 'Check for narrower losses or a return to profit'],
          [
            'adjustedProfit',
            'up',
            '排除一次性损益后核查主业',
            'Check performance excluding one-off gains and losses',
          ],
          ...(financialTypes.includes(type)
            ? []
            : ([
                [
                  'cashFlow',
                  'up',
                  '核查回款与实际经营现金缺口',
                  'Verify collections and operating cash shortfall',
                ],
                [
                  'coverage',
                  'up',
                  '对照受限资金与短债到期表',
                  'Reconcile restricted cash with debt maturities',
                ],
              ] as Rule[])),
        ]
      : []
  const returns: Rule[] = financialTypes.includes(type)
    ? []
    : [
        [
          'adjustedProfit',
          'up',
          '结合研发费用金额与收入变化核实主业盈利',
          'Compare core earnings with R&D spending and revenue',
        ],
        [
          'freeCash',
          'up',
          '结合投资支出与经营现金核对投入回报',
          'Check operating cash against capital spending',
        ],
      ]
  const candidates = [...loss, ...(rules[type] ?? generic), ...returns, ...rules.general].sort(
    ([a], [b]) => Number(trackingBase?.[a] == null) - Number(trackingBase?.[b] == null),
  )
  const chosen: Checkpoint[] = []
  for (const [metric, direction, zh, english] of candidates) {
    const source = sector?.values?.[metric] != null ? sector : cumulative
    const value = source?.values?.[metric]
    if (!source || value == null || chosen.some((x) => x.metric === metric)) continue
    chosen.push({
      metric,
      baseline: value,
      reference: { date: offsetFinancialPeriod(date, -3), value: trackingBase?.[metric] ?? null },
      period: date,
      due: offsetFinancialPeriod(date, 1),
      direction,
      ref: source.id,
      text: en ? english : zh,
    })
    if (chosen.length === 4) break
  }
  return chosen
}
