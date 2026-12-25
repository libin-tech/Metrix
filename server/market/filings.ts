import { filingAmounts, type VerifiedTable } from './filingAmounts.js'
import { Worker } from 'node:worker_threads'
import { date, remote, requireValue } from '../core.js'
import type { Citation, FilingIssue } from '../../shared/researchBrief.js'
import type { IndicatorPeriod } from '../../shared/researchModels.js'
import type { ResearchEvent } from '../../shared/research.js'
import { json, report } from './sources.js'

export async function scheduledDisclosure(code: string, period: string) {
  const rows = await report('RPT_PUBLIC_BS_APPOIN', {
    filter: '(SECURITY_CODE="' + code.slice(0, 6) + '")(REPORT_DATE=\'' + period + "')",
    sortColumns: 'REPORT_DATE',
    pageSize: 2,
  })
  const asOf = date()
  const row = rows.find(
    (r) =>
      r.SECUCODE === code &&
      r.REPORT_DATE?.slice(0, 10) === period &&
      r.EITIME?.slice(0, 10) <= asOf &&
      !r.ACTUAL_PUBLISH_DATE,
  )
  const planned = String(row?.APPOINT_PUBLISH_DATE ?? '').slice(0, 10)
  return Number.isFinite(Date.parse(planned)) && planned > period && planned >= asOf ? planned : null
}

const indicators = {
  grossLoans: 'GROSSLOANS',
  badLoanBalance: 'NON_PERFORMING_LOAN',
  deposits: 'TOTALDEPOSITS',
  loanProvision: 'LOAN_PROVISION_RATIO',
  netInterestMargin: 'NET_INTEREST_MARGIN',
  badLoans: 'NONPERLOAN',
  provisionCoverage: 'BLDKBBL',
  capitalAdequacy: 'NEWCAPITALADER',
  coreCapital: 'HXYJBCZL',
  newBusinessValue: 'NBV_LIFE',
  newBusinessMargin: 'NBV_RATE',
  investmentReturn: 'NET_ROI',
  earnedPremium: 'EARNED_PREMIUM',
  netCapital: 'JZB',
  riskCoverage: 'RISK_COVERAGE',
  capitalLeverage: 'CAPITAL_LEVERAGE_RATIO',
  liquidityCoverage: 'LIQUIDITY_COVERAGE_RATIO',
}
export async function industryIndicators(code: string): Promise<IndicatorPeriod[]> {
  const rows = await report('RPT_F10_FINANCE_MAINFINADATA', {
    filter: `(SECUCODE="${code}")`,
    sortColumns: 'REPORT_DATE,NOTICE_DATE',
    sortTypes: '-1,-1',
    pageSize: 24,
  })
  const seen = new Set<string>()
  return rows.flatMap((row) => {
    const period = String(row.REPORT_DATE ?? '').slice(0, 10)
    const disclosed = String(row.NOTICE_DATE ?? '').slice(0, 10)
    if (
      row.SECUCODE !== code ||
      row.CURRENCY !== 'CNY' ||
      !/^\d{4}-(03-31|06-30|09-30|12-31)$/.test(period) ||
      seen.has(period) ||
      disclosed < period ||
      disclosed > date()
    )
      return []
    seen.add(period)
    const values = Object.fromEntries(
      Object.entries(indicators).flatMap(([key, field]) =>
        Number.isFinite(row[field]) ? [[key, row[field]]] : [],
      ),
    )
    if (Number.isFinite(row.BPS) && Number.isFinite(row.TOTAL_SHARE) && row.TOTAL_SHARE > 0)
      values.book = row.BPS * row.TOTAL_SHARE
    return [{ date: period, disclosed, type: String(row.ORG_TYPE ?? ''), values }]
  })
}

export async function extractPages(data: Uint8Array): Promise<string[]> {
  const path = import.meta.url.endsWith('.ts') ? './filingWorker.ts' : './filingWorker.js'
  const worker = new Worker(new URL(path, import.meta.url), {
    workerData: data,
    resourceLimits: { maxOldGenerationSizeMb: 320 },
  })
  let timer: ReturnType<typeof setTimeout>
  try {
    return await new Promise<string[]>((resolve, reject) => {
      timer = setTimeout(() => reject(Error('PDF text timeout')), 20000)
      worker.once('message', resolve)
      worker.once('error', reject)
      worker.once('exit', () => reject(Error('PDF text unavailable')))
    })
  } finally {
    clearTimeout(timer!)
    await worker.terminate()
  }
}
async function downloadPdf(url: string) {
  const response = await remote(url, {}, 18)
  const limit = 24 * 1024 * 1024
  requireValue(response.body && Number(response.headers.get('content-length')) <= limit, '文件不可用', 502)
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of response.body) {
    size += chunk.length
    requireValue(size <= limit, '报告文件过大', 502)
    chunks.push(chunk)
  }
  const bytes = Buffer.concat(chunks)
  requireValue(bytes.subarray(0, 5).toString() === '%PDF-', '未返回有效报告', 502)
  return extractPages(new Uint8Array(bytes))
}

function normalize(text: string) {
  return text
    .replace(/\s+/g, ' ')
    .replace(/(?<=[一-龥]) +(?=[一-龥])/g, '')
    .trim()
}
function excerpt(text: string, offset: number) {
  const start = Math.max(0, offset - 75)
  const unit = text
    .slice(0, start)
    .match(/单位[：:]\s*(?:人民币)?(?:万|千|亿|百万元)?元/g)
    ?.at(-1)
  return (unit ? unit + ' · ' : '') + text.slice(start, offset + 520)
}

const notes = {
  audit: /一、\s*审计意见|形成审计意见的基础|三、\s*关键审计事项/,
  recognition: /收入确认|履约义务|收入的确认|收入确认和计量/,
  credit: /坏账准备|账龄组合|信用减值损失|预期信用损失/,
  impairmentNote: /商誉减值|存货跌价准备|资产减值损失/,
  related: /关联交易情况|关联方交易|关联方及关联交易|关联担保/,
  liabilities: /或有事项|重大承诺事项|未决诉讼|受限资产|所有权或使用权受到限制/,
  solvencyNote: /综合偿付能力充足率|核心偿付能力充足率|综合成本率/,
  development: /研发投入资本化|开发支出|研发管线|研发投入情况/,
}
export function noteExcerpts(pages: string[], item: ResearchEvent, url: string) {
  const texts = pages.map(normalize)
  const heading = (pattern: RegExp) =>
    pages.findIndex((text, i) => i > 2 && pattern.test(text.replace(/[ \t]/g, '')) && !/\.{4}/.test(text))
  const start = heading(
    /(?:^|\n)\s*(?:[一二三四五六七八九十]+、\s*)?(?:重要会计政策[及和]会计估计|财务报表的编制基础|财务报表附注|合并报表项目注释|财务报告附注|合并财务报表项目注释)/,
  )
  const entriesStart = heading(/(?:合并报表项目注释|合并财务报表项目注释|合并财务报表主要项目注释)/)
  const end = heading(/母公司财务报表主要项目注释/)
  const entries: Citation[] = []
  for (const [topic, match] of Object.entries(notes)) {
    const from =
      topic === 'audit' || topic === 'solvencyNote' || topic === 'development'
        ? 1
        : topic === 'recognition'
          ? start
          : Math.max(start, entriesStart)
    if (from < 0) continue
    const candidates = texts
      .map((text, index) => ({ text, index, offset: text.search(match) }))
      .filter(
        ({ index, offset, text }) =>
          index >= from &&
          (end < from || index < end) &&
          offset >= 0 &&
          text.length > 100 &&
          !/\.{6}/.test(text),
      )
    const score = ({ text, offset }: { text: string; offset: number }) => {
      const near = text.slice(offset, offset + 500)
      return (
        Number(/单位|人民币/.test(near)) +
        Number(/本期发生额|期末余额|上期发生额/.test(near)) * 2 +
        Number(/\d,\d{3}/.test(near)) +
        Number(topic === 'related' && /关联交易情况|关联交易内容/.test(near)) * 5
      )
    }
    const candidate = candidates
      .sort((a, b) => score(b) - score(a))
      .find(({ text, offset }) => {
        const heading = text.slice(offset, offset + 30)
        return !heading.includes('不适用') || /[√✓☑]\s*适用/.test(heading)
      })
    if (!candidate) continue
    const { text, index, offset } = candidate
    entries.push({
      id: 'note-' + topic,
      source: 'filingExcerpt',
      date: item.date,
      url: url + '#page=' + (index + 1),
      topic,
      page: index + 1,
      detail: item.title + ' · ' + excerpt(text, offset),
    })
  }
  return entries
}
const isFiling = (item: ResearchEvent) =>
  /\d{4}年(?:半年度|年度|度)报告(?:全文)?(?:[（(][^()（）]*[）)])?$/.test(item.title.trim()) &&
  !/摘要|英文|取消|提示|延期|更正公告|关于/.test(item.title)
const quarterPattern = /(\d{4})年第?([一三13])季度报告(?:全文)?(?:[（(][^()（）]*[）)])?$/
function quarterMatches(item: ResearchEvent, period: string) {
  const match = item.title.trim().match(quarterPattern)
  return (
    !!match &&
    !/关于|摘要|英文|取消/.test(item.title) &&
    match[1] + (/[一1]/.test(match[2]) ? '-03-31' : '-09-30') === period
  )
}
async function filingIndex(code: string) {
  const query = new URLSearchParams({
    sr: '-1',
    page_size: '100',
    page_index: '1',
    ann_type: 'A',
    client_source: 'web',
    stock_list: code.slice(0, 6),
    f_node: '1',
    s_node: '0',
  })
  const { data } = await json('https://np-anotice-stock.eastmoney.com/api/security/ann?' + query)
  const items: ResearchEvent[] = (data?.list ?? [])
    .filter((entry: { codes?: { stock_code: string }[] }) =>
      entry.codes?.some((s) => s.stock_code === code.slice(0, 6)),
    )
    .map((entry: { art_code: string; title: string; notice_date: string }) => ({
      id: entry.art_code,
      title: entry.title,
      date: String(entry.notice_date).slice(0, 10),
    }))
  return items.filter(eligibleEvent)
}
async function announcementBody(code: string, item: ResearchEvent): Promise<Citation[]> {
  const query = new URLSearchParams({
    art_code: item.id,
    client_source: 'web',
    page_index: '1',
  })
  const { data } = await json('https://np-cnotice-stock.eastmoney.com/api/content/ann?' + query)
  if (
    data?.art_code !== item.id ||
    !data.security?.some((s: { stock: string }) => s.stock === code.slice(0, 6)) ||
    typeof data.notice_content !== 'string'
  )
    return []
  const excerpt = data.notice_content.replace(/\s+/g, ' ').trim()
  if (!excerpt) return []
  const offset = excerpt.search(/重要内容提示|风险提示|特别提示|本次|审议通过/)
  const start = offset > 0 ? offset : 0
  return [
    {
      id: 'body-' + item.id,
      source: 'announcementBody',
      date: item.date,
      detail: item.title + ' · ' + excerpt.slice(start, start + 640),
      url: item.url,
      page: 1,
    },
  ]
}
const eligibleEvent = (item: ResearchEvent) =>
  /^AN\d+$/.test(item.id) && /^\d{4}-\d\d-\d\d$/.test(item.date) && item.date <= date()
const highlights = {
  changeReason: /主要会计数据.{0,22}变动.{0,8}原因|变动原因|变动说明/,
  channelNote: /按销售渠道|直销.{0,10}批发|分渠道/,
  bankCredit: /信用成本.{0,12}[%％]|不良贷款余额.{0,50}拨备覆盖率/,
  interestNote: /净利息收入.{0,80}生息资产|净利息收益率.{0,70}环比/,
  retailCredit: /零售贷款.{0,60}不良|信用减值损失.{0,120}零售贷款/,
  costNote: /营业成本.{0,80}(?:随收入|增长原因|主要系)/,
}
export function currentExcerpts(pages: string[], item: ResearchEvent, url: string): Citation[] {
  const texts = pages.map(normalize)
  return Object.entries(highlights).flatMap(([topic, regex]) => {
    const index = texts.findIndex((t) => regex.test(t) && !/[.]{5}/.test(t))
    if (index < 0) return []
    const text = texts[index],
      offset = text.search(regex)
    return [
      {
        id: 'current-' + topic,
        source: 'filingExcerpt',
        topic,
        date: item.date,
        page: index + 1,
        url: url + '#page=' + (index + 1),
        detail: item.title + ' · ' + excerpt(text, offset),
      },
    ]
  })
}

export function matchesIssuer(pages: string[], code: string, item: ResearchEvent) {
  const ticker = code.slice(0, 6)
  const intro = pages.slice(0, 12).join('\n').replace(/[ \t]/g, '')
  const name = item.title.split(/[:：]/, 1)[0].replace(/\s/g, '')
  const identified = /(?:证券|股票|公司)(?:代码|代碼)[：:]?(?:[A-Z]+)?(\d{6})/.exec(intro)
  if (identified && /^[03689]/.test(identified[1]) && identified[1] !== ticker) return false
  return (
    new RegExp('(?<![0-9])' + ticker + '(?![0-9])').test(intro) &&
    (identified?.[1] === ticker || (name.length >= 2 && intro.includes(name)))
  )
}

async function documentPages(
  code: string,
  item: ResearchEvent,
  issues: FilingIssue[],
  quarter: boolean,
  capture?: (pages: string[], url: string) => void,
) {
  const url = 'https://pdf.dfcfw.com/pdf/H2_' + item.id + '_1.pdf'
  const pages = await downloadPdf(url).catch(() => null)
  const failure = (reason: FilingIssue['reason']) => {
    issues.push({ title: item.title, reason, url })
    return []
  }
  if (!pages) return failure('fileUnavailable')
  if (!pages.some((p) => (p.match(/[一-龥]/g)?.length ?? 0) > 60)) return failure('noText')
  if (!matchesIssuer(pages, code, item)) return failure('issuerMismatch')
  capture?.(pages, url)
  const result = quarter ? currentExcerpts(pages, item, url) : noteExcerpts(pages, item, url)
  return result.length ? result : failure('noMatch')
}
const importance = (item: ResearchEvent) =>
  Number(/经营数据|业绩预|业绩快|重大|减值|关联交易|诉讼|担保|违约|风险提示|利润分配/.test(item.title))
export async function quarterReport(code: string, events: ResearchEvent[], period: string) {
  const issues: FilingIssue[] = []
  const match = (item: ResearchEvent) => quarterMatches(item, period)
  const current =
    events.filter(eligibleEvent).find(match) ?? (await filingIndex(code).catch(() => [])).find(match)
  let table: VerifiedTable | undefined
  const items = current
    ? await documentPages(code, current, issues, true, (pages, url) => {
        const amounts = filingAmounts(pages, period)
        if (amounts) table = { ...amounts, disclosed: current.date, url }
      })
    : []
  return { items, issues, table }
}
export async function filingEvidence(
  code: string,
  events: ResearchEvent[],
  period = '',
  issues: FilingIssue[] = [],
  cachedQuarter?: Awaited<ReturnType<typeof quarterReport>>,
) {
  const eligible = events.filter(eligibleEvent)
  const quarter = /-(03|09)-/.test(period)
  const match = (item: ResearchEvent) => quarterMatches(item, period)
  const needIndex = !eligible.some(isFiling) || (quarter && !cachedQuarter && !eligible.some(match))
  const index = needIndex ? await filingIndex(code).catch(() => []) : []
  const filings = [...eligible, ...index].sort((a, b) => b.date.localeCompare(a.date))
  if (cachedQuarter) issues.push(...cachedQuarter.issues)
  const current = quarter && !cachedQuarter ? filings.find(match) : undefined
  const notes = filings.find(isFiling)
  const bodies = eligible
    .filter((item) => !isFiling(item) && !quarterPattern.test(item.title))
    .sort((a, b) => importance(b) - importance(a) || b.date.localeCompare(a.date))
    .slice(0, 2)
    .map(async (item) => {
      const body = await announcementBody(code, item).catch(() => [])
      if (body.length || !period) return body
      const url = 'https://pdf.dfcfw.com/pdf/H2_' + item.id + '_1.pdf'
      const pages = await downloadPdf(url).catch(() => null)
      if (!pages || !matchesIssuer(pages, code, item)) return []
      const first = normalize(pages[0])
      if (first.length < 80) return []
      return [
        {
          id: 'body-' + item.id,
          source: 'announcementBody',
          date: item.date,
          page: 1,
          url,
          detail: item.title + ' · ' + first.slice(0, 700),
        },
      ]
    })
  const results = await Promise.all([
    current ? documentPages(code, current, issues, true) : (cachedQuarter?.items ?? []),
    notes ? documentPages(code, notes, issues, false) : [],
    ...bodies,
  ])
  return results.flat()
}
