// What the list header's right-click menu does to a view's columns (CRM's
// columns: { key, label, type, options, width }). No page state, so tests need no page.
import { getCrmColumns } from '@/utils/genericListView'
import { getColumnOptions } from '@framework/ui/components/ColumnSettings'
import { camelize, toHandlerKey } from 'vue'

// columns CRM draws itself, offered beside the meta fields; labels untranslated
export const SYNTHETIC_COLUMNS = [
  { key: '_liked_by', label: 'Like' },
  { key: '_assign', label: 'Assigned To' },
  { key: '_user_tags', label: 'Tags' },
  { key: '_comments', label: 'Comments' },
]

/** The fields the Columns picker offers that the view does not show, as { fieldname, label }. */
export function getInsertableColumns(fields = [], columns = []) {
  const shown = new Set(columns.map((column) => column.key))
  return getColumnOptions(fields, SYNTHETIC_COLUMNS)
    .filter((option) => !shown.has(option.fieldname))
    .map(({ fieldname, label }) => ({ fieldname, label }))
}

/** `field` ({ fieldname, label }) on `side` of the column `fieldname`, with no width. */
export function insertColumn(columns, { fieldname, side, field }, fields = []) {
  const index = columns.findIndex((column) => column.key === fieldname)
  if (index < 0) return columns
  const [added] = getCrmColumns([field], fields)
  const at = side === 'left' ? index : index + 1
  return [...columns.slice(0, at), added, ...columns.slice(at)]
}

/** The columns after a column-move (frappe#49238): `fieldname` just before the column `before`, or last when it is null. */
export function moveColumn(columns, { fieldname, before }) {
  const column = columns.find((c) => c.key === fieldname)
  if (!column || column.key === before) return columns
  const rest = columns.filter((c) => c !== column)
  const to =
    before == null ? rest.length : rest.findIndex((c) => c.key === before)
  if (to < 0) return columns
  return [...rest.slice(0, to), column, ...rest.slice(to)]
}

/** The columns without `fieldname`, and what Undo needs to put it back. */
export function hideColumn(columns, fieldname) {
  const index = columns.findIndex((column) => column.key === fieldname)
  if (index < 0) return { columns, hidden: null }
  return {
    columns: columns.filter((_, i) => i !== index),
    hidden: { column: columns[index], index },
  }
}

/** A hidden column back at its place, with its width; once only. */
export function restoreColumn(columns, { column, index }) {
  if (columns.some((c) => c.key === column.key)) return columns
  const at = Math.min(index, columns.length)
  return [...columns.slice(0, at), column, ...columns.slice(at)]
}

/**
 * The props and `on<Event>` listeners of `bindings` that `component` declares.
 * A List without frappe#49238 gets none: it would pass them on to its root
 * element, and its right-click stays the browser's.
 */
export function getSupportedBindings(component, bindings) {
  if (!bindings) return {}
  const names = (option) =>
    Array.isArray(option) ? option : Object.keys(option ?? {})
  const props = new Set(names(component.props))
  const listeners = new Set(
    names(component.emits).map((event) => toHandlerKey(camelize(event))),
  )
  return Object.fromEntries(
    Object.entries(bindings).filter(
      ([key]) => props.has(key) || listeners.has(key),
    ),
  )
}
