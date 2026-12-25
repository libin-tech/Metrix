<template>
  <div class="analysis" :aria-busy="running || loading || reading">
    <div class="toolbar">
      <div v-if="full" role="group" class="lenses" :aria-label="label('view')">
        <a-button
          v-for="key in perspectives"
          :key="key"
          :type="key === view ? 'primary' : 'default'"
          :disabled="running"
          :aria-pressed="key === view"
          @click="view = key"
          >{{ label(key) }}</a-button
        >
      </div>
      <RouterLink
        :to="{ query: { ...route.query, stock: stockCode, section: full ? 'financialAnalysis' : 'ai' } }"
        >{{ label(full ? 'openDiagnosis' : 'openBrief') }}</RouterLink
      >
      <div class="actions">
        <a-button :loading="loading" :disabled="running || historical" @click="load(true)">{{
          label('update')
        }}</a-button>
        <a-button
          type="primary"
          :title="full ? undefined : label('latestBasis')"
          :disabled="!context || loading || reading || historical"
          :loading="running"
          @click="generate"
        >
          {{ label(full ? (saved ? 'again' : 'generate') : 'interpret') }}
        </a-button>
      </div>
    </div>
    <p v-if="full && !historical" class="meta">{{ label('scope') }}</p>
    <p v-if="running" role="status">{{ label('running') }}</p>
    <a-alert v-if="error" type="warning" show-icon :message="error" />
    <a-alert
      v-if="!historical && saved && context && saved.period !== context.diagnosis.periods[0].date"
      type="warning"
      :message="label('stale')"
    />
    <p v-else-if="!historical && saved && context && saved.context.revision !== context.revision" class="meta">
      {{ label('oldInputs') }}
    </p>
    <div class="history" v-if="history.length">
      <span>{{ label('versions') }}</span>
      <a-select
        :value="saved?.version"
        :aria-label="label('versions')"
        :disabled="running || reading"
        :options="versions"
        @change="selectVersion"
      />
      <a-button v-if="historical" @click="selectVersion(history[0].version)" :disabled="reading">{{
        label('returnLatest')
      }}</a-button>
    </div>
    <p v-if="historical" class="meta">{{ label('historical') }}</p>
    <ScenarioWorkbench
      v-if="full && context && !historical"
      :key="context.revision"
      :data="context.valuationBase"
      :disabled="running"
      @change="assumptions = $event"
    />
    <ResearchAssessment v-if="assessment" :data="assessment" />
    <article v-if="saved" :key="saved.version">
      <header>
        <strong
          >{{ label('modelView') }} ·
          <template v-if="saved.decision">{{ label('researchPriority') }} · </template
          >{{ label(displayedPriority(saved)) }}</strong
        >
        <a-tag v-if="reportRisk" :color="elevated(reportRisk) ? 'red' : undefined"
          >{{ label('riskLevel') }} · {{ label(reportRisk) }}</a-tag
        >
        <span>{{ label('report') }} · {{ saved.period }}</span>
        <small>{{ saved.created }} · {{ saved.model }}</small>
        <a-button v-if="!full" size="small" :aria-expanded="expanded" @click="expanded = !expanded">{{
          label(expanded ? 'collapse' : 'expand')
        }}</a-button>
      </header>
      <a-alert v-if="reviewPending(saved)" type="warning" show-icon :message="label('reviewNotice')" />
      <p v-if="saved.decision?.blocker" class="meta">{{ label(saved.decision.blocker) }}</p>
      <div v-if="saved.decision?.purpose" class="meta">
        <b>{{ label(saved.decision.purpose) }}</b>
        <template v-if="saved.studyCase">
          · {{ saved.studyCase.question }}<br />
          {{ label('studyTrigger') }} · {{ label(saved.studyCase.metric) }}
          {{ label(saved.studyCase.direction === 'up' ? 'testRises' : 'testFalls') }}
          <BriefCitations :items="citations(studyRefs)" />
        </template>
      </div>
      <p v-if="saved.decision?.shortfall != null" class="meta">
        {{ label('cashShortfall') }} · {{ format('shortDebt', saved.decision.shortfall) }}
      </p>
      <p v-if="saved.decision && saved.riskLevel && saved.riskLevel !== saved.decision.risk" class="meta">
        {{ label('riskFloor') }} · {{ label('modelView') }} {{ label(saved.riskLevel) }} →
        {{ label(saved.decision.risk) }}
      </p>
      <p v-if="saved.reassessment" class="meta">
        {{ label(saved.reassessment.reason) }} · {{ label('firstJudgment') }}
        {{ label(saved.reassessment.first) }}
        <template v-if="saved.reassessment.firstRisk">· {{ label(saved.reassessment.firstRisk) }}</template> ·
        {{ label('recheck_' + saved.reassessment.status) }}
        <template v-if="saved.reassessment.failure"> · {{ label(reviewFailure) }}</template>
      </p>
      <template v-if="full || expanded">
        <div v-if="saved.signal && !saved.context.assessment" class="meta">
          <b>{{ label('ruleView') }} · {{ label(saved.signal.level) }}</b
          >　{{ label(saved.signal.reason) }}
          <BriefCitations v-if="saved.signal.refs.length" :items="citations(saved.signal.refs)" />
        </div>
        <details v-if="saved.repairs?.length">
          <summary>{{ label('localRepairs') }} · {{ saved.repairs.length }}</summary>
          <p v-for="item in saved.repairs" :key="item.chapter" class="meta">
            <b>{{ label(item.chapter) }}</b><br />
            {{ label('originalClaim') }} · <s>{{ item.before }}</s><br />
            {{ label('checkedClaim') }} · {{ item.after }}
          </p>
        </details>
        <small v-if="saved.stats">{{
          t('brief.usage', {
            seconds: numeric(saved.stats.elapsedMs / 1000, 1),
            tokens: saved.stats.tokens || '—',
            n: saved.stats.attempts,
          })
        }}</small>
        <ReportJournal :code="stockCode" :report="saved">
          <template #refs="{ ids }"><BriefCitations :items="citations(ids)" /></template>
        </ReportJournal>
        <a-button v-if="samePeriod" size="small" :aria-expanded="showAll" @click="showAll = !showAll">{{
          label(showAll ? 'onlyChanges' : 'showFull')
        }}</a-button>
        <template v-if="!samePeriod || showAll">
          <ScenarioWorkbench
            v-if="saved.assumptions"
            :data="saved.context.valuationBase"
            :frozen="saved.assumptions"
          />
          <section v-for="section in saved.sections" :key="section.chapter">
            <h3>
              {{ label(section.chapter) }}
              <small>{{
                label(
                  section.systemBasis
                    ? 'calculated'
                    : ['scenarios', 'tracking'].includes(section.chapter)
                      ? 'assumption'
                      : 'inference',
                )
              }}</small>
            </h3>
            <p>{{ section.text }}</p>
            <BriefCitations :items="citations(section.refs)" />
          </section>
          <section v-if="saved.findings?.length">
            <h3>{{ label('documentReview') }}</h3>
            <div v-for="item in saved.findings" :key="item.ref">
              <p>
                <b>{{ label('inference') }}</b> · {{ item.impact }}
              </p>
              <p>
                <b>{{ label('assumption') }}</b> · {{ item.verify }}
              </p>
              <BriefCitations :items="citations([item.ref])" />
            </div>
          </section>
          <details v-if="saved.disclosures?.length">
            <summary>{{ label('documentSources') }}</summary>
            <BriefCitations :items="saved.disclosures" open />
          </details>
          <p v-for="issue in saved.filingIssues" :key="issue.url" class="meta">
            {{ label(issue.reason) }} ·
            <a :href="issue.url" target="_blank" rel="noopener noreferrer">{{ issue.title }}</a>
          </p>
          <small v-if="!saved.disclosures?.some((item) => item.source === 'filingExcerpt')">{{
            label('noNotes')
          }}</small>
          <small v-if="!saved.disclosures?.some((item) => item.source === 'announcementBody')">{{
            label('noBody')
          }}</small>
          <IndustryFocus v-if="saved.context.industryModel" :data="saved.context.industryModel" />
          <details v-if="full">
            <summary>{{ label('snapshot') }}</summary>
            <BriefMarket :data="saved.context" />
          </details>
          <FinancialInputs :periods="saved.sources" :date="saved.period" caption="savedEvidence" />
        </template>
        <small>{{ label('disclaimer') }}</small>
      </template>
    </article>
    <ResearchFeedState v-if="!historical" :pending="loading && !context" :failed="failed" @retry="load(true)">
      <template v-if="context">
        <p
          v-if="
            context.diagnosis.periods[0]?.filing &&
            context.diagnosis.periods[0].conflicts.adjustedProfit != null
          "
          class="meta"
        >
          <a :href="context.diagnosis.periods[0].filing.url" target="_blank" rel="noopener noreferrer">{{
            label('reportedAmount')
          }}</a>
          ·
          {{
            t('brief.adjustedSource', {
              amount: numeric(context.diagnosis.periods[0].values.adjustedProfit!),
              original: numeric(context.diagnosis.periods[0].filing.original),
            })
          }}
        </p>
        <template v-if="full">
          <div class="overview">
            <h3>{{ label('overview') }} · {{ latest.date }}</h3>
            <small>{{ context.diagnosis.industry }}</small>
          </div>
          <ResearchMetrics :items="highlights" />
          <IndustryFocus :data="context.industryModel" initial />
          <BriefMarket :data="context" />
        </template>
        <template v-else>
          <IndustryFocus :data="context.industryModel" :initial="context.diagnosis.sector === 'financial'" />
          <DiagnosisBoard :data="context.diagnosis" />
        </template>
        <p v-if="context.diagnosis.missing.length" class="meta">
          {{ t('brief.partial', { items: context.diagnosis.missing.map(label).join(' · ') }) }}
        </p>
      </template>
    </ResearchFeedState>
    <details v-if="!historical && legacy?.analysisResult" class="legacy">
      <summary>{{ label('history') }} · {{ legacy.updateTime }}</summary>
      <ReportContent :html="legacy.analysisResult" />
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, onUnmounted, ref, shallowRef, watch } from 'vue'
import { useRoute } from 'vue-router'
import type { Revision } from '../../shared/briefReview'
import type { Assumptions } from '../../shared/researchModels'
import ResearchAssessment from './ResearchAssessment.vue'
import BriefCitations from './BriefCitations.vue'
import ReportJournal from './ReportJournal.vue'
import IndustryFocus from './IndustryFocus.vue'
import ScenarioWorkbench from './ScenarioWorkbench.vue'
import { elevated } from '../../shared/researchEvidence'
import {
  displayedPriority,
  reviewPending,
  perspectives,
  type BriefContext,
  type Perspective,
  type SavedBrief,
} from '../../shared/researchBrief'
import {
  generateBrief,
  getBrief,
  listBriefs,
  getDiagnosis,
  getStockFinancialReport,
  type FinancialRecord,
} from '../api'
import { useFinancialLabels } from '../composables/useFinancialLabels'
import ReportContent from './ReportContent.vue'
import FinancialInputs from './FinancialInputs.vue'
import DiagnosisBoard from './DiagnosisBoard.vue'
import BriefMarket from './BriefMarket.vue'
import ResearchFeedState from './ResearchFeedState.vue'
import ResearchMetrics from './ResearchMetrics.vue'

const props = withDefaults(defineProps<{ stockCode?: string; full?: boolean }>(), {
  stockCode: '',
  full: false,
})
const { label, t, locale, format, numeric } = useFinancialLabels()
const studyRefs = computed(() => {
  const c = saved.value?.studyCase
  const rows = saved.value?.evidence ?? []
  const source = rows.find((row) => row.id === c?.ref)?.source
  const prior = rows.find((row) => row.source === source && row.date === assessment.value?.priorDate)
  return [
    ...new Set([c?.ref, prior?.id, c?.repaymentRef, c?.restrictionRef].filter((id): id is string => !!id)),
  ]
})
const reviewFailure = computed(() => {
  const kind = saved.value?.reassessment?.failure ?? ''
  if (kind === 'limit') return 'reviewLimit'
  return ['timeout', 'upstream', 'empty'].includes(kind) ? 'reviewService' : 'reviewValidation'
})
const route = useRoute()
const view = ref<Perspective>(props.full ? 'balanced' : 'statements')
const context = shallowRef<BriefContext>()
const saved = shallowRef<SavedBrief | null>()
const assessment = computed(() => (saved.value ? saved.value.context.assessment : context.value?.assessment))
const reportRisk = computed(() => saved.value?.decision?.risk ?? assessment.value?.risk)
const legacy = shallowRef<FinancialRecord | null>()
const loading = ref(false),
  failed = ref(false),
  running = ref(false),
  reading = ref(false)
const error = ref('')
const expanded = ref(false)
const showAll = ref(false)
const samePeriod = computed(() => !!saved.value?.review && saved.value.review.period === saved.value.period)
watch(saved, () => {
  showAll.value = false
})
const history = shallowRef<Revision[]>([])
const assumptions = ref<Assumptions>()
const historical = computed(
  () => !!saved.value && history.value.length > 0 && history.value[0].version !== saved.value.version,
)
const versions = computed(() =>
  history.value.map((item, index) => ({
    value: item.version,
    label: [
      index === 0 ? label('latestVersion') : '',
      item.created,
      item.period,
      label(displayedPriority(item)),
      item.decision && label(item.decision.risk),
    ]
      .filter(Boolean)
      .join(' · '),
  })),
)
async function selectVersion(value: unknown) {
  const version = Number(value)
  if (reading.value || running.value) return
  const language = locale.value
  const selected = view.value
  reading.value = true
  error.value = ''
  try {
    const { data } = await getBrief(props.stockCode, selected, language, signal, version)
    if (language !== locale.value || selected !== view.value) return
    saved.value = data
    expanded.value = true
    assumptions.value = undefined
  } catch {
    error.value = label('readError')
  } finally {
    reading.value = false
  }
}
const controller = new AbortController()
const { signal } = controller
const latest = computed(() => context.value!.diagnosis.periods[0])
const highlights = computed(() =>
  ['revenue', 'profit', 'adjustedProfit', 'cashFlow'].map((key) => ({
    label: label(key),
    value: format(key, latest.value.values[key]),
  })),
)
const citations = (ids: string[]) => saved.value?.evidence.filter((item) => ids.includes(item.id)) ?? []
async function load(refresh = false) {
  loading.value = true
  failed.value = false
  error.value = ''
  try {
    const { data } = await getDiagnosis(props.stockCode, props.full, refresh, signal)
    if (context.value?.revision !== data.revision) assumptions.value = undefined
    context.value = data
  } catch {
    if (context.value) error.value = label('loadFailed')
    failed.value = !signal.aborted && !context.value
  } finally {
    loading.value = false
  }
}
watch(
  [view, locale],
  async ([perspective, language], _, cleanup) => {
    const request = new AbortController()
    cleanup(() => request.abort())
    expanded.value = false
    saved.value = null
    history.value = []
    error.value = ''
    reading.value = true
    try {
      const revisions = await listBriefs(props.stockCode, perspective, language, request.signal)
      if (request.signal.aborted) return
      history.value = revisions.data
      if (!history.value.length || request.signal.aborted) return
      const { data } = await getBrief(
        props.stockCode,
        perspective,
        language,
        request.signal,
        history.value[0].version,
      )
      if (!request.signal.aborted) saved.value = data
    } catch {
      if (!request.signal.aborted) error.value = label('readError')
    } finally {
      if (!request.signal.aborted) reading.value = false
    }
  },
  { immediate: true },
)
async function generate() {
  if (running.value) return
  running.value = true
  error.value = ''
  const language = locale.value
  try {
    const { data } = await generateBrief(
      props.stockCode,
      view.value,
      language,
      signal,
      context.value?.revision,
      assumptions.value,
    )
    if (language !== locale.value) return
    history.value = [data, ...history.value]
    saved.value = data
    expanded.value = true
  } catch (e) {
    const failure = e as { response?: { data?: { message?: string } } }
    error.value = locale.value === 'en' ? label('failed') : failure.response?.data?.message || label('failed')
  } finally {
    running.value = false
  }
}
void load()
if (!props.full)
  void getStockFinancialReport(props.stockCode, signal)
    .then(({ data }) => (legacy.value = data))
    .catch(() => {
      if (!signal.aborted) error.value = label('readError')
    })
onUnmounted(() => controller.abort())
</script>
<style scoped>
.history {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
  margin: 10px 0;
  font-size: 0.85rem;
}
.history :deep(.ant-select) {
  min-width: 0;
  max-width: 100%;
  width: 25rem;
}
.analysis {
  font-size: 0.9rem;
  overflow-wrap: anywhere;
}
.toolbar,
.lenses,
.actions,
header,
.overview {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
}
.actions,
header small {
  margin-inline-start: auto;
}
small,
.meta {
  font-size: 0.805rem;
  color: var(--workspace-muted);
  line-height: 1.6;
}
.meta {
  margin: 8px 0 16px;
}
article {
  margin-block: 14px 22px;
  padding: 16px;
  border: 1px solid var(--workspace-line);
  border-radius: 14px;
}
header {
  gap: 8px 12px;
  margin-bottom: 12px;
}
header strong {
  background: var(--workspace-soft-accent);
  color: var(--workspace-accent);
  padding: 4px 10px;
  border-radius: 8px;
}
section {
  border-top: 1px solid var(--workspace-line);
  padding: 14px 0;
}
h3 {
  margin: 0;
  font-size: 1rem;
}
h3 small {
  font-weight: 400;
  margin-inline-start: 6px;
}
section p {
  margin: 6px 0;
  font-size: 0.925rem;
  line-height: 1.8;
  white-space: pre-line;
}
summary {
  cursor: pointer;
  color: var(--workspace-accent);
  font-size: 0.83rem;
  padding-block: 4px;
}
.legacy {
  margin-top: 12px;
}
</style>
