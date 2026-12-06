import { markRaw } from 'vue'
import { applyColumnPatches } from '@framework/ui/FormLayout'
import { applyContactOrganizationGrouping } from '@/utils/fieldTransforms'
import { toFieldNode } from './fieldNode'
import { buttonOf, rowOverrides, toFormLayout } from './formLayout'
import GridCell from './GridCell.vue'
import { rowAddressKey } from './rowEdits'
import { scriptColumnPatches } from './scriptPatch'
import GroupedLinkField from './GroupedLinkField.vue'

// the fieldtypes CRM's column editor does not offer as columns
const NOT_COLUMNS = [
  'Section Break',
  'Column Break',
  'Tab Break',
  'Table',
  'Table MultiSelect',
  'Image',
]

/**
 * A Table field's node as CRM's grid draws it. The columns are the ones the user
 * picked in the column editor (with their widths), else the child's in-list-view
 * fields. A script's `table.column` properties reach every row through the kit's
 * `applyColumnPatches`, and `table.column:row` its own row's cell (`GridCell`). The
 * row dialog draws the child's Grid Row layout. With the child's `editable_grid`
 * off, the cells read and a row is edited in its dialog.
 *
 * `context`: the record (`doc`, `doctype`), the scripts' `overrides`, CRM's
 * `users`, the child's `childDoctype`, `childFields` (meta) and `editable`, the
 * user's `gridView` columns, the Grid Row layout's `rowTabs`, and `runButton`.
 */
export function toTableNode(node, context) {
  const table = node.fieldname
  // a table that reads, or edits its rows in the dialog, reads in every cell whatever a row says
  const locked = !context.editable || Boolean(node.readOnly)
  const columns = gridColumns(context.childFields, context.gridView).map(
    (field) => columnNode(field, table, { ...context, locked }),
  )
  // `editableGrid` is for the kit's row-click dialog (frappe/crm#3881); until then the cells read
  const patched = applyColumnPatches(
    { ...node, childFields: columns, editableGrid: context.editable },
    scriptColumnPatches(context.overrides, table),
  )
  if (!context.editable) patched.childFields = patched.childFields.map(reads)
  // set after the column patches, so a row's own properties win over its column's; the
  // dialog hands the row as it opened, and its layout reads the live row as it changes
  if (context.rowTabs)
    patched.rowLayout = (opened) =>
      toFormLayout(
        context.rowTabs,
        rowContext(liveRow(context.doc, table, opened), table, context),
      )
  return patched
}

/** The child fields a grid shows: the user's pick with its widths, else the in-list-view ones. */
export function gridColumns(fields = [], gridView = []) {
  const offered = fields.filter(
    (field) => !field.hidden && !NOT_COLUMNS.includes(field.fieldtype),
  )
  if (gridView?.length)
    return gridView
      .map(({ fieldname, columns }) => {
        const field = offered.find((f) => f.fieldname === fieldname)
        return field && { ...field, columns }
      })
      .filter(Boolean)
  const listed = offered.filter((field) => field.in_list_view)
  return listed.length ? listed : offered
}

// a Link's own filters are read per row, in its cell
function columnNode(field, table, context) {
  const node = toFieldNode(
    { ...field, link_filters: undefined },
    { users: context.users },
  )
  if (field.fieldtype === 'Button')
    node.ui = buttonOf(field, { onButton: context.runButton })
  const cell = cellOf(field, table, context)
  if (cell)
    node.ui = {
      ...node.ui,
      component: markRaw(GridCell),
      props: { ...node.ui?.props, ...cell },
    }
  return node
}

// what a column's cell decides per row, which the kit's cell does not know
function cellOf(field, table, context) {
  const cell = {}
  const prefix = `${table}.${field.fieldname}:`
  if (
    Object.keys(context.overrides || {}).some((key) => key.startsWith(prefix))
  )
    cell.rowProperties = (row) =>
      rowOverrides(context.overrides, table, row?.name)[field.fieldname]
  if (field.link_filters) cell.linkFilters = field.link_filters
  if (field.fetch_from) cell.fetchFrom = field.fetch_from
  const grouped = applyContactOrganizationGrouping(
    field,
    context.doc,
    context.doctype,
  )
  if (grouped.grouping)
    Object.assign(cell, {
      control: markRaw(GroupedLinkField),
      grouping: grouped.grouping,
      panel: true,
    })
  return Object.keys(cell).length ? { ...cell, locked: context.locked } : null
}

function liveRow(doc, table, opened) {
  const key = rowAddressKey(opened)
  return (
    (doc?.[table] || []).find((row) => rowAddressKey(row) === key) || opened
  )
}

function reads(column) {
  return { ...column, override: { ...column.override, readOnly: true } }
}

// a row in its dialog: its column's and its own script properties, its record as parent
function rowContext(row, table, context) {
  return {
    doc: row,
    doctype: context.childDoctype,
    overrides: rowOverrides(context.overrides, table, row?.name),
    parent: context.doc,
    users: context.users,
    onButton: (field) => context.runButton?.(field, row),
  }
}
