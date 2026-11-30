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
    v-model:pageSize="pageLengthCount"
    class="px-5"
    :rowCount="options.rowCount"
    :totalCount="options.totalCount"
    :hasCounts="!!list.data"
    :pageSizeOptions="[20, 50, 100]"
    @load-more="emit('loadMore')"
    @page-size="(size) => emit('updatePageCount', size)"
  />
  <ListBulkActions
    ref="bulkActions"
    v-model="list"
    :doctype="doctype"
    :options="bulkActionOptions"
    @export="emit('export')"
  />
</template>

<script setup>
import GenericCell from '@/components/ListViews/GenericCell.vue'
import GenericGroupedList from '@/components/ListViews/GenericGroupedList.vue'
import ListBulkActions from '@/components/ListBulkActions.vue'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import {
  getBulkActionOptions,
  getListColumns,
  getOrderBy,
  getSort,
} from '@/utils/genericList'
import { List, ListBulkBar, ListFooter } from '@framework/ui/experimental/List'
import { computed, ref, watch } from 'vue'

// The table is @framework/ui's List, as desk v2 draws its lists; CRM keeps the
// view settings, cells and bulk actions. A Group by view draws its groups.
const props = defineProps({
  doctype: { type: String, required: true },
  rows: { type: Array, default: () => [] },
  // [{label, group, rows}] for a Group by view
  groups: { type: Array, default: null },
  cellOptions: { type: Object, default: () => ({}) },
  loading: { type: Boolean, default: false },
  options: {
    type: Object,
    default: () => ({ totalCount: 0, rowCount: 0 }),
  },
})

const emit = defineEmits([
  'loadMore',
  'updatePageCount',
  'columnWidthUpdated',
  'applyFilter',
  'likeDoc',
  'selectionsChanged',
  'sort',
  'export',
])

const pageLengthCount = defineModel({ type: Number })
const list = defineModel('list', { type: Object })

const bulkActions = ref(null)
const selection = ref([])

// one object per permissions answer: the bulk actions read it, so a new
// object on every render would re-render this list forever
const bulkActionOptions = computed(() =>
  getBulkActionOptions(list.value.data?.permissions),
)

const crmColumns = computed(() => list.value.data?.columns || [])
const listColumns = computed(() =>
  getListColumns(crmColumns.value, {
    autoWidth: !!list.value.data?.is_default,
  }),
)

const sort = computed({
  get: () => getSort(list.value.params?.order_by || list.value.data?.order_by),
  set: (value) => emit('sort', getOrderBy(value)),
})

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
  return crmColumns.value.find((c) => c.key === column.fieldname) || {}
}

// ViewControls reads the clicked value from `item`, and skips the first column
function applyFilter({ event, value }, column) {
  emit('applyFilter', {
    event,
    idx: listColumns.value.indexOf(column),
    column: crmColumnOf(column),
    item: value ?? '',
    firstColumn: crmColumns.value[0],
  })
}

// a resize, or a reset back to auto width, is saved with the view's columns
function setColumnWidth(fieldname, width) {
  const column = crmColumns.value.find((c) => c.key === fieldname)
  if (!column) return
  column.width = width
  emit('columnWidthUpdated', column)
}

defineExpose({
  customListActions: computed(() => bulkActions.value?.customListActions),
})
</script>
