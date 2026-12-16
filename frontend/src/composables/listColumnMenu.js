import {
  requestGroupBy,
  takeGroupByRequest,
} from '@/composables/groupByRequest'
import {
  getInsertableColumns,
  hideColumn,
  insertColumn,
  moveColumn,
  restoreColumn,
} from '@/utils/columnMenu'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getViewSplitFields } from '@/utils/genericList'
import { getFilterableFields } from '@framework/ui/components/Filter'
import { toast } from 'frappe-ui'
import { computed } from 'vue'

/**
 * The list header menu's props and events (frappe#49238) for a list or Group by
 * view. They change the view's columns as the Columns panel does, so a standard
 * view saves them at once. `openFilter(fieldname)` opens the toolbar's Filter
 * with a new row for the field.
 */
export function useListColumnMenu({
  view,
  viewType,
  fields,
  router,
  openFilter,
}) {
  const { doctype, settings } = view
  const getColumns = () => settings.columns || []
  const setColumns = (columns) => (settings.columns = columns)

  // the picker shows translated labels; a column keeps the field's own
  const insertable = computed(() =>
    getInsertableColumns(fields.value, getColumns()),
  )

  function insert(payload) {
    const field = insertable.value.find(
      (column) => column.fieldname === payload.field.fieldname,
    )
    if (field) {
      setColumns(
        insertColumn(getColumns(), { ...payload, field }, fields.value),
      )
    }
  }

  // the menu's Move left/right and a header drag
  function move(payload) {
    setColumns(moveColumn(getColumns(), payload))
  }

  function hide({ fieldname }) {
    const { columns, hidden } = hideColumn(getColumns(), fieldname)
    if (!hidden) return
    setColumns(columns)
    toast(__('{0} hidden', [__(hidden.column.label)]), {
      action: {
        label: __('Undo'),
        onClick: () => setColumns(restoreColumn(getColumns(), hidden)),
      },
    })
  }

  // the list view opens the Group by view, which groups by the field and saves it;
  // a navigation that does not happen drops the request
  async function groupBy({ fieldname }) {
    if (viewType === 'group_by') return view.setSplitField(fieldname)
    requestGroupBy(doctype, fieldname)
    const route = getDoctypeRoute(doctype, null, { viewType: 'group_by' })
    const failure = await router.push(route).catch((error) => error)
    if (failure) takeGroupByRequest(doctype)
  }

  return computed(() => ({
    insertableColumns: insertable.value.map((column) => ({
      ...column,
      label: __(column.label),
    })),
    groupByFieldnames: getViewSplitFields(fields.value, 'group_by').map(
      (f) => f.fieldname,
    ),
    filterableFieldnames: getFilterableFields(fields.value, doctype).map(
      (f) => f.fieldname,
    ),
    groupedFieldname:
      viewType === 'group_by' ? settings.groupByField : undefined,
    onColumnFilter: ({ fieldname }) => openFilter(fieldname),
    onColumnGroupBy: groupBy,
    onColumnInsert: insert,
    onColumnMove: move,
    onColumnHide: hide,
  }))
}
