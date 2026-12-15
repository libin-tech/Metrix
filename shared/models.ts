export const protocols = ['OPENAI', 'ANTHROPIC'] as const
export type ModelProtocol = (typeof protocols)[number]

export const modelDefaults = {
  OPENAI: { label: 'OpenAI', baseUrl: 'https://api.openai.com/v1', endpoint: '/chat/completions' },
  ANTHROPIC: { label: 'Anthropic', baseUrl: 'https://api.anthropic.com/v1', endpoint: '/messages' },
} as const
export const defaultMaxTokens = 4096

export function supportedProtocol(value: unknown): value is ModelProtocol {
  return protocols.some((protocol) => protocol === value)
}

export function modelEndpoint(protocol: ModelProtocol, baseUrl: string) {
  const base = baseUrl.trim().replace(/\/+$/, '')
  if (!URL.canParse(base)) return null
  const url = new URL(base)
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash)
    return null
  const suffix = modelDefaults[protocol].endpoint
  if (url.pathname.endsWith(suffix)) return base
  if (protocols.some((key) => url.pathname.endsWith(modelDefaults[key].endpoint))) return null
  return base + (url.pathname === '/' ? '/v1' : '') + suffix
}
