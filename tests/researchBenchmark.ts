import { reviewInstructions } from '../server/ai/researchPolicy.js'
import { blindForm } from './researchBlindForm.js'
import { existsSync, readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { Store } from '../server/store.js'
import { Models } from '../server/ai/model.js'
import { Config } from '../server/config.js'
import { researchMessages } from '../server/ai/researchBrief.js'
import type { SavedBrief } from '../shared/researchBrief.js'
import {
  prepareCases,
  blindPackets,
  pairedSchedule,
  ratings,
  runObservation,
  scoreEvaluation,
  fingerprint,
  type Snapshot,
  type Grade,
  type Case,
  type Observation,
} from './researchEvaluation.js'

const [action, folder, arg, configDir = 'data'] = process.argv.slice(2)
if (!folder) throw Error('请指定独立的盲评工作目录')
const file = (name: string) => join(folder, name)
const load = <T>(name: string): T => JSON.parse(readFileSync(file(name), 'utf8'))
const create = (name: string, data: unknown) =>
  writeFileSync(file(name), JSON.stringify(data, null, 2), { flag: 'wx', mode: 0o600 })
function savedCases(path: string): Snapshot[] {
  const db = new DatabaseSync(path, { readOnly: true })
  try {
    return db
      .prepare(
        "SELECT scope,snapshot FROM briefVersions WHERE scope LIKE 'research-brief:%:balanced' ORDER BY id",
      )
      .all()
      .map((row) => {
        const [, code, locale] = String(row.scope).split(':')
        const { context, created, sector, sources, evidence }: SavedBrief = JSON.parse(String(row.snapshot))
        return {
          code,
          asOf: created.slice(0, 10),
          locale,
          perspective: 'balanced',
          context: {
            ...context,
            evidence,
            diagnosis: {
              industry: context.classification.join('/'),
              sector: sector ?? 'unknown',
              periods: sources,
              missing: [],
            },
          },
        }
      })
  } finally {
    db.close()
  }
}
function prepare() {
  const input = arg?.endsWith('.json')
    ? JSON.parse(readFileSync(arg, 'utf8'))
    : savedCases(arg ?? 'data/metrix.db')
  const cases = prepareCases(input)
  if (!cases.length) throw Error('没有可评估的综合快照')
  mkdirSync(folder, { mode: 0o700 })
  create('private.json', cases)
  const packets = blindPackets(cases)
  create('blind.json', packets)
  writeFileSync(file('blind.html'), blindForm(packets), { flag: 'wx', mode: 0o600 })
  console.log('匿名样本', cases.length, '仅将 blind.html 交给独立评审人，将导出的 blind.json 放回该批次目录。')
}
const history = (name = 'runs.jsonl'): Observation[] =>
  existsSync(file(name))
    ? readFileSync(file(name), 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line))
    : []
function plan() {
  const cases = load<Case[]>('private.json')
  const schedule = pairedSchedule(cases, Number(arg ?? 2))
  const prompts = cases.map(({ code, locale, context, asOf }) =>
    ['previous', 'current'].map((arm) =>
      fingerprint(
        researchMessages(
          context,
          'balanced',
          locale,
          code,
          undefined,
          arm === 'previous' ? 'previous' : 'current',
          asOf,
        ),
      ),
    ),
  )
  console.log(
    '独立生成数',
    schedule.length,
    '单次完整执行含复核的请求上限',
    schedule.reduce((sum, job) => sum + (job.arm === 'current' ? 3 : 2), 0),
  )
  return { cases, schedule, prompts }
}
function gradeBook(cases: Case[]) {
  const grades = load<Grade[]>('blind.json').map(({ id, conclusion, materialRisk }) => ({
    id,
    conclusion,
    materialRisk,
  }))
  ratings(cases, grades)
  return grades
}
async function online() {
  const { cases, schedule, prompts } = plan()
  const grades = gradeBook(cases)
  if (!existsSync(join(configDir, 'metrix.db')) || !existsSync(join(configDir, 'secret.key')))
    throw Error('找不到本机模型配置')
  const db = new Store(configDir)
  try {
    const models = new Models(new Config(db)),
      model = models.current()
    const manifest = {
      model: model.modelName,
      gradeHash: fingerprint([cases, grades]),
      hash: fingerprint([
        cases,
        grades,
        prompts,
        reviewInstructions,
        schedule,
        model.modelType,
        model.apiBaseUrl,
        model.temperature,
        model.maxTokens,
      ]),
    }
    if (!existsSync(file('lock.json'))) create('lock.json', manifest)
    if (fingerprint(manifest) !== fingerprint(load('lock.json')))
      throw Error('快照、评审、模型或提示已变，请新建批次')
    const past = history()
    for (const { id, arm, round } of schedule) {
      if (past.some((r) => r.id === id && r.arm === arm && r.round === round)) continue
      const sample = cases.find((c) => c.id === id)!
      const result = await runObservation(models, model, sample, arm, round)
      const limited = result.stats?.failures.includes('limit') || result.failure === 'limit'
      const name =
        limited && !result.conclusion && result.failure !== 'pendingReview' ? 'limits.jsonl' : 'runs.jsonl'
      appendFileSync(file(name), JSON.stringify(result) + '\n', { mode: 0o600 })
      if (limited) throw Error('网关限流，本批已暂停。额度恢复后可用同一命令续跑。')
    }
  } finally {
    db.sql.close()
  }
}
function score() {
  const cases = load<Case[]>('private.json'),
    grades = gradeBook(cases),
    runs = history()
  const lock = load<{ gradeHash: string; model: string }>('lock.json')
  if (runs.some((r) => r.model !== lock.model)) throw Error('模型与批次不符')
  if (fingerprint([cases, grades]) !== lock.gradeHash) throw Error('快照或盲评分已被修改')
  const scores = scoreEvaluation(cases, grades, runs)
  const pauses = history('limits.jsonl')
  const interruptedRequests = pauses.reduce((n, o) => n + (o.stats?.attempts ?? 1), 0)
  console.log(
    JSON.stringify(
      { ...scores, interruptedRequests, totalRequests: scores.requests + interruptedRequests },
      null,
      2,
    ),
  )
}
const commands: Record<string, () => unknown> = { prepare, plan, online, score }
if (!Object.hasOwn(commands, action)) throw Error('请选择 prepare、plan、online 或 score')
await commands[action]()
