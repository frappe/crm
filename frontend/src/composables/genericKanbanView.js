import { setRecordValue } from '@/data/recordValue'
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

  // the record's own hook for the field runs first: a drop on Lost asks why,
  // and Cancel puts the card back
  async function moveCard({ item, to, kanban_columns }) {
    try {
      const field = settings.columnField
      if (await setRecordValue(doctype, item, field, to)) {
        setColumns(kanban_columns)
      }
    } catch (error) {
      toast.error(
        error?.messages?.[0] || __('Could not move the card. Reverting.'),
      )
    }
    view.load()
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
      data.hidden_columns,
    )
  }

  /** KanbanSettings' update: the column field, the card title and the card fields. */
  function setSettings({ column_field, title_field, kanban_fields }) {
    if (column_field) view.setSplitField(column_field)
    if (title_field) settings.titleField = title_field
    if (kanban_fields) settings.cardFields = kanban_fields
  }

  return { update, loadMore, setSettings }
}
