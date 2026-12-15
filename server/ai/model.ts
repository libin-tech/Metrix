import { createHmac } from 'node:crypto'
import { remote, requireValue, type Row, type Route } from '../core.js'
import { aiSchema, testSchema, type Config } from '../config.js'
import { generate, type Message, type Generation } from './protocols.js'
export type { Message } from './protocols.js'

export class Models {
  constructor(private config: Config) {}
  current() {
    const model = this.config.active('ai-model')
    requireValue(model, '请先启用 AI 模型', 409)
    return aiSchema.parse(model)
  }
  async run(messages: Message[], options: Generation = {}) {
    return generate(options.model ?? this.current(), messages, options)
  }
  async notify(title: string, content: string) {
    const config = this.config.active('notification')
    requireValue(
      config && /^https:\/\/open\.feishu\.cn\/open-apis\/bot\/v2\/hook\/[\w-]+$/.test(config.webhookUrl),
      '请配置飞书机器人',
    )
    const timestamp = Math.floor(Date.now() / 1000).toString()
    const signing = config.secret
      ? { timestamp, sign: createHmac('sha256', timestamp + '\n' + config.secret).digest('base64') }
      : {}
    const response = await remote(config.webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...signing,
        msg_type: 'text',
        content: { text: (title + '\n' + content).slice(0, 5000) },
      }),
    })
    const result = (await response.json()) as Row
    requireValue(result.code === 0 || result.StatusCode === 0, '飞书推送失败', 502)
    return true
  }
  async extraNews(keyword: string) {
    const config = this.config.active('news-source')
    if (!config) return []
    const url = new URL(config.apiUrl)
    requireValue(url.origin === 'https://api.bochaai.com', '博查地址无效')
    const response = await remote(
      url.origin + '/v1/web-search',
      {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + config.apiKey, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: keyword + ' 最新公告', count: 6, summary: true }),
      },
      config.timeout,
    )
    const data = (await response.json()) as Row
    return (data.data?.webPages?.value ?? []).map((r: Row) => ({
      title: r.name,
      summary: r.summary ?? r.snippet,
      url: r.url,
      publishTime: r.datePublished,
      source: r.siteName,
    }))
  }
  register(route: Route) {
    route('POST', 'ai-model/test', async ({ body }) => {
      const parsed = testSchema.parse(body)
      const model = aiSchema.parse(this.config.resolve('ai-model', parsed, parsed.id))
      const start = Date.now()
      await this.run([{ role: 'user', content: 'Reply OK' }], { model })
      return { modelName: model.modelName, elapsedMs: Date.now() - start }
    })
    route('POST', 'notification/test', ({ query }) => this.notify(query.title, query.content))
  }
}
