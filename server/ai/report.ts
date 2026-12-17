import { marked } from 'marked'
import { parseFragment, serialize, type DefaultTreeAdapterTypes as Tree } from 'parse5'
import type { Entity } from '../store.js'
import { reportTags } from '../../shared/report.js'

const tags = new Set(reportTags)

function clean(node: Tree.ParentNode, depth = 0) {
  node.childNodes = node.childNodes.filter((child) => {
    if ('value' in child) return true
    if (!('tagName' in child) || !tags.has(child.tagName) || depth >= 40) return false
    child.attrs = child.attrs.filter(
      (attr) => child.tagName === 'a' && attr.name === 'href' && /^https?:\/\//i.test(attr.value),
    )
    clean(child, depth + 1)
    return true
  })
}

function hasText(node: Tree.Node): boolean {
  if ('value' in node) return Boolean(node.value.trim())
  return 'childNodes' in node && node.childNodes.some(hasText)
}

export function sanitizeReport(content: string) {
  const source = content
    .trim()
    .replace(/^```(?:html|markdown)?\s*([\s\S]*?)\s*```$/i, '$1')
    .trim()
  // Older records and some providers still supply Markdown.
  const markup = /^<[a-z!]/i.test(source) ? source : marked.parse(source, { async: false, breaks: true })
  const fragment = parseFragment(markup)
  clean(fragment)
  return { html: serialize(fragment).trim(), hasText: hasText(fragment) }
}

export function htmlRecord(row: Entity): Entity {
  if (row.reportFormat === 'html' || row.status !== 'COMPLETED') return row
  return { ...row, analysisResult: sanitizeReport(row.analysisResult ?? '').html }
}
