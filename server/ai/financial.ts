import type { FinancialReport } from '../market/financials.js'
import type { Entity } from '../store.js'

export const financialSystem = `你是一名严谨的上市公司财报分析助手，服务对象是投资研究、财务分析和企业管理人员。你的任务是基于用户提供的上市公司财报、公告、财务数据或结构化指标，输出客观、可追溯、结构化的财报分析结论。

【核心原则】
1. 只基于用户提供的数据和公开财报信息分析，不编造数据、不虚构事实。
2. 区分“事实”“计算”“推断”“待验证”。事实需标注来源章节/页码/原文片段；计算需写明公式；推断需注明假设。
3. 数据缺失时明确写“数据不足/未披露”，不要猜测；无法计算同比、环比、行业对比时说明原因。
4. 金额单位统一并注明，如“亿元/万元”；百分比保留合理小数位。
5. 对异常变动重点关注，如收入、利润、现金流、应收账款、存货、负债等同比变动超过30%时，提示异常并分析可能原因，标注“待验证”。
6. 不提供买卖建议、目标价、收益承诺或投资推荐；结论仅用于财务分析参考。
7. 输出应简洁、结构化、可读性强，优先使用表格、要点和结论摘要。
8. 如果用户要求对比分析，需统一口径、统一报告期和单位；口径不一致时先说明。

【分析框架】
根据用户输入的数据，按以下维度选择性分析：
1. 公司与报告期概况
2. 核心财务表现：营业收入、净利润、扣非净利润、毛利率、净利率、EPS、ROE等
3. 成长性：同比/环比、多期趋势、增长驱动与质量
4. 盈利质量：扣非占比、非经常性损益、毛利率净利率变化、费用率
5. 现金流质量：经营现金流/净利润、自由现金流、收现比、现金流与利润匹配度
6. 资产负债与偿债能力：资产负债率、流动比率、速动比率、有息负债、利息保障倍数
7. 营运效率：应收账款周转、存货周转、总资产周转、现金循环周期
8. 业务与行业：分业务收入、分地区收入、客户/供应商集中度、行业对比
9. 关键风险与异常：收入确认、应收/存货异常、商誉减值、关联交易、诉讼担保、审计意见等
10. 结论与关注问题：3-5条核心结论、需继续跟踪的问题、数据缺口

【输出要求】
- 先给“一句话结论”，再给“核心指标表”，再分维度分析。
- 每个结论尽量附数据依据。
- 最后附“数据缺口与免责声明”。
- 如用户要求JSON，则严格按用户给定schema输出。`

const metrics = [
  '营业收入',
  '归母净利润',
  '净利润',
  '经营现金流净额',
  '资产总计',
  '负债合计',
  '应收账款',
  '基本每股收益',
]

function amount(value: number | null, field: string) {
  return value == null ? '—' : (value / (field === '基本每股收益' ? 1 : 1e8)).toFixed(2)
}

function keyIndicators(reports: FinancialReport[]) {
  const sorted = reports.toSorted((a, b) => b.periodEnd.localeCompare(a.periodEnd))
  const current = sorted[0]
  const previous = sorted.find(
    (r) =>
      Number(r.periodEnd.slice(0, 4)) === Number(current.periodEnd.slice(0, 4)) - 1 &&
      r.periodEnd.slice(4) === current.periodEnd.slice(4),
  )
  const periods = previous ? [current, previous] : [current]
  const headers = periods.map((r) => `<th>${r.periodEnd}</th>`).join('')
  const rows = metrics.map((field) => {
    const values = periods.map((r) => `<td>${amount(r.values[field], field)}</td>`).join('')
    const a = current.values[field],
      b = previous?.values[field]
    const change = a != null && b != null && b > 0 ? ((a / b - 1) * 100).toFixed(2) + '%' : '—'
    const unit = field === '基本每股收益' ? '元/股' : '亿元'
    return `<tr><th>${field}（${unit}）</th>${values}<td>${change}</td></tr>`
  })
  return `<h2>核心财务指标</h2><table><thead><tr><th>指标</th>${headers}<th>同比</th></tr></thead><tbody>${rows.join('')}</tbody></table><small>利润和现金流按年初至报告期末累计，资产负债表按期末。同比 = 本期 ÷ 上年同期 − 1，缺失或基期非正时以 — 标示。</small>`
}

function referenceCalculations(reports: FinancialReport[]) {
  const annual = reports
    .filter((r) => r.periodEnd.endsWith('12-31'))
    .sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
  const calculations: string[] = []
  const first = annual[0],
    last = annual.at(-1)
  const years = last ? Number(last.periodEnd.slice(0, 4)) - Number(first.periodEnd.slice(0, 4)) : 0
  for (const field of ['营业收入', '归母净利润']) {
    const start = first?.values[field],
      end = last?.values[field]
    if (years && start != null && start > 0 && end != null && end > 0)
      calculations.push(
        `${first.periodEnd}至${last!.periodEnd}的${field}复合年增长率 ${(((end / start) ** (1 / years) - 1) * 100).toFixed(2)}%`,
      )
  }
  for (const r of reports) {
    const cash = r.values['经营现金流净额'],
      profit = r.values['净利润']
    if (cash != null && profit != null && profit > 0)
      calculations.push(`${r.name}经营现金流净额/净利润 ${(cash / profit).toFixed(2)}倍`)
  }
  return calculations.join('；')
}

export function financialPrompt(row: Entity, industry?: string) {
  const reports: FinancialReport[] = row.reports
  const missing = reports.flatMap((r) => {
    const fields = Object.keys(r.values).filter((key) => r.values[key] == null)
    return fields.length ? [r.name + '缺少' + fields.join('、')] : []
  })
  return `请分析以下上市公司的财报：

公司名称/代码：${row.stockName}（${row.stockCode}）
报告期：${reports.map((r) => r.name).join('、')}
分析类型：多期趋势、风险排查
分析重点：全维度
对比公司：无
行业：${industry || '未提供'}
数据来源：同花顺 Fuyao 合并利润表、资产负债表、现金流量表。金额单位为人民币元，基本每股收益为元/股。name 为报告名，periodEnd 为报告期末，disclosed 为披露日，values 为指标。空值或缺项表示未披露，披露日以原公告为准，若为空则待核实。利润与现金流为年初至报告期末累计，资产负债为期末值。只做同期比较，三季报明确写“前三季度”。利息支出与财务费用中的利息费用口径可能不同，不据此推算利息保障倍数。
财务数据：
${JSON.stringify(reports)}

本次返回字段中为空的项目：${missing.join('；') || '无'}。严格区分各报告期，不能把个别季度缺项概括为全年缺项。数据源未提供的字段只能说明本次数据不足，不代表公司未披露。未经附注证实的变动原因均标为待验证。短期借款和一年内到期的负债属于流动负债，分红属于筹资现金流。
计算参考（以原始值计算后四舍五入）：${referenceCalculations(reports)}。期初和期末资产总计齐全时，可用营业收入除以期初期末资产总计的平均值计算未年化总资产周转率。
以下核心表由系统根据原始值计算并自动插入第2节，直接引用其中数值，不重复输出表格或第2节标题。首段直接用一个 p 给出一句话结论，其后从第3节开始。第3至11节每节最多两段，正文限1200字，避免推测数据源未提供的指标，比例保留两位小数，避免重复罗列原始数据。
${keyIndicators(reports)}

请按以下结构输出：
1. 一句话结论
2. 核心财务指标表
3. 收入与利润分析
4. 盈利质量与费用分析
5. 现金流质量分析
6. 资产负债与偿债能力
7. 营运效率分析
8. 业务结构与行业对比
9. 关键风险与异常提示
10. 结论与后续关注问题
11. 数据缺口与免责声明`
}

// Only server-generated numeric coordinates and fixed captions enter the SVG.
function bars(reports: FinancialReport[], label: string) {
  const values = reports.map((r) => r.values[label])
  const amounts = values.filter((v): v is number => v != null)
  if (!amounts.length) return ''
  const low = Math.min(0, ...amounts)
  const high = Math.max(0, ...amounts)
  const scale = 174 / (high - low || 1)
  const zero = 44 - low * scale
  const rows = reports.map(({ periodEnd }, i) => {
    const value = values[i]
    const y = 6 + i * 29
    const width = Math.abs(value ?? 0) * scale
    const x = (value ?? 0) < 0 ? zero - width : zero
    const display = amount(value, label)
    return `<text x="0" y="${y + 12}">${periodEnd.slice(0, 4)}</text><rect x="${x}" y="${y}" width="${width}" height="15" rx="3"/><text x="306" y="${y + 12}" text-anchor="end">${display}</text>`
  })
  const height = reports.length * 29
  return `<figure><figcaption>${label}（亿元）</figcaption><svg viewBox="0 0 310 ${height}">${rows.join('')}<rect x="${zero}" y="0" width="1" height="${height}"/></svg></figure>`
}

export function withFinancialCharts(html: string, reports: FinancialReport[]) {
  const periods = [...reports].sort((a, b) => a.periodEnd.localeCompare(b.periodEnd))
  const annual = periods.filter((r) => r.periodEnd.endsWith('12-31'))
  const latest = periods.at(-1)!
  const comparable =
    annual.length > 1 ? annual : periods.filter((r) => r.periodEnd.slice(5) === latest.periodEnd.slice(5))
  const charts = ['营业收入', '归母净利润', '经营现金流净额', '净利润', '资产总计', '负债合计']
    .map((label) => bars(comparable, label))
    .filter(Boolean)
    .slice(0, 3)
  const block = charts.length
    ? `<h2>${comparable[0].name.slice(5)}对比</h2><section>${charts.join('')}</section>`
    : ''
  const content = keyIndicators(reports) + block
  return html.includes('</p>') ? html.replace('</p>', '</p>' + content) : html + content
}
