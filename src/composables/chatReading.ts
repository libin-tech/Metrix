export function stockCompletion(text: string, caret: number) {
  const left = text.slice(0, caret)
  const term = left.split(/[\s,，、和与跟及@]|对比|比较|分析|看看|加上|查询|加入|去掉|剔除|查看/u).at(-1)
  if (!term || !/^(?:[\u4e00-\u9fff]{2,6}|\d{2,6})$/u.test(term)) return
  const offset = caret - term.length
  return { term, start: left[offset - 1] === '@' ? offset - 1 : offset, end: caret }
}

export function splitConclusion(content: string) {
  const breakAt = content.search(/\n\s*\n/)
  const prose = !/^(?:#|[-*+] |\d+\. |\x60|~|\||>| {4})/m.test(
    content.slice(0, breakAt < 0 ? undefined : breakAt),
  )
  if (!prose) return { lead: '', body: content }
  if (breakAt < 0) return { lead: content, body: '' }
  return { lead: content.slice(0, breakAt), body: content.slice(breakAt).trimStart() }
}

export function visibleSessions<T extends { sessionName: string }>(sessions: T[], search: string) {
  const query = search.trim().toLowerCase()
  return sessions.filter((session) => session.sessionName.toLowerCase().includes(query))
}
