import { computed, ref, type Ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ResearchSeriesPoint } from '../../shared/research'
import { financialQuarter, quarterEnds } from '../../shared/financialPeriods'
import { financialPeriodNames } from './researchCharts'

const combined = 'combined'

export function useResearchPeriods(points: Ref<ResearchSeriesPoint[]>, includeLatestInterim: boolean, singleQuarter?: Ref<boolean>) {
  const { t } = useI18n()
  const years = ref(10)
  const yearOptions = computed(() => [3, 5, 10].map((value) => ({
    value, label: value === 10 ? t('deepResearch.allYears') : t('deepResearch.yearCount', { value }),
  })))
  const period = ref(combined)
  const annualOnly = computed(() => !includeLatestInterim && !singleQuarter?.value)
  const periodOptions = computed(() => {
    const available = new Set(points.value.map(({ date }) => date.slice(5)))
    const types = Object.entries(financialPeriodNames).filter(([value]) => available.has(value))
      .map(([value, key]) => ({
        value: annualOnly.value && value === '12-31' ? combined : value,
        label: singleQuarter?.value
          ? t('deepResearch.quarterNumber', { quarter: quarterEnds.indexOf(value) + 1 })
          : t('deepResearch.' + key),
      }))
    const combinedLabel = singleQuarter?.value ? 'allQuarters' : 'annualAndLatest'
    return annualOnly.value ? types : [{ value: combined, label: t('deepResearch.' + combinedLabel) }, ...types]
  })
  const selectedPeriod = computed(() => {
    const current = annualOnly.value && period.value === '12-31' ? combined : period.value
    const latest = points.value.at(-1)?.date.slice(5)
    return periodOptions.value.some(({ value }) => value === current)
      ? current : annualOnly.value && latest === '12-31' ? combined : latest
  })
  const selected = computed(() => {
    const latest = points.value.at(-1)?.date
    if (!latest) return []
    const showCombined = selectedPeriod.value === combined
    const includeInterim = showCombined && includeLatestInterim
    const cutoff = Number(latest.slice(0, 4)) - years.value
    if (showCombined && singleQuarter?.value) return points.value.filter(({ date }) => Number(date.slice(0, 4)) > cutoff)
    return points.value.filter(({ date }) => {
      const suffix = date.slice(5)
      if (includeInterim) return (suffix === '12-31' || date === latest) && Number(date.slice(0, 4)) >= cutoff
      return suffix === (showCombined ? '12-31' : selectedPeriod.value)
    }).slice(-(years.value + Number(includeInterim)))
  })
  function periodLabel(date: string) {
    if (singleQuarter?.value) return date.slice(0, 4) + 'Q' + financialQuarter(date)
    return includeLatestInterim && selectedPeriod.value === combined && date.slice(5) !== '12-31' ? date : date.slice(0, 4)
  }
  return { years, yearOptions, period, periodOptions, selected, selectedPeriod, periodLabel }
}
