import { requireValue, type Row } from '../core.js'
import { json } from '../market/sources.js'

export async function cnindexMarketIndustry(day: string, signal: AbortSignal) {
  const body = new URLSearchParams({
    plateCode: '4',
    category: '008001',
    industry: '',
    dateStr: day,
    pageNo: '1',
    pageSize: '10000',
  })
  const response = await json('https://www.cnindex.com.cn/queryStockSylDetail', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
      Referer: 'https://www.cnindex.com.cn/module/analysis-csrc-detail.html?act_menu=3',
    },
    body,
    signal,
  })
  const records = response.data?.rows
  requireValue(
    response.code === 200 &&
      Array.isArray(records) &&
      records.length === response.data.total &&
      records.length &&
      records.every((row: Row) => row.tradeDate === day),
    '国证指数历史行业明细不完整',
    502,
  )
  return records.flatMap((row: Row) => {
    const ticker = String(row.stockCode),
      name = String(row.stockName ?? '').trim()
    const market = /^6\d{5}$/.test(ticker)
      ? 'SH'
      : /^[03]\d{5}$/.test(ticker)
        ? 'SZ'
        : /^(?:[48]\d{5}|92\d{4})$/.test(ticker)
          ? 'BJ'
          : ''
    const industry = row.industryName3 || row.industryName2 || row.industryName1
    if (!market || !name || typeof industry !== 'string' || !industry.trim()) return []
    const pe = Number(row.dynamicPE)
    return [
      {
        code: `${ticker}.${market}`,
        name,
        industry: industry.trim(),
        pe: Number.isFinite(pe) && pe > 0 ? pe : null,
      },
    ]
  }) as { code: string; name: string; industry: string; pe: number | null }[]
}
