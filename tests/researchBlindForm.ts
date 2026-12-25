import { units } from '../shared/financialDiagnosis.js'
import { financialTypes, specialtyPercent } from '../shared/researchModels.js'
import { metricGuide } from '../server/ai/researchFacts.js'
import type { blindPackets } from './researchEvaluation.js'

type Row = ReturnType<typeof blindPackets>[number]
const labels: Record<string, string> = {
  ...Object.fromEntries(Object.entries(metricGuide).map(([key, label]) => [key, label.split('，')[0]])),
  revenueGrowth: '营收同比',
  profitGrowth: '归母同比',
  adjustedGrowth: '扣非同比',
  cashFlowGrowth: '经营净额同比',
  coreRatio: '扣非占归母',
  cashRatio: '经营净额 / 合并净利',
  interestCover: '利息保障倍数',
  salesRate: '销售费用率',
  receivableShare: '应收占营收',
  cashSalesGrowth: '销售收现同比',
  shortDebt: '短债',
  loanProvision: '拨贷比',
  roic: '投入资本回报率',
  dividendCover: '分红覆盖',
  inventoryGrowth: '存货同比',
  receivableDays: '应收周转天数',
}
const groups: Record<string, string> = {
  bank: '银行',
  broker: '证券',
  insurance: '保险',
  otherFinance: '其他金融',
  utility: '公用事业',
  resources: '资源',
  chips: '芯片',
  pharmaceutical: '医药',
  consumer: '消费',
  property: '地产',
  manufacturing: '制造',
  general: '综合',
}
const suffix: Record<string, string> = { days: ' 天', percent: '%', times: '×', pp: ' 个百分点' }
function display(key: string, n: number | null | undefined) {
  if (n == null) return '—'
  const u = specialtyPercent.includes(key) ? 'percent' : units[key]
  return u ? n.toFixed(2) + suffix[u] : (n / 1e8).toLocaleString('zh-CN', { maximumFractionDigits: 3 })
}
const basic = [
  'revenue',
  'revenueGrowth',
  'profit',
  'profitGrowth',
  'adjustedProfit',
  'adjustedGrowth',
  'coreRatio',
  'netProfit',
  'netMargin',
  'roe',
]
const operations = [
  'grossMargin',
  'cashFlow',
  'cashFlowGrowth',
  'cashSales',
  'salesCashRatio',
  'cashRatio',
  'freeCash',
  'researchFee',
  'rdRate',
  'capitalExpenditure',
  'capexRate',
  'inventoryDays',
  'receivableDays',
  'cashCycle',
  'coverage',
  'interestCover',
]
function table(row: Row, source: string, title: string) {
  const cols = row.observations.filter((e) => e.source === source)
  const keys =
    source === 'industryModel'
      ? new Set(cols.flatMap((c) => Object.keys(c.values)))
      : financialTypes.includes(row.industry)
        ? basic
        : [...basic, ...operations]
  const rows = [...keys].filter((k) => Object.hasOwn(labels, k) && cols.some((c) => c.values[k] != null))
  if (!rows.length) return ''
  return (
    '<h3>' +
    title +
    '</h3><div class="grid"><table><tr><th>指标</th>' +
    cols.map((c) => '<th>' + c.date + '</th>').join('') +
    '</tr>' +
    rows
      .map(
        (k) =>
          '<tr><th>' +
          labels[k] +
          '</th>' +
          cols.map((c) => '<td>' + display(k, c.values[k]) + '</td>').join('') +
          '</tr>',
      )
      .join('') +
    '</table></div>'
  )
}
function panel(row: Row, i: number) {
  const market = row.observations
    .filter((e) => e.source === 'valuation')
    .map(({ values: v, date }) => {
      const key = (financialTypes.includes(row.industry) ? ['peTtm', 'pb'] : ['peTtm', 'pb', 'pcf']).find(
        (k) => v[k] != null,
      )
      return key
        ? labels[key] +
            ' ' +
            v[key]!.toFixed(2) +
            '× · ' +
            date +
            ' · 历史分位 ' +
            (v.percentile == null ? '—' : v.percentile.toFixed(1) + '%') +
            ' · 样本 ' +
            (v.count ?? '—')
        : ''
    })
    .filter(Boolean)
    .join('<br>')
  return (
    '<section hidden data-id="' +
    row.id +
    '"><h2>样本 ' +
    (i + 1) +
    ' · ' +
    (groups[row.industry] ?? '其他') +
    ' · ' +
    row.period +
    '</h2>' +
    table(row, 'cumulative', '累计与期末') +
    table(row, 'industryModel', '行业指标') +
    table(row, 'quarter', '单季与期末') +
    table(row, 'ttm', '滚动十二个月与期末') +
    '<p>' +
    market +
    '</p></section>'
  )
}
export function blindForm(rows: Row[]) {
  // Only numeric observations and locally generated identifiers enter this offline file.
  if (
    rows.some(
      (r) =>
        !/^[-a-f0-9]{36}$/.test(r.id) ||
        [r.period, ...r.observations.map((e) => e.date)].some((d) => !/^\d{4}-\d{2}-\d{2}$/.test(d)),
    )
  )
    throw Error('盲评编号或日期无效')
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<title>Metrix · 独立盲评</title>
<style>
body{margin:auto;padding:0 16px 48px;max-width:800px;color:#192e3c;font:15px/1.65 system-ui;background:#f7f9fa}
h1,h2{font-size:21px}h3{margin-bottom:6px}header{position:sticky;top:0;background:#f7f9fa;padding:10px 0;border-bottom:1px solid #aebfc6}
nav{display:flex;gap:8px;align-items:center;flex-wrap:wrap}button,select{font:inherit;color:inherit;background:white;border:1px solid #92a6b0;border-radius:6px;padding:5px 10px;cursor:pointer}
select{flex:1}button:disabled{opacity:.4;cursor:default}#save{background:#10594d;color:white;border-color:#10594d}
.grid{overflow:auto;background:white}table{font-size:14px;font-variant-numeric:tabular-nums;width:100%;border-collapse:collapse}
td,th{padding:6px 10px;text-align:right;white-space:nowrap;border-bottom:1px solid #e3e9ec}th:first-child{text-align:left;font-weight:500}tr:first-child{background:#e9f1f3}
@media(max-width:540px){td,th{padding:6px 4px;font-size:12px}nav{gap:4px}button,select{padding:5px;font-size:14px}}
</style><h1>Metrix / 独立盲评</h1>
<p>只依据表内数据独立判断研究优先级与重大风险。金额单位为亿元，空值用 — 表示。金融企业以行业指标为主。单季同时提供上季和去年同期。每次选择后尝试在当前浏览器保存进度，完成后导出评分。</p>
<details><summary>评级口径</summary>重点研究表示有足够证据值得深入分析。持续跟踪表示信号平稳。等待验证表示尚有影响主判断的矛盾。重大风险指两类独立的实质压力或严重偿债压力。重点研究也可伴随重大风险。数据不足表示缺乏必要依据。研究优先级与交易方向分别判断。</details>
<header><nav><button id="prev">上一份</button><select id="grade" aria-label="本份结论"><option value="">请选择</option><option value="study">重点研究</option><option value="monitor">持续跟踪</option><option value="verify">等待验证</option><option value="insufficient">数据不足</option></select><select id="risk" aria-label="重大风险"><option value="">评估风险</option><option value="yes">有重大风险</option><option value="no">未见重大风险</option></select><button id="next">下一份</button><button id="save">导出评分</button></nav><small id="progress"></small></header>
${rows.map(panel).join('')}
<script>
const pages=[...document.querySelectorAll('section')],field=document.querySelector('#grade'),risk=document.querySelector('#risk'),back=document.querySelector('#prev'),forward=document.querySelector('#next'),save=document.querySelector('#save')
let local=true,i=0
const grades=pages.map(p=>{
 const id=p.dataset.id
 try{return JSON.parse(localStorage.getItem('dual-'+id))||{id}}catch{local=false}
 return {id}
})
function show(){
 pages.forEach((p,n)=>p.hidden=i!==n)
 field.value=grades[i].conclusion||''
 const value=grades[i].materialRisk
 risk.value=value==null?'':value?'yes':'no'
 const count=grades.filter(g=>g.conclusion&&g.materialRisk!=null).length
 back.disabled=i===0
 forward.disabled=i===pages.length-1
 save.disabled=count!==pages.length
 document.querySelector('#progress').textContent='第 '+(i+1)+' 份 · 已评 '+count+' / '+pages.length+(local?'':' · 无法保存进度，请勿刷新')
}
field.onchange=risk.onchange=()=>{
 grades[i].conclusion=field.value||null
 grades[i].materialRisk=risk.value?risk.value==='yes':null
 try{localStorage.setItem('dual-'+grades[i].id,JSON.stringify(grades[i]))}catch{local=false}
 show()
}
back.onclick=()=>{i--;show();scrollTo(0,0)}
forward.onclick=()=>{i++;show();scrollTo(0,0)}
save.onclick=()=>{
 const a=document.createElement('a')
 a.href=URL.createObjectURL(new Blob([JSON.stringify(grades)],{type:'application/json'}))
 a.download='blind.json'
 a.click()
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)
}
show()
</script></html>`
}
