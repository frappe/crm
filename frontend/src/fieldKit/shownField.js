import { evaluateDependsOnValue, isNull } from '@/utils'

// desk's frappe.model.no_value_type, less the breaks: nothing to be empty, so never hidden as empty
const NO_VALUE_TYPES = [
  'Attachment Gallery',
  'HTML',
  'Table',
  'Table MultiSelect',
  'Button',
  'Image',
  'Heading',
]

/**
 * One field as a surface draws it: the layout entry with a script's
 * overrides (keyed by fieldname) applied, and `read_only`, `reqd` and
 * `visible` decided. A script's `read_only` wins over `read_only_depends_on`,
 * a field the page locked wins over both, and a script's `hidden` wins over
 * everything. A preview (the layout editor's) shows every field.
 */
export function shownField(layoutField, context) {
  const { doc, overrides = {}, lockedFields, preview } = context
  const script = overrides[layoutField.fieldname]
  const field = { ...layoutField, ...script }

  // a masked field holds the server's placeholder: no script makes it editable
  const readOnly =
    Boolean(layoutField.masked) ||
    Boolean(lockedFields?.has(field.fieldname)) ||
    (script?.read_only !== undefined
      ? Boolean(script.read_only)
      : Boolean(field.read_only) ||
        Boolean(
          field.read_only_depends_on &&
            evaluateDependsOnValue(field.read_only_depends_on, doc),
        ))
  const reqd =
    Boolean(field.reqd) ||
    Boolean(
      field.mandatory_depends_on &&
        evaluateDependsOnValue(field.mandatory_depends_on, doc),
    )

  const shown = { ...field, read_only: readOnly, reqd }
  shown.visible = preview || isVisible(shown, script?.hidden, doc)
  return shown
}

function isVisible(field, scriptHidden, doc) {
  if (scriptHidden !== undefined) return !scriptHidden
  const readOnly = field.read_only || field.fieldtype === 'Read Only'
  // only a read-only field reads its value, so typing in one does not redecide every field
  const hideEmpty =
    readOnly &&
    isNull(doc[field.fieldname]) &&
    Number(window.sysdefaults?.hide_empty_read_only_fields ?? 1)
  const shownValue =
    ['Check', ...NO_VALUE_TYPES].includes(field.fieldtype) ||
    !readOnly ||
    !hideEmpty
  const conditionMet =
    !field.depends_on || evaluateDependsOnValue(field.depends_on, doc)
  return shownValue && Boolean(conditionMet) && !field.hidden
}
