import { makeApp } from './app.js'
const { app } = await makeApp()
process.once('SIGTERM', () => void app.close())
process.once('SIGINT', () => void app.close())
await app.listen({ host: process.env.HOST || '127.0.0.1', port: Number(process.env.PORT || 8080) })
