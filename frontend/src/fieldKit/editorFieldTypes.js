import { getFieldTypes } from '@framework/ui/FormLayout'
import './fieldTypes'

// Offered before the kit, though the kit has no control of its own for them: it draws a text
// input, and a form drops Fold and Attachment Gallery. Kept until the owner rules on what the
// layout editors offer (frappe/crm#3803, "Layout editors").
const WITHOUT_CONTROL = [
  'Attachment Gallery',
  'Barcode',
  'Fold',
  'Icon',
  'Signature',
  'Vue Component',
]

// what each layout editor leaves out
const LEFT_OUT = {
  details: ['Signature'],
  sidePanel: ['Table', 'Table MultiSelect', 'Image', 'Signature'],
  gridColumns: ['Table', 'Table MultiSelect', 'Image'],
}

/**
 * The fieldtypes a layout editor offers: the kit registry's (CRM's own
 * included), less what that editor leaves out. `editor` is `details` (Details,
 * Quick Entry and the Grid Row layout), `sidePanel` or `gridColumns`.
 */
export function editorFieldTypes(editor) {
  return [...getFieldTypes(), ...WITHOUT_CONTROL].filter(
    (fieldtype) => !LEFT_OUT[editor].includes(fieldtype),
  )
}
