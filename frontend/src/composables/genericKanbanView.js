import {
  getKanbanSettingsColumns,
  mergeKanbanColumns,
} from '@/utils/genericListView'
import { call, toast } from 'frappe-ui'

/** What KanbanView and KanbanSettings ask of a generic list view's kanban settings. */
export function useGenericKanbanActions(view) {
  const { doctype, settings } = view

  /** KanbanView's update: a card moved, the columns changed, or new columns asked for. */
  function update(data) {
    if (data.item && data.to) return moveCard(data)
    if (data.fetchNewColumns) return addNewColumns()
    setColumns(data.kanban_columns)
  }

  function setColumns(columns) {
    if (columns) settings.kanbanColumns = getKanbanSettingsColumns(columns)
  }

  function loadMore(name) {
    settings.kanbanColumns = settings.kanbanColumns.map((column) =>
      column.name === name
        ? { ...column, page_length: (column.page_length || 20) + 20 }
        : column,
    )
  }

  async function moveCard({ item, to, kanban_columns }) {
    try {
      await call('frappe.client.set_value', {
        doctype,
        name: item,
        fieldname: { [settings.columnField]: to },
      })
      setColumns(kanban_columns)
      view.load()
    } catch {
      toast.error(__('Could not move the card. Reverting.'))
      view.load()
    }
  }

  // the server lists every column when sent none; add the ones the view lacks
  async function addNewColumns() {
    const data = await call('crm.api.list_view.get_kanban_view', {
      ...view.getParams(),
      kanban_columns: null,
    })
    const names = data.columns.map((column) => column.name)
    settings.kanbanColumns = mergeKanbanColumns(
      settings.kanbanColumns || [],
      names,
    )
  }

  /** KanbanSettings' update: the column field, the card title, the card fields and the column total. */
  function setSettings(data) {
    const { column_field, title_field, kanban_fields } = data
    if (column_field) view.setSplitField(column_field)
    if (title_field) settings.titleField = title_field
    if (kanban_fields) settings.cardFields = kanban_fields
    // null is a choice: no total
    if ('column_total' in data) settings.columnTotal = data.column_total
  }

  return { update, loadMore, setSettings }
}
