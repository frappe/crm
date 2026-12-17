import { getFieldTypes } from '@framework/ui/FormLayout'
import './fieldTypes'

const BREAKS = ['Section Break', 'Column Break', 'Tab Break']

// what each layout editor leaves out of the registry's types
const LEFT_OUT = {
  details: [],
  sidePanel: ['Table', 'Table MultiSelect', 'Image'],
  // Frappe has no table in a table row; a gallery holds no value of the row's own
  gridRow: ['Table', 'Table MultiSelect', 'Attachment Gallery'],
  gridColumns: ['Table', 'Table MultiSelect', 'Image', 'Attachment Gallery'],
}

/**
 * The fieldtypes a layout editor offers: the kit registry's (CRM's own
 * included), less what that editor leaves out. A type the kit has no control
 * for is not offered (owner, frappe/crm#3803). `editor` is `details` (Details,
 * Quick Entry, Required Fields), `gridRow`, `sidePanel` or `gridColumns`.
 */
export function editorFieldTypes(editor) {
  return getFieldTypes().filter(
    (fieldtype) => !LEFT_OUT[editor].includes(fieldtype),
  )
}

/** Whether a grid shows a child field as a column; one the kit has no control for still shows, as text. */
export function isGridColumn(field) {
  return ![...BREAKS, ...LEFT_OUT.gridColumns].includes(field.fieldtype)
}
