import { marked } from 'marked'
import { parseFragment, serialize, serializeOuter, type DefaultTreeAdapterTypes as Tree } from 'parse5'
import type { Entity } from '../store.js'
import { reportTags } from '../../shared/report.js'

const tags = new Set(reportTags)
const lineBreaks = new Set('h1 h2 h3 h4 h5 h6 p br hr li tr div section blockquote pre'.split(' '))

function clean(node: Tree.ParentNode, depth = 0): Tree.Element | undefined {
  let paragraph: Tree.Element | undefined
  node.childNodes = node.childNodes.filter((child) => {
    if ('value' in child) return true
    if (!('tagName' in child) || !tags.has(child.tagName) || depth >= 40) return false
    child.attrs = child.attrs.filter(
      (attr) => child.tagName === 'a' && attr.name === 'href' && /^https?:\/\//i.test(attr.value),
    )
    const nested = clean(child, depth + 1)
    paragraph ??= child.tagName === 'p' && plainText(child).trim() ? child : nested
    return true
  })
  return paragraph
}

function plainText(node: Tree.Node): string {
  if ('value' in node) return node.value
  if (!('childNodes' in node)) return ''
  const text = node.childNodes.map(plainText).join('')
  if (node.nodeName === 'td' || node.nodeName === 'th') return text + '\t'
  return lineBreaks.has(node.nodeName) ? text + '\n' : text
}

export function reportText(html: string) {
  return plainText(parseFragment(html))
    .replace(/\n\s*\n/g, '\n')
    .trim()
}

export function reportParts(content: string) {
  const source = content
    .trim()
    .replace(/^```(?:html|markdown)?\s*([\s\S]*?)\s*```$/i, '$1')
    .trim()
  // Older records and some providers still supply Markdown.
  const html = /^<[a-z!]/i.test(source) ? source : marked.parse(source, { async: false, breaks: true })
  const fragment = parseFragment(html)
  const paragraph = clean(fragment) ?? fragment.childNodes.find((node) => plainText(node).trim())
  const detail = serialize(fragment).trim()
  const core = paragraph ? serializeOuter(paragraph) : ''
  const text = paragraph ? plainText(paragraph).trim().replace(/\s+/g, ' ') : ''
  const summary = Array.from(text).slice(0, 20).join('')
  return { detail, core, summary }
}

export function readAnalysisOverview(row: Entity) {
  try {
    return JSON.parse(row.analysisOverview || '{}')
  } catch {
    return null
  }
}

export function htmlRecord(row: Entity): Entity {
  if (row.reportFormat === 'html' || row.status !== 'COMPLETED') return row
  const report = reportParts(row.analysisResult ?? row.detail ?? '')
  if (row.detail) return { ...row, detail: report.detail, coreSummary: report.core, summary: report.summary }
  const analysis = { ...row, analysisResult: report.detail }
  const overview = readAnalysisOverview(row)
  if (!overview) return analysis
  return { ...analysis, analysisOverview: JSON.stringify({ ...overview, coreInsight: report.core }) }
}
