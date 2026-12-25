<template>
  <section class="assessment">
    <header>
      <strong>{{ label('assessmentTitle') }}</strong><small
        >{{ data.date }} · {{ label('evidenceConfidence') }} {{ label(data.confidence) }}</small
      >
    </header>
    <p v-if="data.conflict">{{ label('industryConflict') }}</p>
    <dl>
      <div v-for="[key, title] in dimensions" :key="key">
        <dt>{{ label(title) }}</dt>
        <dd>{{ label(data[key]) }}</dd>
      </div>
    </dl>
    <p v-if="data.balance?.barriers.length">
      <strong>{{ label('mainConflicts') }}</strong> · {{ data.balance.barriers.map(label).join(' / ') }}
    </p>
    <p v-else-if="data.balance?.growth && data.balance.core && data.balance.returns && data.balance.cash">
      {{ label('alignedGrowth') }}
    </p>
    <p v-if="data.losses.length">
      <strong>{{ label('lossHypotheses') }}</strong> · {{ data.losses.map(label).join(' / ') }}
    </p>
    <details>
      <summary>{{ label('assessmentBasis') }} · {{ data.priorDate }} → {{ data.date }}</summary>
      <p>
        <b>{{ label('supportingEvidence') }}</b> ·
        {{ data.positives.length ? present(data.positives) : label('noPositive') }}
      </p>
      <p v-if="data.rebounds?.length">
        <b>{{ label('quarterRebound') }}</b> · {{ data.priorQuarter }} → {{ data.date }} ·
        {{ present(data.rebounds) }}
      </p>
      <p v-if="!data.risks.length">{{ label('noRiskGroup') }}</p>
      <p v-for="item in data.risks" :key="item.group">
        <b>{{ label(item.group) }} · {{ label(item.material ? 'materialRisk' : 'observeRisk') }}</b
        ><br />
        <span v-if="item.metrics.length">{{ present(item.metrics) }}<br /></span>
        <small
          >{{ label(item.repeated ? 'twoObservations' : 'currentObservation') }} ·
          {{ label(item.group + 'Test') }}
          <template v-if="item.counter?.length"
            ><br />{{ label('counterEvidence') }} · {{ item.counter.map(label).join(' / ') }}</template
          >
        </small>
      </p>
      <p v-for="row in data.transmission" :key="row.channel">
        <b>{{ label(row.channel) }} · {{ label(row.state) }}</b>
        <template v-if="row.changes.length"><br />{{ present(row.changes) }}</template>
      </p>
      <small v-if="data.transmission?.length">{{ label('channelMethod') }}</small>
      <p v-for="row in data.balance?.spending" :key="row.key">
        <b>{{ label(row.key) }}</b> · {{ format(row.key, row.previous) }} → {{ format(row.key, row.current)
        }}<br />
        {{ label('spendingShare') }} {{ format('percentile', row.priorRate) }} →
        {{ format('percentile', row.rate) }} <br /><small
          >{{ label('amountEffect') }} {{ format('marginEffect', row.amountEffect) }} ·
          {{ label('revenueEffect') }} {{ format('marginEffect', row.revenueEffect) }}</small
        >
      </p>
      <p v-if="data.percentile != null">
        {{ data.method.toUpperCase() }} · {{ label('percentile') }} {{ format('percentile', data.percentile) }}
      </p>
      <small>{{ label('assessmentMethod') }}</small>
    </details>
  </section>
</template>
<script setup lang="ts">
import type { ResearchAssessment } from '../../shared/researchAssessment'
import { useFinancialLabels } from '../composables/useFinancialLabels'
withDefaults(defineProps<{ data: ResearchAssessment }>(), {})
const { label, format } = useFinancialLabels()
const dimensions = [
  ['trend', 'businessTrend'],
  ['quality', 'quality'],
  ['valuation', 'valuationAppeal'],
  ['risk', 'riskLevel'],
  ['priority', 'researchPriority'],
] as const
const present = (items: ResearchAssessment['positives']) =>
  items
    .map(
      ({ key, previous, current }) => label(key) + ' ' + format(key, previous) + ' → ' + format(key, current),
    )
    .join(' · ') || label('undetermined')
</script>
<style scoped>
.assessment {
  border-block: 1px solid var(--workspace-line);
  padding-block: 12px;
  margin-block: 12px;
  overflow-wrap: anywhere;
  font-variant-numeric: tabular-nums;
}
header {
  display: flex;
  gap: 4px 16px;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
}
dl {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(116px, 1fr));
  gap: 10px;
  margin: 12px 0;
}
dd {
  font-weight: 650;
  margin: 3px 0 0;
}
dt,
small {
  color: var(--workspace-muted);
  font-size: 0.81rem;
}
p,
summary {
  font-size: 0.875rem;
  line-height: 1.65;
  margin: 6px 0;
}
summary {
  cursor: pointer;
}
</style>
