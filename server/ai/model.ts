import { requireValue, type Route } from '../core.js'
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
  register(route: Route) {
    route('POST', 'ai-model/test', async ({ body }) => {
      const parsed = testSchema.parse(body)
      const model = aiSchema.parse(this.config.resolve('ai-model', parsed, parsed.id))
      const start = Date.now()
      await this.run([{ role: 'user', content: 'Reply OK' }], { model })
      return { modelName: model.modelName, elapsedMs: Date.now() - start }
    })
  }
}
