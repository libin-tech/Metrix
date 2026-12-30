import Fastify from 'fastify'
import websocket from '@fastify/websocket'
import assets from '@fastify/static'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { ZodError } from 'zod'
import { Store } from './store.js'
import { Config } from './config.js'
import { routes, Problem, requireValue, reason } from './core.js'
import { Fuyao } from './market/fuyao.js'
import { Market } from './market/market.js'
import { registerResearch } from './market/research.js'
import { registerWatchlist } from './watchlist.js'
import { Portfolio } from './portfolio.js'
import { Models } from './ai/model.js'
import { registerBrief } from './ai/researchBrief.js'
import { Jobs } from './ai/jobs.js'
import { ChatTools } from './ai/chatTools.js'
import { Chat } from './ai/chat.js'
import { Quant } from './quant/index.js'

export async function makeApp(dir = process.env.DATA_DIR || 'data', run = true) {
  const app = Fastify({
    logger: run,
    logController: new Fastify.LogController({ disableRequestLogging: true }),
    bodyLimit: 1024 * 1024,
  })
  const db = new Store(dir),
    config = new Config(db),
    fu = new Fuyao(config, db),
    portfolio = new Portfolio(db, fu)
  const market = new Market(db, fu, portfolio),
    models = new Models(config),
    jobs = new Jobs(db, market, models)
  const quant = new Quant(db, market, models, portfolio, dir)
  const route = routes(app)
  db.logs.register(app, route)
  app.addHook('onRequest', async (req, reply) => {
    const origin = req.headers.origin
    requireValue(
      !origin || (/^https?:\/\//.test(origin) && new URL(origin).host === req.headers.host),
      '禁止跨域访问',
      403,
    )
    if (req.url.startsWith('/api/')) reply.header('Cache-Control', 'no-store')
    reply.header('X-Content-Type-Options', 'nosniff').header('X-Frame-Options', 'DENY')
  })
  app.setErrorHandler((e: Error, req, reply) => {
    db.logs.failure(req, e)
    const code =
      e instanceof Problem
        ? e.status
        : e instanceof ZodError
          ? 400
          : Number((e as RowError).statusCode) || 500
    if (code === 500) req.log.error({ path: req.routeOptions.url, error: e.name }, 'Request failed')
    const message = e instanceof ZodError ? '参数不正确 ' + e.issues[0].path.join('.') : reason(e)
    reply.code(code).send({ code, message, data: null, timestamp: Date.now() })
  })
  await app.register(websocket, { options: { maxPayload: 16384 } })
  app.get('/health', async () => ({ status: 'ok' }))
  app.get('/ready', async () => {
    db.sql.prepare('SELECT 1').get()
    return { status: 'ready', marketConfigured: fu.configured() }
  })
  const research = registerResearch(route, market, db)
  const chatTools = new ChatTools(market, portfolio, research.feeds, quant.priceSpread)
  const chat = new Chat(db, models, fu, chatTools, quant)
  registerBrief(route, research, db, models)
  config.register(route, () => {
    market.reset()
    research.reset()
    chatTools.clear()
  })
  registerWatchlist(route, db, fu, quant.repository)
  portfolio.register(route)
  market.register(app, route)
  models.register(route)
  jobs.register(route)
  chat.register(app, route)
  quant.register(route)
  const root = resolve('dist/web')
  if (existsSync(resolve(root, 'index.html'))) {
    await app.register(assets, { root })
    app.setNotFoundHandler((req, reply) => {
      if (req.method === 'GET' && !req.url.startsWith('/api/') && req.headers.accept?.includes('text/html'))
        return reply.sendFile('index.html')
      return reply.code(404).send({ code: 404, message: 'Not found' })
    })
  }
  app.addHook('preClose', async () => {
    chat.close()
    await quant.close()
    jobs.close()
    market.rotation.reset()
    fu.reset()
  })
  app.addHook('onClose', async () => db.sql.close())
  if (run) {
    market.reset()
    jobs.start()
    quant.start()
    chat.start()
  }
  return { app, db, market, models, portfolio, jobs, quant, chat }
}
type RowError = Error & { statusCode?: number }
