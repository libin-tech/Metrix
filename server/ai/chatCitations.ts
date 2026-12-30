import type { ChatSource } from '../../shared/chat.js'

const scales: Record<string, number> = { 元: 1, cny: 1, 万元: 1e4, 亿元: 1e8, 'million cny': 1e6 }
// Check explicit units only. Dates, ticker codes and bare numbers are not financial assertions.
function amounts(text: string) {
  const values = new Map<string, string>()
  for (const match of text
    .replaceAll('−', '-')
    .replaceAll('**', '')
    .replace(/(?<=\d),(?=\d{3}\b)/g, '')
    .replace(/(?:净流出|净流出额为|net outflow(?: of)?)\s*(?=\d)/gi, '-')
    .replace(/(?<!涨)(?:下跌|下降|减少|跌幅|跌|\bdown|\bfell(?: by)?)\s*(?=\d+(?:\.\d+)?\s*[%％])/gi, '-')
    .matchAll(/([+-]?\d+(?:\.\d+)?)\s*(%|％|×|倍|亿元|万元|元|million cny|cny)/gi)) {
    const unit = match[2].toLowerCase()
    const kind = scales[unit] ? 'CNY' : /[%％]/.test(unit) ? '%' : '×'
    values.set(kind + Number((Number(match[1]) * (scales[unit] ?? 1)).toPrecision(12)), match[0])
  }
  return values
}

const basisPatterns = {
  quarter: /单季(?:度)?|\bsingle quarter\b/i,
  cumulative: /累计|\bytd\b|year.to.date/i,
  ttm: /滚动十二个月|\bttm\b/i,
}
function checkBasis(line: string, cited: ChatSource[], issues: Set<string>) {
  const clean = line.replaceAll('**', '').replaceAll('−', '-')
  for (const match of clean.matchAll(
    /(?:上涨|涨幅|增加|上升|增长|rose by|up by)\s*-\d+(?:\.\d+)?\s*[%％]|(?:下跌|跌幅|下降|减少|fell by|down by)\s*\+\d+(?:\.\d+)?\s*[%％]/gi,
  ))
    issues.add(match[0])
  const charts = cited.flatMap((source) => source.datasets ?? [])
  for (const [key, pattern] of Object.entries(basisPatterns)) {
    const basis = clean.match(pattern)
    const statements = charts.filter((c) => c.mode)
    if (!basis || !statements.length || statements.some((c) => c.mode === key)) continue
    if (key === 'ttm' && /市盈率|市现率|\bP\/?E\b|PCF/i.test(clean)) continue
    if (amounts(clean).size) issues.add(basis[0])
  }
  for (const match of clean.matchAll(
    /(相关系数|相关性|correlation|\bZ(?:[- ]?score|\s*分数|\s*值)?)\s*(?:为|是|约|is|=|[:：])?\s*([+-]?\d+(?:\.\d+)?)/gi,
  )) {
    const key = /^z/i.test(match[1]) ? 'spreadZ' : 'correlation'
    if (
      !charts.some((c) => c.metrics[key] != null && Number(c.metrics[key]!.toFixed(2)) === Number(match[2]))
    )
      issues.add(match[0])
  }
}

export function checkChatCitations(text: string, sources: ChatSource[]) {
  const facts = new Map(
    sources
      .filter((source) => source.facts.length)
      .map((source) => [String(source.id), amounts(source.facts.join('\n'))]),
  )
  let linked = false
  const issues = new Set<string>()
  const content = text
    .split('\n')
    .map((line) => {
      const references: string[] = []
      const cleaned = line.replace(/\[(\d+)\](?!\()/g, (marker, id) => {
        if (!facts.has(id)) {
          issues.add(marker)
          return ''
        }
        references.push(id)
        linked = true
        return marker
      })
      checkBasis(
        cleaned,
        sources.filter((s) => references.includes(String(s.id))),
        issues,
      )
      for (const [value, raw] of amounts(cleaned)) {
        if (!references.some((id) => facts.get(id)?.has(value))) issues.add(raw)
      }
      return cleaned.trimEnd()
    })
    .join('\n')
  return {
    content,
    citationWarning: !!issues.size || (!!facts.size && !linked),
    citationIssues: [...issues].slice(0, 8),
  }
}
