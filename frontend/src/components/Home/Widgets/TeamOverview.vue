<template>
  <HomeWidget
    :title="__('Team workload')"
    :resource="resource"
    :emptyText="__('No team activity in this period.')"
    emptyIcon="lucide-users"
  >
    <template #subtitle>
      <div class="flex min-w-0 items-center gap-1 text-base text-ink-gray-5">
        <PeriodPicker
          class="h-5 shrink-0 text-base"
          :period="doctype"
          :labels="RECORD_LABELS"
          :title="__('Show')"
          @change="setDoctype"
        />
        <span class="truncate">{{ __('created in') }}</span>
        <PeriodPicker
          class="h-5 shrink-0 text-base"
          :period="config?.period"
          @change="(period) => emit('update:config', { ...config, period })"
        />
      </div>
    </template>
    <template #tabs>
      <Filter
        :key="doctype"
        v-model="conditions"
        :doctype="filterDoctype"
        :fields="doctype === 'Both' ? sharedFieldnames : undefined"
      />
    </template>
    <template #default="{ rows }">
      <HomeTable v-model:sort="sort" :columns="columns" :rows="visible(rows)">
        <template #first_response_time="{ column, row }">
          <Tooltip :text="slaHint(row)">
            <div
              class="truncate text-right text-base tabular-nums"
              :class="missedSla(row) ? 'text-ink-red-7' : 'text-ink-gray-8'"
            >
              {{ column.getLabel({ row }) }}
            </div>
          </Tooltip>
        </template>
      </HomeTable>
    </template>
    <template v-if="members.length > VISIBLE_MEMBERS" #footer>
      <Button
        variant="ghost"
        :label="
          expanded ? __('Show less') : __('Show all {0}', [members.length])
        "
        :iconRight="expanded ? 'lucide-chevron-up' : 'lucide-chevron-down'"
        @click="expanded = !expanded"
      />
    </template>
  </HomeWidget>
</template>
<script setup>
import HomeTable from '@/components/Home/HomeTable.vue'
import HomeWidget from '@/components/Home/HomeWidget.vue'
import PeriodPicker from '@/components/Home/PeriodPicker.vue'
import { homeColumns } from '@/components/Home/columns'
import { useHomeWidget } from '@/composables/homeWidget'
import { usersStore } from '@/stores/users'
import { getMeta } from '@/stores/meta'
import { fieldsOnBoth, filtersFor, shortDuration, sortRows } from '@/utils/home'
import {
  getBareLikeCondition,
  getFilterDict,
  getWireFilters,
} from '@/utils/genericListView'
import {
  Filter,
  getFilterableFields,
  parseFilters,
  serializeFilters,
} from '@framework/ui/components/Filter'
import { Tooltip } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({ config: { type: Object, default: null } })

const emit = defineEmits(['update:config'])

const { getUser } = usersStore()

const doctype = computed(() => props.config?.doctype || 'Both')

// the subtitle's sentence: "<Leads and deals> created in <Last month>"
const RECORD_LABELS = {
  Both: __('Leads and deals'),
  Deal: __('Deals'),
  Lead: __('Leads'),
}

const DOCTYPES = { Lead: 'CRM Lead', Deal: 'CRM Deal' }
const metas = { Lead: getMeta('CRM Lead'), Deal: getMeta('CRM Deal') }
// the fields a doctype filters on, the standard ones (owner, _assign…) too
function getFields(value) {
  const fields = metas[value].doctypeMeta.value?.fields
  return fields ? getFilterableFields(fields, DOCTYPES[value]) : []
}
// Both filters on the fields a lead and a deal share, from the lead's meta
const sharedFields = computed(() =>
  fieldsOnBoth(getFields('Lead'), getFields('Deal')),
)
const sharedFieldnames = computed(() =>
  sharedFields.value.map((field) => field.fieldname),
)
const getFilterKey = (value) => (value === 'Deal' ? 'Deal' : 'Lead')
const filterDoctype = computed(() => DOCTYPES[getFilterKey(doctype.value)])
const filterFields = computed(() => getFields(getFilterKey(doctype.value)))

// the kit Filter's conditions; a half-made one stays here until it has a value
const conditions = ref([])
const getConditionFilters = () =>
  getFilterDict(serializeFilters(conditions.value))
const isSameFilters = (a, b) => JSON.stringify(a || {}) === JSON.stringify(b)

watch(filterFields, (fields) => setConditions(props.config?.filters, fields), {
  immediate: true,
})
// a config set from outside (Cancel in edit mode, the server's layout)
watch(
  () => props.config?.filters,
  (filters) => {
    if (isSameFilters(filters, getConditionFilters())) return
    setConditions(filters, filterFields.value)
  },
)
watch(
  conditions,
  () => {
    const filters = getConditionFilters()
    if (isSameFilters(props.config?.filters, filters)) return
    emit('update:config', { ...props.config, filters })
  },
  { deep: true },
)

function setConditions(filters, fields) {
  const wire = getWireFilters(filters || {}, fields)
  conditions.value = parseFilters(fields, wire).map(getBareLikeCondition)
}

function setDoctype(value) {
  const fields = value === 'Both' ? sharedFields.value : getFields(value)
  const filters = filtersFor(props.config?.filters, fields)
  emit('update:config', { ...props.config, doctype: value, filters })
  setConditions(filters, getFields(getFilterKey(value)))
}

// Stat columns are as wide as their short label, so Member keeps the rest of a half-width card.
const stat = (key, label, tooltip, width, format = String) => ({
  key,
  label,
  tooltip,
  width,
  align: 'right',
  getLabel: ({ row }) => format(row[key]),
})

const columns = [
  { ...homeColumns.user('user', __('Member')), width: 'minmax(0,1fr)' },
  stat('open', __('Open'), __('Open leads and deals'), '3rem'),
  stat('replies_waiting', __('Replies'), __('Awaiting reply'), '3.75rem'),
  stat(
    'overdue_follow_ups',
    __('Overdue'),
    __('Overdue follow-ups'),
    '4.25rem',
  ),
  stat(
    'no_next_step',
    __('No next step'),
    __('Open leads and deals with no follow-up and no activity in 7 days'),
    '5.75rem',
  ),
  stat(
    'first_response_time',
    __('First response'),
    __('Average first response time, in red when an SLA was missed'),
    '6.75rem',
    (seconds) => shortDuration(seconds) || '—',
  ),
]

const sort = ref({ key: 'open', descending: true })

function missedSla(row) {
  return row.sla_met < row.sla_total
}

function slaHint(row) {
  if (!row.sla_total) return __('No SLA due in this period')
  const rate = Math.round((row.sla_met / row.sla_total) * 100)
  return __('SLA met on {0} of {1} ({2}%)', [row.sla_met, row.sla_total, rate])
}

// Fits the default card height (see widgets.js); the rest scroll once expanded.
const VISIBLE_MEMBERS = 6

const resource = useHomeWidget('team_overview', () => props.config || {})

const expanded = ref(false)

const members = computed(() => resource.data?.rows || [])

function visible(rows) {
  const byName = rows
    .map((row) => ({ ...row, name: row.user }))
    .sort((a, b) => fullName(a).localeCompare(fullName(b)))
  const { key } = sort.value
  const sorted = sortRows(byName, sort.value, (row) =>
    key === 'user' ? fullName(row) : row[key],
  )
  return expanded.value ? sorted : sorted.slice(0, VISIBLE_MEMBERS)
}

function fullName(row) {
  return getUser(row.user).full_name || row.user
}
</script>
