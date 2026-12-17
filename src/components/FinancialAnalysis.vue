<template>
  <div class="financial-analysis" :aria-busy="loading || busy || submitting">
    <a-skeleton v-if="loading" active :paragraph="{ rows: 5 }" />
    <div v-else-if="loadFailed" class="feedback">
      <a-alert type="warning" show-icon :message="t('financialAnalysis.refreshFailed')" />
      <a-button @click="retryLoad">{{ t('deepResearch.retry') }}</a-button>
    </div>
    <div v-else-if="busy" class="progress" role="status">
      <a-spin size="small" />
      {{ t(report?.fetching ? 'financialAnalysis.fetching' : 'financialAnalysis.analyzing') }}
    </div>
    <div v-else class="report-actions">
      <a-alert v-if="report?.status === 'FAILED'" type="error" show-icon
        :message="report.errorMessage || t('financialAnalysis.analysisFailed')" />
      <p v-else-if="!hasReport">{{ t('financialAnalysis.empty') }}</p>
      <a-button :type="hasReport ? 'default' : 'primary'" :loading="submitting" @click="submit">
        {{ t(hasReport ? 'financialAnalysis.regenerate' : 'financialAnalysis.start') }}
      </a-button>
    </div>
    <ReportContent v-if="!loading && report?.analysisResult" class="financial-report" charts :html="report.analysisResult" />
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, shallowRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { getStockFinancialReport, startFinancialAnalysis, type FinancialRecord } from '../api'
import ReportContent from './ReportContent.vue'

const props = withDefaults(defineProps<{ stockCode?: string }>(), { stockCode: '' })
const { t } = useI18n()
const report = shallowRef<FinancialRecord | null>()
const loading = ref(true)
const loadFailed = ref(false)
const submitting = ref(false)
const busy = computed(() => report.value?.status === 'ANALYZING')
const hasReport = computed(() => Boolean(report.value?.analysisResult))
const controller = new AbortController()
const { signal } = controller
let timer: ReturnType<typeof setTimeout>

async function refresh() {
  loadFailed.value = false
  try {
    const { data } = await getStockFinancialReport(props.stockCode, signal)
    if (signal.aborted) return
    report.value = data
    if (busy.value) timer = setTimeout(refresh, 1200)
  } catch {
    if (!signal.aborted) loadFailed.value = true
  } finally {
    if (!signal.aborted) loading.value = false
  }
}

function retryLoad() {
  loading.value = true
  void refresh()
}

async function submit() {
  if (submitting.value) return
  submitting.value = true
  try {
    await startFinancialAnalysis(props.stockCode, hasReport.value, signal)
    if (!signal.aborted) await refresh()
  } catch {
    // The request interceptor displays the submission error.
  } finally {
    if (!signal.aborted) submitting.value = false
  }
}

onMounted(refresh)
onUnmounted(() => {
  controller.abort()
  clearTimeout(timer)
})
</script>

<style scoped>
.financial-report { font-size: .8125rem; }
.feedback, .report-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding-block: 8px; }
.report-actions { justify-content: space-between; }
.report-actions > :only-child { margin-inline-start: auto; }
.report-actions p { margin: 0; color: var(--workspace-muted); }
.progress { display: flex; align-items: center; gap: 10px; padding-block: 18px; color: var(--workspace-muted); }
</style>
