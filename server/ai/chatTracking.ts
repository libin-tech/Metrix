import { z } from 'zod'
import { id, requireValue, stamp, type Route } from '../core.js'
import type { Store } from '../store.js'
import type { Quant } from '../quant/index.js'
import {
  metricIdentity,
  trackingSnapshot,
  type ResearchCheck,
  type ResearchTracking,
  type TrackableAnswer,
} from '../../shared/chat.js'
import { runScreen } from './chatScreen.js'
import type { ChatTools } from './chatTools.js'

export class ChatTracking {
  private timer?: NodeJS.Timeout
  private active = new Map<number, AbortController>()
  private closed = false
  constructor(
    private db: Store,
    private quant: Quant,
    private tools: ChatTools,
  ) {}

  start() {
    const tick = () =>
      this.tick().catch((error) => {
        if (!this.closed) this.db.logs.background('chat-tracking', error)
      })
    this.timer = setInterval(tick, 15 * 60_000)
    this.timer.unref()
    void tick()
  }
  close() {
    this.closed = true
    clearInterval(this.timer)
    for (const ctrl of this.active.values()) ctrl.abort()
  }
  async tick(now = stamp()) {
    const day = now.slice(0, 10)
    if (this.closed || now.slice(11, 16) < '16:00' || [0, 6].includes(new Date(day).getUTCDay())) return
    const due = this.db
      .chatResearch()
      .filter((row) => row.tracking && String(row.checked ?? '') < day + ' 16:00')
    if (!due.length || !(await this.quant.isTradingDay())) return
    for (const row of due) {
      if (this.closed) return
      const key = Number(row.id)
      if (this.active.has(key)) continue
      await this.refresh(key, now).catch((error) => {
        if (!this.closed) this.db.logs.background('chat-tracking', error)
      })
    }
  }
  private async read(answer: TrackableAnswer, checked: string, signal: AbortSignal) {
    const baseline = trackingSnapshot(answer, checked)
    requireValue(baseline, '当前研究没有可跟踪的数据')
    if (answer.screen) {
      const screen = await runScreen(this.quant, answer.screen.strategy)
      const snapshot = trackingSnapshot({ screen }, checked)
      requireValue(snapshot?.asOf && snapshot.asOf >= baseline.asOf!, '量化数据缺失或过期')
      return snapshot
    }
    const scope = answer.scope!
    const sources = await this.tools.collect(scope, false, signal, () => {})
    const current = trackingSnapshot({ scope, sources }, checked)
    const available = new Map(current?.metrics?.map((item) => [metricIdentity(item), item]))
    const metrics = baseline.metrics!.map((item) => {
      const latest = available.get(metricIdentity(item))
      requireValue(latest && latest.asOf >= item.asOf, '跟踪指标缺失或过期')
      return latest
    })
    return { checked, metrics }
  }
  async refresh(key: number, checked = stamp()) {
    const record = this.db.get('chat-research', key)
    const tracking: ResearchTracking = record.tracking
    requireValue(tracking?.enabled && !this.closed, '尚未开启跟踪')
    requireValue(!this.active.has(key), '正在跟踪更新', 409)
    const controller = new AbortController()
    this.active.set(key, controller)
    try {
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(120000)])
      const check: ResearchCheck = await this.read(record.messages[1], checked, signal).catch(() => ({
        checked,
        failed: true,
      }))
      controller.signal.throwIfAborted()
      const updated = { enabled: true, history: [check, ...tracking.history].slice(0, 20) }
      this.db.update('chat-research', key, { tracking: updated })
      return updated
    } finally {
      this.active.delete(key)
    }
  }
  register(route: Route) {
    route('PUT', 'chat/research/:id/tracking', ({ params, body }) => {
      const key = id.parse(params.id)
      const { action } = z.object({ action: z.enum(['start', 'refresh', 'stop']) }).parse(body)
      if (action === 'refresh') return this.refresh(key)
      const record = this.db.get('chat-research', key)
      requireValue(trackingSnapshot(record.messages[1], record.createTime), '当前研究没有可跟踪的数据')
      this.active.get(key)?.abort()
      const tracking = { enabled: action === 'start', history: record.tracking?.history ?? [] }
      this.db.update('chat-research', key, { tracking })
      return tracking
    })
    route('DELETE', 'chat/research/:id', ({ params }) => {
      const key = id.parse(params.id)
      this.active.get(key)?.abort()
      this.db.remove('chat-research', key)
    })
  }
}
