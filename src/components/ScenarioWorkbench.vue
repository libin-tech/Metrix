<template>
  <details class="scenario">
    <summary>
      {{ label('valuationLab') }} · {{ draft.method.toUpperCase() }}
      <small>{{ data.date }} · {{ label(frozen ? 'savedCase' : 'whatIf') }}</small>
    </summary>
    <div class="tools" v-if="!frozen">
      <a-button
        v-for="m in methods"
        :key="m"
        :disabled="disabled"
        :aria-pressed="draft.method === m"
        :type="draft.method === m ? 'primary' : 'default'"
        @click="reset(m)"
        >{{ m.toUpperCase() }}</a-button
      >
      <a-button :disabled="disabled" @click="reset(draft.method)">{{ label('resetCases') }}</a-button>
    </div>
    <p>{{ label('method_' + draft.method) }}</p>
    <p>
      {{ label(draft.method === 'pb' ? 'book' : 'trailingSales') }} <b>{{ format('revenue', basis) }}</b> ·
      {{ label('marketCap') }} <b>{{ format('revenue', data.marketCap) }}</b> {{ data.marketDate }}
    </p>
    <template v-if="basis != null && basis > 0">
      <div class="cases">
        <div v-for="(row, i) in draft.rows" :key="i" class="case">
          <strong>{{ label(cases[i]) }}</strong>
          <label v-for="key in fields" :key="key">
            {{ fieldName(key) }}
            <a-input-number
              v-if="!frozen"
              v-model:value="row[key]"
              :aria-label="label(cases[i]) + ' ' + fieldName(key)"
              :disabled="disabled"
              :min="limits[key][0]"
              :max="limits[key][1]"
              :step="key === 'multiple' ? 0.1 : 1"
              :precision="4"
            />
            <b v-else>{{ row[key] }}</b>
          </label>
          <div v-if="draft.method === 'pe'">
            {{ label('scenarioProfit') }} <b>{{ format('profit', results[i]?.profit) }}</b>
          </div>
          <div>
            {{ label('scenarioEquity') }} <strong>{{ format('revenue', results[i]?.equity) }}</strong>
          </div>
          <div class="bar"><i :style="{ width: ((results[i]?.equity ?? 0) / maximum) * 100 + '%' }" /></div>
          <small>{{ label('impliedGrowth') }} {{ format('impliedGrowth', results[i]?.impliedGrowth) }}</small>
          <small>{{ label('perTurn') }} {{ format('profit', results[i]?.perTurn) }}</small>
          <small v-if="draft.method === 'pe'"
            >{{ label('perPoint') }} {{ format('profit', results[i]?.perPoint) }}</small
          >
        </div>
      </div>
      <p>{{ label('scenarioMethod') }}</p>
      <p v-if="!data.benchmarks[draft.method]">{{ label('noBenchmark') }}</p>
      <p v-if="results.some((r) => !r?.equity)" role="status">{{ label('invalidCase') }}</p>
      <a-checkbox v-if="!frozen" :disabled="disabled || !valid" v-model:checked="include">{{
        label('includeCases')
      }}</a-checkbox>
    </template>
    <p v-else>{{ label('missingBase') }}</p>
  </details>
</template>
<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import {
  cases,
  methods,
  defaultAssumptions,
  scenarioValue,
  type Method,
  type Scenario,
  type Assumptions,
  type ValuationBase,
} from '../../shared/researchModels'
import { useFinancialLabels } from '../composables/useFinancialLabels'
const props = withDefaults(defineProps<{ data: ValuationBase; frozen?: Assumptions; disabled?: boolean }>(), {
  frozen: undefined,
  disabled: false,
})
const emit = defineEmits<{ change: [value: Assumptions | undefined] }>()
const { label, format } = useFinancialLabels()
const include = ref(false)
const draft = ref<Assumptions>(props.frozen ?? defaultAssumptions(props.data))
const limits = { growth: [-99.9999, 1000], margin: [-100, 100], multiple: [0.0001, 10000] }
const fields = computed<(keyof Scenario)[]>(() =>
  draft.value.method === 'pe' ? ['growth', 'margin', 'multiple'] : ['growth', 'multiple'],
)
const fieldName = (key: keyof Scenario) =>
  label(
    {
      growth: draft.value.method === 'pb' ? 'bookGrowth' : 'salesGrowth',
      margin: 'marginAssumption',
      multiple: 'multipleAssumption',
    }[key],
  )
const basis = computed(() => (draft.value.method === 'pb' ? props.data.book : props.data.sales))
const results = computed(() => draft.value.rows.map((row) => scenarioValue(props.data, draft.value.method, row)))
const maximum = computed(() => Math.max(1, ...results.value.map((r) => r?.equity ?? 0)))
const valid = computed(
  () =>
    results.value.every((result) => result?.equity != null) &&
    draft.value.rows.every((r) => fields.value.every((k) => r[k] >= limits[k][0] && r[k] <= limits[k][1])),
)
function reset(method: Method) {
  include.value = false
  draft.value = defaultAssumptions(props.data, method)
}
watch(
  [draft, include, valid],
  () => {
    if (!valid.value) include.value = false
    if (!props.frozen) emit('change', include.value && valid.value ? draft.value : undefined)
  },
  { deep: true },
)
</script>
<style scoped>
.scenario {
  border-block: 1px solid var(--workspace-line);
  padding-block: 12px;
  margin: 10px 0;
  font-variant-numeric: tabular-nums;
}
summary {
  cursor: pointer;
  font-weight: 650;
}
.tools,
.cases {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-block: 12px;
}
.case {
  flex: 1 1 14rem;
  min-width: 0;
  background: var(--workspace-raised);
  padding: 14px;
  border-radius: 12px;
  display: grid;
  gap: 10px;
  font-size: 0.84rem;
}
.case label,
.case > div {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  flex-wrap: wrap;
}
.case b,
p b {
  color: var(--workspace-ink);
}
.case strong {
  font-size: 1rem;
}
.case:nth-child(2) {
  box-shadow: inset 0 0 0 1px var(--workspace-accent);
}
.bar {
  height: 6px;
  border-radius: 4px;
  background: var(--workspace-line);
}
.bar i {
  height: 100%;
  background: var(--workspace-accent);
  border-radius: inherit;
}
p,
small {
  font-weight: 400;
  color: var(--workspace-muted);
  font-size: 0.8rem;
  line-height: 1.6;
}
</style>
