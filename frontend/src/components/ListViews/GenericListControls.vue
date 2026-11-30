<template>
  <div class="flex items-start justify-between gap-2 px-5 pb-2 pt-3">
    <div class="flex min-w-0 flex-1 flex-col">
      <QuickFilter v-model:filters="conditions" :doctype="doctype" />
    </div>
    <div class="flex shrink-0 items-center gap-2">
      <Dropdown v-if="viewType !== 'list'" :options="splitOptions">
        <Button :label="splitLabel" iconRight="lucide-chevron-down" />
      </Dropdown>
      <Filter v-model="conditions" :doctype="doctype" />
      <SortBy v-model="sort" :doctype="doctype" />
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
import { getCrmColumns, getSettingsColumns } from '@/utils/genericListView'
import { ColumnSettings } from '@framework/ui/components/ColumnSettings'
import { Filter } from '@framework/ui/components/Filter'
import { QuickFilter } from '@framework/ui/components/QuickFilter'
import { SortBy } from '@framework/ui/components/SortBy'
import { Dropdown } from 'frappe-ui'
import { computed, reactive } from 'vue'
import { useRouter } from 'vue-router'

// One row under the header, as desk v2 draws it: the quick filter, then the
// split field, Filter, Sort, Columns and More. They edit the view's state.
const props = defineProps({
  view: { type: Object, required: true },
  viewType: { type: String, required: true },
  fields: { type: Array, default: () => [] },
  permissions: { type: Object, default: () => ({}) },
})

const emit = defineEmits(['export'])

const router = useRouter()
const { doctype, conditions, sort, settings } = props.view
const isKanban = props.viewType === 'kanban'
const { setSettings: setKanbanSettings } = useGenericKanbanActions(props.view)

// columns CRM draws itself, offered beside the meta fields
const syntheticColumns = [{ key: '_liked_by', label: __('Like') }]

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

const moreOptions = computed(() => {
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
