// Which cells of a generic list can be edited in place, and what each column
// tells the shared List: its field, whether it edits and whether it opens the row.
import { evaluateDependsOnValue } from '@/utils/expressions'
import { getLockReason, getLockedFields } from '@/utils/recordPage'

const NOT_FILTERED_TYPES = ['Datetime', 'Time']
// JSON lists: their raw value as a filter would match only that exact list
// (an assignee's cell filters by the person clicked)
const NOT_FILTERED_KEYS = ['_user_tags', '_comments', '_liked_by']

// fields an action owns, never typed in: a lead is converted by Convert to Deal
const ACTION_FIELDS = { 'CRM Lead': ['converted'] }

// fieldtypes the field kit edits inside a 40px cell; long text, tables, files and
// Dynamic Link (it reads its doctype from another field) stay read-only
const INLINE_FIELDTYPES = [
  'Data',
  'Phone',
  'Autocomplete',
  'Select',
  'Link',
  'Date',
  'Datetime',
  'Time',
  'Int',
  'Float',
  'Currency',
  'Percent',
  'Duration',
  'Check',
  'Rating',
]

/**
 * Whether a field can ever be edited from a list cell: a fieldtype the kit
 * edits inline, not read-only, fetched, virtual or set-only-once, at
 * permission level 0 (the server refuses the rest), and not set by an action.
 */
export function isFieldEditable(field) {
  if (!field || !INLINE_FIELDTYPES.includes(field.fieldtype)) return false
  if (ACTION_FIELDS[field.parent]?.includes(field.fieldname)) return false
  if (field.read_only || field.fetch_from || field.is_virtual) return false
  return !field.set_only_once && Number(field.permlevel || 0) <= 0
}

/**
 * Whether the record page would let the field be edited on this record, as
 * shownField decides it: a field the page locks (submitted, cancelled, a
 * workflow) is read-only, and a page script's read_only wins over
 * read_only_depends_on. `doc` is the row or the loaded record, `overrides`
 * the page scripts' field properties, `roles` the user's (null: not known yet).
 */
export function isEditableOn(
  field,
  { doc = {}, overrides = {}, meta, roles = null },
) {
  if (!isFieldEditable(field)) return false
  const reason = getLockReason({ meta, doc, canWrite: true, roles })
  if (getLockedFields(meta, reason).includes(field.fieldname)) return false
  const override = overrides[field.fieldname]
  if (override?.read_only !== undefined) return !override.read_only
  return !isTrueOn(field.read_only_depends_on, doc)
}

/** Whether the field must hold a value on this record: reqd (a page script's first) or mandatory_depends_on. */
export function isRequiredOn(field, { doc = {}, overrides = {} } = {}) {
  const override = overrides[field?.fieldname]
  const reqd = override?.reqd !== undefined ? override.reqd : field?.reqd
  return Boolean(reqd) || isTrueOn(field?.mandatory_depends_on, doc)
}

/** Whether deciding the field needs the whole record: a depends-on rule reads fields the row may lack. */
export function dependsOnRecord(field) {
  return Boolean(field?.read_only_depends_on || field?.mandatory_depends_on)
}

function isTrueOn(expression, doc) {
  return Boolean(expression && evaluateDependsOnValue(expression, doc))
}

/**
 * The shared List's columns with what an editable list needs: the meta `field`
 * of each column, `editable` and `opensRow` on the first. Columns with no meta
 * field (standard and synthetic ones) stay read-only.
 */
export function getEditableColumns(columns, meta) {
  const fields = meta?.fields || []
  return columns.map((column, index) => {
    const field = fields.find((f) => f.fieldname === column.fieldname)
    return {
      ...column,
      field: field || undefined,
      editable: isFieldEditable(field),
      opensRow: index === 0,
    }
  })
}

/** Whether a field may hold no value on any record: neither reqd nor required by a rule. */
export function isFieldRequired(field) {
  return Boolean(field?.reqd || field?.mandatory_depends_on)
}

/** A value as the List copies it: text, a number as written, empty for none. */
export function getCellText(value) {
  if (value == null) return ''
  return typeof value === 'object' ? JSON.stringify(value) : String(value)
}

/** Whether a click or the cell menu can filter the list by a column's value. */
export function canFilterBy(column) {
  return (
    !NOT_FILTERED_TYPES.includes(column.type) &&
    !NOT_FILTERED_KEYS.includes(column.key)
  )
}
