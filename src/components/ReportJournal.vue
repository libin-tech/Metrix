<template>
  <div class="journal">
    <details v-if="review" class="review" open>
      <summary>
        {{ label('sinceLast') }} ·
        <template v-if="!samePeriod || displayedPriority(review) !== displayedPriority(report)"
          >{{ label(displayedPriority(review)) }} → {{ label(displayedPriority(report)) }}</template
        ><template v-else>{{ label('sameConclusion') }}</template>
        <template v-if="review.decision && report.decision && review.decision.risk !== report.decision.risk">
          · {{ label('riskLevel') }} {{ label(review.decision.risk) }} →
          {{ label(report.decision.risk) }}</template
        >
      </summary>
      <p v-if="review.changes || !samePeriod">{{ review.changes || review.summary }}</p>
      <template v-if="review.tests?.length">
        <b>{{ label('testedConditions') }}</b>
        <p v-for="row in review.tests" :key="row.metric">
          {{ label(row.metric) }} · {{ label(row.direction) }} · {{ label(row.result) }}
          <template v-if="review.manual?.[row.metric]">
            · {{ label('manualResult') }} {{ label(review.manual[row.metric]) }}</template
          ><br />
          <small
            >{{ row.from }} {{ format(row.metric, row.baseline) }} → {{ row.due }}
            {{ format(row.metric, row.actual) }}
            <template v-if="row.disclosed">
              · {{ t('deepResearch.disclosedOn', { date: row.disclosed }) }}</template
            ></small
          >
        </p>
      </template>
      <details v-if="review.quarter?.rows.length">
        <summary>
          {{ label('quarterComparison') }} · {{ review.quarter.from }} → {{ review.quarter.date }}
        </summary>
        <p v-for="row in review.quarter.rows" :key="row.metric">
          {{ label(row.metric) }} · {{ format(row.metric, row.before) }} → {{ format(row.metric, row.now) }}
        </p>
      </details>
      <small v-if="samePeriod">{{ label(review.sameInputs ? 'sameInputs' : 'samePeriod') }}</small>
      <template v-if="!samePeriod || changes.length">
        <small>{{ label('reviewBasis') }}</small>
        <div class="scroll">
          <table>
            <thead>
              <tr>
                <th>{{ label('metric') }}</th>
                <th>{{ samePeriod ? label('oldVersion') : review.period }}</th>
                <th>{{ samePeriod ? label('newVersion') : report.period }}</th>
                <th>{{ label('movement') }}</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="key in changes" :key="key">
                <th>{{ label(key) }}</th>
                <td :data-date="review.period">{{ format(key, review.previous.values[key]) }}</td>
                <td :data-date="report.period">{{ format(key, review.current.values[key]) }}</td>
                <td :data-date="label('movement')">
                  {{ delta(key, review.previous.values[key], review.current.values[key]) }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </template>
      <small
        v-if="
          review.current.marketDate && (!samePeriod || review.current.marketDate !== review.previous.marketDate)
        "
        >{{ label('marketDates') }} {{ review.previous.marketDate || '—' }} →
        {{ review.current.marketDate }}</small
      >
      <template v-if="!samePeriod">
        <p>{{ label('priorThesis') }} · {{ review.created }}<br />{{ review.summary }}</p>
        <p>{{ label('priorRisks') }}<br />{{ review.risks }}</p>
        <p>{{ label('priorTests') }} · {{ review.due }}<br />{{ review.tracking }}</p>
      </template>
      <small v-if="!samePeriod || review.previous.checked !== review.current.checked"
        >{{ label('ruleChange') }} · {{ review.previous.checked }} → {{ review.current.checked }}</small
      >
      <p v-for="item in flags" :key="item.id">{{ label(item.state) }} · {{ label(item.id) }}</p>
    </details>
    <a-button v-if="failed" @click="load">{{ label('retry') }}</a-button>
    <template v-if="journal">
      <details class="checklist">
        <summary>
          {{ label('checklist') }} · {{ journal.tasks.filter((i) => i.state !== 'pending').length }} /
          {{ journal.tasks.length }} · {{ label('nextReview') }} {{ due }}
        </summary>
        <div v-for="(item, i) in journal.tasks" :key="i" class="task">
          <template v-if="item.condition">
            <strong>{{ label(item.condition.metric) }} · {{ label(item.condition.direction) }}</strong>
            <p>
              {{ label('baseline') }} {{ item.condition.period }} ·
              {{ format(item.condition.metric, item.condition.baseline) }} · {{ label('verifyAt') }}
              {{ item.condition.due }}
              <template v-if="item.condition.reference">
                · {{ label('scheduledDate') }} {{ item.condition.scheduled || label('pendingDate') }}</template
              >
              <template v-if="item.condition.reference"
                ><br />{{ label('sameQuarterReference') }} {{ item.condition.reference.date }} ·
                {{ format(item.condition.metric, item.condition.reference.value) }}</template
              >
            </p>
          </template>
          <p>{{ item.text }}</p>
          <slot v-if="item.condition" name="refs" :ids="[item.condition.ref]" />
          <div class="controls">
            <a-select
              v-model:value="drafts[i].state"
              :aria-label="label('taskState')"
              :options="taskStates.map((value) => ({ value, label: label(value) }))"
            />
            <a-input
              v-model:value="drafts[i].note"
              :maxlength="800"
              :aria-label="label('reviewNote')"
              :placeholder="label('reviewNote')"
            />
            <a-button :loading="saving === i" :disabled="saving != null || asking" @click="save(i)">{{
              label('saveTask')
            }}</a-button>
          </div>
          <small v-if="item.updated">{{ label(item.state) }} · {{ item.updated }}</small>
        </div>
      </details>
      <details class="questions">
        <summary>{{ label('askReport') }} · {{ journal.questions.length }}</summary>
        <small>{{ label('questionScope') }}</small>
        <div v-for="(turn, i) in journal.questions" :key="i" class="turn">
          <b>{{ turn.question }}</b>
          <p>{{ turn.answer }}</p>
          <small
            >{{ turn.created }} · {{ turn.model
            }}<template v-if="turn.stats">
              ·
              {{
                t('brief.usage', {
                  seconds: numeric(turn.stats.elapsedMs / 1000, 1),
                  tokens: turn.stats.tokens || '—',
                  n: turn.stats.attempts,
                })
              }}</template
            ></small
          >
          <slot name="refs" :ids="turn.refs" />
        </div>
        <form @submit.prevent="ask">
          <a-textarea
            v-model:value="question"
            :disabled="asking"
            :maxlength="1200"
            :auto-size="{ minRows: 2, maxRows: 6 }"
            :aria-label="label('askReport')"
            :placeholder="label('questionHint')"
          />
          <a-button
            type="primary"
            html-type="submit"
            :loading="asking"
            :disabled="!question.trim() || saving != null"
            >{{ label('ask') }}</a-button
          >
        </form>
      </details>
    </template>
    <small v-if="problem" role="alert">{{ label('journalError') }}</small>
  </div>
</template>
<script setup lang="ts">
import { computed, ref, onUnmounted } from 'vue'
import { briefJournal } from '../api'
import { taskStates, type Journal, type Observation } from '../../shared/briefReview'
import { offsetFinancialPeriod } from '../../shared/financialPeriods'
import { displayedPriority, type SavedBrief } from '../../shared/researchBrief'
import { useFinancialLabels } from '../composables/useFinancialLabels'
const props = withDefaults(defineProps<{ code: string; report: SavedBrief }>(), {})
const { label, format, numeric, unit, locale, t } = useFinancialLabels()
const review = props.report.review
const samePeriod = review?.period === props.report.period
const due = offsetFinancialPeriod(props.report.period, 1)
const changes = review
  ? [...new Set([...Object.keys(review.previous.values), ...Object.keys(review.current.values)])].filter((k) =>
      samePeriod
        ? (review.current.values[k] ?? null) !== (review.previous.values[k] ?? null)
        : review.current.values[k] != null || review.previous.values[k] != null,
    )
  : []
const flags = computed(() =>
  !review
    ? []
    : [...new Set([...review.previous.flags, ...review.current.flags])]
        .filter(
          (id) => !samePeriod || !review.previous.flags.includes(id) || !review.current.flags.includes(id),
        )
        .map((id) => ({
          id,
          state: !review.current.flags.includes(id)
            ? 'notRepeated'
            : review.previous.flags.includes(id)
              ? 'repeated'
              : 'newFlag',
        })),
)
function delta(key: string, a: number | null, b: number | null) {
  if (a == null || b == null) return '—'
  const diff = b - a
  return (
    (diff > 0 ? '+' : '') + (unit(key) === 'percent' ? numeric(diff) + ' ' + label('pp') : format(key, diff))
  )
}
const controller = new AbortController()
const api = briefJournal(props.code, props.report, locale.value, controller.signal)
const journal = ref<Journal>(),
  drafts = ref<Observation[]>([])
const question = ref(''),
  asking = ref(false),
  saving = ref<number>(),
  failed = ref(false),
  problem = ref(false)
async function load() {
  try {
    const { data } = await api.get()
    journal.value = data
    drafts.value = data.tasks.map((item) => ({ ...item }))
    failed.value = false
  } catch {
    failed.value = true
  }
}
async function save(i: number) {
  problem.value = false
  saving.value = i
  try {
    journal.value = (await api.track(i, drafts.value[i])).data
  } catch {
    problem.value = true
  } finally {
    saving.value = undefined
  }
}
async function ask() {
  if (!question.value.trim() || asking.value) return
  problem.value = false
  asking.value = true
  try {
    journal.value = (await api.ask(question.value.trim())).data
    question.value = ''
  } catch {
    problem.value = true
  } finally {
    asking.value = false
  }
}
void load()
onUnmounted(() => controller.abort())
</script>
<style scoped>
.journal {
  container-type: inline-size;
  margin: 10px 0;
  font-variant-numeric: tabular-nums;
}
details {
  border-block-start: 1px solid var(--workspace-line);
  padding-block: 10px;
}
summary {
  cursor: pointer;
  font-weight: 650;
  color: var(--workspace-accent);
}
small {
  color: var(--workspace-muted);
  display: block;
  font-size: 0.81rem;
  margin: 6px 0;
}
p {
  white-space: pre-line;
  line-height: 1.65;
  margin: 8px 0;
}
.turn,
.task {
  padding: 10px 0;
  border-bottom: 1px solid var(--workspace-line);
}
.scroll {
  overflow: auto;
}
table {
  width: 100%;
  border-collapse: collapse;
  text-align: right;
  font-size: 0.835rem;
  white-space: nowrap;
}
th,
td {
  padding: 8px;
  border-bottom: 1px solid var(--workspace-line);
}
th:first-child {
  text-align: left;
}
.controls,
form {
  display: flex;
  gap: 8px;
  align-items: center;
  flex-wrap: wrap;
  margin: 10px 0;
}
.controls :deep(.ant-select) {
  min-width: 8rem;
}
.controls :deep(.ant-input),
form :deep(textarea) {
  flex: 1 1 13rem;
}
@container (max-width:550px) {
  thead {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  table,
  tbody {
    display: block;
  }
  tr {
    display: grid;
    gap: 4px 8px;
    grid-template-columns: 1fr 1fr;
    border-bottom: 1px solid var(--workspace-line);
    padding: 8px 0;
    white-space: normal;
  }
  th,
  td {
    border: none;
    text-align: left;
    padding: 0;
  }
  th,
  td:last-child {
    grid-column: 1/-1;
  }
  td::before {
    content: attr(data-date);
    display: block;
    color: var(--workspace-muted);
    font-size: 0.75rem;
  }
  td:last-child::before {
    display: inline;
    margin-right: 8px;
  }
}
</style>
