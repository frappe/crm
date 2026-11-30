<template>
  <div class="relative flex min-h-0 flex-1 flex-col">
    <GenericGroupedList
      v-if="groups"
      v-model:selection="selection"
      :groups="groups"
      :columns="listColumns"
      :rowLink="rowLink"
      gutter="1.25rem"
    >
      <template #cell="{ row, column }">
        <GenericCell
          :column="crmColumnOf(column)"
          :record="row"
          :options="cellOptions"
          @filter="(event) => applyFilter(event, column)"
          @like="(data) => emit('likeDoc', data)"
        />
      </template>
    </GenericGroupedList>
    <List
      v-else
      v-model:selection="selection"
      v-model:sort="sort"
      :columns="listColumns"
      :rows="rows"
      :loading="loading"
      :rowLink="rowLink"
      gutter="1.25rem"
      @column-resize="
        ({ fieldname, width }) => setColumnWidth(fieldname, width)
      "
      @column-reset="({ fieldname }) => setColumnWidth(fieldname, undefined)"
    >
      <template #cell="{ row, column }">
        <GenericCell
          :column="crmColumnOf(column)"
          :record="row"
          :options="cellOptions"
          @filter="(event) => applyFilter(event, column)"
          @like="(data) => emit('likeDoc', data)"
        />
      </template>
    </List>
    <ListBulkBar v-model:selection="selection" :actions="selectionActions" />
  </div>
  <ListFooter
    :pageSize="pageSize"
    class="px-5"
    :rowCount="rowCount"
    :totalCount="totalCount"
    :hasCounts="!!list.data"
    :pageSizeOptions="[20, 50, 100]"
    @load-more="emit('loadMore')"
    @page-size="(size) => emit('pageSize', size)"
  />
  <ListBulkActions
    ref="bulkActions"
    :modelValue="list"
    :doctype="doctype"
    :options="bulkActionOptions"
    @export="emit('export', selection)"
  />
</template>

<script setup>
import GenericCell from '@/components/ListViews/GenericCell.vue'
import GenericGroupedList from '@/components/ListViews/GenericGroupedList.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getBulkActionOptions, getListColumns } from '@/utils/genericList'
import { List, ListBulkBar, ListFooter } from '@framework/ui/experimental/List'
import { computed, ref, watch } from 'vue'

const NOT_FILTERED_TYPES = ['Datetime', 'Time']

// The table is @framework/ui's List, as desk v2 draws its lists; CRM keeps the
// cells and bulk actions. A Group by view draws its groups.
const props = defineProps({
  doctype: { type: String, required: true },
  rows: { type: Array, default: () => [] },
  // [{label, group, rows}] for a Group by view
  groups: { type: Array, default: null },
  // CRM's columns: {key, label, type, options, width}
  columns: { type: Array, default: () => [] },
  cellOptions: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  pageSize: { type: Number, default: 20 },
  rowCount: { type: Number, default: 0 },
  totalCount: { type: Number, default: 0 },
  // the list's data and reload, as ListBulkActions reads them
  list: { type: Object, required: true },
})

const emit = defineEmits([
  'loadMore',
  'pageSize',
  'columnResize',
  'applyFilter',
  'likeDoc',
  'selectionsChanged',
  'export',
])

const sort = defineModel('sort', { type: Array, default: () => [] })

const bulkActions = ref(null)
const selection = ref([])

// one object per permissions answer: the bulk actions read it, so a new
// object on every render would re-render this list forever
const bulkActionOptions = computed(() =>
  getBulkActionOptions(props.list.data?.permissions),
)

const listColumns = computed(() => getListColumns(props.columns))

const selectionActions = computed(() => {
  const actions = bulkActions.value?.bulkActions(
    new Set(selection.value),
    () => (selection.value = []),
  )
  return (actions || []).map((action) => ({
    label: action.label,
    theme: action.label === __('Delete') ? 'red' : 'gray',
    onClick: () => action.onClick(),
  }))
})

watch(selection, (value) => emit('selectionsChanged', new Set(value)))

function rowLink(row) {
  return getDoctypeRoute(props.doctype, row.name)
}

function crmColumnOf(column) {
  return props.columns.find((c) => c.key === column.fieldname) || {}
}

// the first column opens the record; a click elsewhere filters by its value
function applyFilter({ event, value }, column) {
  const crmColumn = crmColumnOf(column)
  if (listColumns.value.indexOf(column) === 0) return
  if (NOT_FILTERED_TYPES.includes(crmColumn.type)) return
  event.stopPropagation()
  event.preventDefault()
  emit('applyFilter', { fieldname: crmColumn.key, value })
}

// a resize, or a reset back to auto width, is saved with the view's columns
function setColumnWidth(fieldname, width) {
  emit('columnResize', { fieldname, width })
}

defineExpose({
  customListActions: computed(() => bulkActions.value?.customListActions),
})
</script>
