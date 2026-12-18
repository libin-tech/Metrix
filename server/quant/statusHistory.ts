import { remote, requireValue } from '../core.js'

export const isRiskName = (name: string) => /^[SG]?\*?ST/i.test(name.normalize('NFKC').replace(/\s/g, ''))

export function riskStatusWithName(status: unknown, name?: unknown): boolean | null {
  if (status === true || (typeof name === 'string' && isRiskName(name))) return true
  return status === false ? false : null
}

export async function sinaNameHistory(code: string, signal: AbortSignal) {
  const ticker = code.slice(0, 6)
  const url = `https://vip.stock.finance.sina.com.cn/corp/go.php/vCI_CorpInfo/stockid/${ticker}.phtml`
  const response = await remote(url, { signal })
  const html = new TextDecoder('gb18030').decode(await response.arrayBuffer())
  const title = html.match(/<title>\s*([^<]+?)\((\d{6})\)公司资料_新浪财经_新浪网\s*<\/title>/i)
  const names = html.match(/证券简称更名历史[：:]\s*<\/td>\s*<td[^>]*>([^<]*)<\/td>/i)
  requireValue(title?.[2] === ticker && names && html.includes('公司名称：'), '新浪证券简称历史缺失', 502)
  const name = title[1].trim()
  return {
    code,
    name,
    names: names[1]
      .replace(/&nbsp;/g, ' ')
      .trim()
      .split(/\s+/)
      .filter(Boolean),
  }
}
