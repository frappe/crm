<template>
  <div class="flex items-start justify-between gap-2 px-5 pb-2 pt-3">
    <div class="flex min-w-0 flex-1 flex-col">
      <QuickFilter
        v-model:filters="conditions"
        v-model:fields="quickFilterFields"
        v-model:customizing="customizing"
        :doctype="doctype"
        @done="saveQuickFilters"
      />
    </div>
    <div
      v-if="!customizing"
      ref="toolbar"
      class="flex shrink-0 items-center gap-2"
    >
      <Dropdown v-if="viewType !== 'list'" :options="splitOptions">
        <Button :label="splitLabel" iconRight="lucide-chevron-down" />
      </Dropdown>
      <Filter v-model="conditions" :doctype="doctype" />
      <SortBy v-if="isSortKnown" v-model="sort" :doctype="doctype" />
      <!-- sized to the default sort: a direction button joined to its field's label -->
      <Skeleton v-else class="h-7 w-36 shrink-0 rounded-4" />
      <KanbanSettings
        v-if="viewType === 'kanban'"
        ref="kanbanSettingsControl"
        :modelValue="kanbanSettings"
        :doctype="doctype"
        @update="setKanbanSettings"
      />
      <ColumnSettings
        v-else
        ref="columnSettings"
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
import { getViewSplitFields, withStandardUserFields } from '@/utils/genericList'
import { usersStore } from '@/stores/users'
import { getBreakdownOption } from '@/utils/groupSummary'
import {
  getCrmColumns,
  getQuickFilterFields,
  getSettingsColumns,
} from '@/utils/genericListView'
import { ColumnSettings } from '@framework/ui/components/ColumnSettings'
import { Filter } from '@framework/ui/components/Filter'
import { QuickFilter } from '@framework/ui/components/QuickFilter'
import { SortBy } from '@framework/ui/components/SortBy'
import { Dropdown, Skeleton, call, createResource, toast } from 'frappe-ui'
import { computed, reactive, ref, useTemplateRef } from 'vue'
import { useRouter } from 'vue-router'

// One row under the header, as desk v2 draws it: the quick filter, then the
// split field, Filter, Sort, Columns and More. They edit the view's state.
const props = defineProps({
  view: { type: Object, required: true },
  viewType: { type: String, required: true },
  fields: { type: Array, default: () => [] },
  permissions: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['export', 'breakdown'])

const router = useRouter()
const { isManager } = usersStore()
const { doctype, conditions, sort, settings } = props.view
const isKanban = props.viewType === 'kanban'
// the server picks the sort when the view has none, so it is known once rows load
const isSortKnown = computed(
  () => !!sort.value.length || !!props.view.data.value,
)
const { setSettings: setKanbanSettings } = useGenericKanbanActions(props.view)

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
  const field = withStandardUserFields(props.fields).find(
    (f) => f.fieldname === splitFieldname.value,
  )
  const label = isKanban ? __('Columns by') : __('Group by')
  return field ? `${label}: ${__(field.label)}` : label
})

const splitOptions = computed(() =>
  getViewSplitFields(props.fields, props.viewType).map((field) => ({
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
  if (props.viewType === 'list') {
    options.push(getBreakdownOption(() => emit('breakdown')))
  }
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

const kanbanSettingsControl = useTemplateRef('kanbanSettingsControl')
const columnSettings = useTemplateRef('columnSettings')
const toolbar = useTemplateRef('toolbar')

/** Open the toolbar's 'columns' or 'kanban' settings. */
function openControl(name) {
  if (name === 'kanban') return kanbanSettingsControl.value?.open()
  if (columnSettings.value?.open) return columnSettings.value.open()
  // frappe before frappe/frappe#49137 has no ColumnSettings open(): click its button
  toolbar.value?.querySelector('button[aria-label="Columns"]')?.click()
}

// the page's palette offers what the toolbar does
defineExpose({
  openControl,
  quickFilterFields,
  moreOptions: computed(() =>
    moreOptions.value.flatMap((group) => group.options),
  ),
})
</script>
