<template>
  <!-- a split view's rail: one quick filter, then Filter and Sort, on one row -->
  <div
    v-if="layout === 'rail'"
    class="flex items-center gap-2 px-3 pb-2.5 pt-3"
  >
    <!-- QuickFilter sizes each input w-40; the rail's one input takes what is left -->
    <QuickFilter
      v-if="railQuickFilter.length"
      v-model:filters="conditions"
      class="min-w-0 flex-1 !flex-nowrap [&_.w-40]:!w-full [&_.w-40]:!shrink [&_input]:truncate"
      :fields="railQuickFilter"
      :doctype="doctype"
    />
    <Filter v-model="conditions" :doctype="doctype" align="start" />
    <!-- SortBy names its field on the button, which the rail has no room for:
         here it reads "Sort", and the field and direction stay in its popover -->
    <div
      v-if="isSortKnown"
      class="rail-sort shrink-0 [&_button.rounded-l-none]:!rounded-4"
      :title="sortSummary"
      :style="{ '--rail-sort-label': JSON.stringify(__('Sort')) }"
    >
      <SortBy v-model="sort" :doctype="doctype" />
    </div>
    <Skeleton v-else class="h-7 w-16 shrink-0 rounded-4" />
  </div>
  <div v-else class="flex items-start justify-between gap-2 px-5 pb-2 pt-3">
    <div class="flex min-w-0 flex-1 flex-col">
      <QuickFilter
        v-model:filters="conditions"
        v-model:fields="quickFilterFields"
        v-model:customizing="customizing"
        :doctype="doctype"
        @done="saveQuickFilters"
      />
    </div>
    <div v-if="!customizing" class="flex shrink-0 items-center gap-2">
      <Dropdown v-if="viewType !== 'list'" :options="splitOptions">
        <Button :label="splitLabel" iconRight="lucide-chevron-down" />
      </Dropdown>
      <Filter v-model="conditions" :doctype="doctype" />
      <SortBy v-if="isSortKnown" v-model="sort" :doctype="doctype" />
      <!-- sized to the default sort: a direction button joined to its field's label -->
      <Skeleton v-else class="h-7 w-36 shrink-0 rounded-4" />
      <KanbanSettings
        v-if="viewType === 'kanban'"
        :modelValue="kanbanSettings"
        :doctype="doctype"
        @update="setKanbanSettings"
      />
      <ColumnSettings
        v-else
        v-model="columns"
        :doctype="doctype"
        :synthetic="syntheticColumns"
      />
      <Dropdown v-if="moreOptions.length" :options="moreOptions">
        <Button icon="lucide-ellipsis" :label="__('More')" />
      </Dropdown>
    </div>
  </div>
</template>

<script setup>
import KanbanSettings from '@/components/Kanban/KanbanSettings.vue'
import { useGenericKanbanActions } from '@/composables/genericKanbanView'
import { getSplitFields } from '@/utils/genericList'
import { usersStore } from '@/stores/users'
import {
  getCrmColumns,
  getQuickFilterFields,
  getSettingsColumns,
} from '@/utils/genericListView'
import { getRailQuickFilter, getSortSummary } from '@/utils/splitRail'
import { ColumnSettings } from '@framework/ui/components/ColumnSettings'
import { Filter } from '@framework/ui/components/Filter'
import {
  QuickFilter,
  getQuickFilterFields as getDefaultQuickFilterFields,
} from '@framework/ui/components/QuickFilter'
import { SortBy } from '@framework/ui/components/SortBy'
import { Dropdown, Skeleton, call, createResource, toast } from 'frappe-ui'
import { computed, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'

// One row under the header, as desk v2 draws it: the quick filter, then the
// split field, Filter, Sort, Columns and More. They edit the view's state.
const props = defineProps({
  view: { type: Object, required: true },
  viewType: { type: String, required: true },
  layout: { type: String, default: 'default' },
  fields: { type: Array, default: () => [] },
  permissions: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['export'])

const router = useRouter()
const { isManager } = usersStore()
const { doctype, conditions, sort, settings } = props.view
const isKanban = props.viewType === 'kanban'
// the server picks the sort when the view has none, so it is known once rows load
const isSortKnown = computed(
  () => !!sort.value.length || !!props.view.data.value,
)
const { setSettings: setKanbanSettings } = useGenericKanbanActions(props.view)

const sortSummary = computed(() =>
  getSortSummary(sort.value, props.fields)
    .map(({ label, direction }) =>
      direction === 'asc'
        ? __('{0}, ascending', [__(label)])
        : __('{0}, descending', [__(label)]),
    )
    .join(' · '),
)

// columns CRM draws itself, offered beside the meta fields
const syntheticColumns = [
  { key: '_liked_by', label: __('Like') },
  { key: '_assign', label: __('Assigned To') },
  { key: '_user_tags', label: __('Tags') },
  { key: '_comments', label: __('Comments') },
]

const columns = computed({
  get: () => getSettingsColumns(settings.columns || []),
  set: (value) => (settings.columns = getCrmColumns(value, props.fields)),
})

// KanbanSettings edits its model in place before it emits; a copy per change
const kanbanSettings = computed(() =>
  reactive({
    data: {
      column_field: settings.columnField,
      title_field: settings.titleField,
      kanban_fields: settings.cardFields,
    },
  }),
)

const splitFieldname = computed(() =>
  isKanban ? settings.columnField : settings.groupByField,
)

const splitLabel = computed(() => {
  const field = props.fields.find((f) => f.fieldname === splitFieldname.value)
  const label = isKanban ? __('Columns by') : __('Group by')
  return field ? `${label}: ${__(field.label)}` : label
})

const splitOptions = computed(() =>
  getSplitFields(props.fields).map((field) => ({
    label: __(field.label),
    onClick: () => props.view.setSplitField(field.fieldname),
  })),
)

// the quick filters a manager saved for every user; none saved leaves QuickFilter's default
const savedQuickFilters = createResource({
  url: 'frappe.client.get_value',
  method: 'GET',
  params: {
    doctype: 'CRM Global Settings',
    fieldname: 'json',
    filters: JSON.stringify({ dt: doctype, type: 'Quick Filters' }),
  },
  cache: ['crm-generic-quick-filters', doctype],
  auto: true,
  // without it the default set shows, which is all a failure would leave
  onError: () => {},
})
// the page hides its header actions while the quick filter is customized
const customizing = defineModel('customizing', {
  type: Boolean,
  default: false,
})
// the set being customized, until Done saves it
const editedQuickFilters = ref(null)
const quickFilterFields = computed({
  get: () =>
    editedQuickFilters.value ??
    getQuickFilterFields(savedQuickFilters.data?.json, props.fields, doctype),
  set: (value) => (editedQuickFilters.value = value),
})

// the rail has room for one, from the saved quick filters, else the default ones
const railQuickFilter = computed(() =>
  getRailQuickFilter(
    quickFilterFields.value ??
      getDefaultQuickFilterFields(props.fields, doctype),
  ),
)

async function saveQuickFilters(fields) {
  const fieldnames = fields.map((field) => field.fieldname)
  try {
    await call('crm.api.list_view.set_quick_filters', { doctype, fieldnames })
    savedQuickFilters.setData({ json: JSON.stringify(fieldnames) })
    // keeps the saved set for the next visit, offline cache included
    savedQuickFilters.reload()
  } catch (error) {
    toast.error(error.messages?.[0] || __('Could not save the quick filters'))
  }
  editedQuickFilters.value = null
}

const moreOptions = computed(() => {
  const groups = [
    { group: 'customize', hideLabel: true, options: customizeOptions.value },
    { group: 'data', hideLabel: true, options: dataOptions.value },
  ]
  return groups.filter((group) => group.options.length)
})

const customizeOptions = computed(() =>
  isManager()
    ? [
        {
          label: __('Customize Quick Filter'),
          icon: 'lucide-sliders-horizontal',
          onClick: () => (customizing.value = true),
        },
      ]
    : [],
)

const dataOptions = computed(() => {
  const options = []
  // a kanban export would have no columns and no page to limit it
  if (props.permissions.export && !isKanban) {
    options.push({
      label: __('Export'),
      icon: 'lucide-download',
      onClick: () => emit('export'),
    })
  }
  if (props.permissions.import) {
    options.push({
      label: __('Import'),
      icon: 'lucide-upload',
      onClick: () =>
        router.push({ name: 'NewDataImport', params: { doctype } }),
    })
  }
  return options
})
</script>

<style scoped>
/* the one-sort trigger is a direction button joined to the field's name */
.rail-sort :deep([data-slot='trigger'] > button.rounded-r-none),
.rail-sort :deep([data-slot='trigger'] > button.rounded-l-none > .truncate) {
  display: none;
}
.rail-sort :deep([data-slot='trigger'] > button.rounded-l-none)::before {
  content: var(--rail-sort-label);
}
</style>
