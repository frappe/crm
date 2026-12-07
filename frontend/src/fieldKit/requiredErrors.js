import { fieldErrorKey } from '@framework/ui/fields'
import { isEmptyValue } from '@/utils/fieldTransforms'
import { toRaw } from 'vue'
import { rowAddressKey } from './rowEdits'

/**
 * The kit's field errors for the required fields a failed save found empty
 * (`document.missingRequired`, see `useDocument`), while they stay empty: a
 * value clears its mark, and so does a reloaded or new doc. A child row's mark
 * is on its cell, while the row is still in its table.
 */
export function requiredErrors(document) {
  const errors = {}
  const marked = document.missingRequired
  if (!marked || toRaw(marked.doc) !== toRaw(document.doc)) return errors
  for (const missing of marked.fields) {
    const { fieldname, row, table } = missing
    if (row && !(document.doc?.[table] || []).includes(row)) continue
    if (!isEmptyValue((row || document.doc || {})[fieldname])) continue
    const key = row
      ? fieldErrorKey({
          parentfield: table,
          key: rowAddressKey(row),
          fieldname,
        })
      : fieldname
    errors[key] = __('{0} is required', [__(missing.fieldLabel)])
  }
  return errors
}
