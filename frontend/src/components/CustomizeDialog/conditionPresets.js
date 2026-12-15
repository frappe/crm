import { sayRow, writeCondition } from './conditionText'

// fields that hold no value a condition can read; a meta's fields have the layout breaks too
const NO_VALUE_TYPES = [
  'Section Break',
  'Column Break',
  'Tab Break',
  'Table',
  'Table MultiSelect',
  'HTML',
  'Button',
  'Image',
  'Heading',
  'Fold',
  'Password',
  'Signature',
  'Geolocation',
]

/** The fields a condition can name, in the doctype's order: not hidden, not the field itself. */
export function getConditionFields(fields, ownFieldname) {
  return Object.values(fields).filter(
    (field) =>
      field.fieldname !== ownFieldname &&
      !field.hidden &&
      !field.is_new &&
      !NO_VALUE_TYPES.includes(field.fieldtype),
  )
}

/** A Select field's options, without the blank first line. */
export function getSelectOptions(field) {
  return (field?.options || '')
    .split('\n')
    .map((option) => option.trim())
    .filter(Boolean)
}

/** The doctype's `status` field when it is a Select or a Link: its values come first in the list. */
export function getStatusField(fields) {
  const field = fields.status
  return field && ['Select', 'Link'].includes(field.fieldtype) ? field : null
}

/**
 * The ready sentences of a condition picker, as Combobox options `{ label, value }`
 * with the condition text as the value. `listed` show before any typing: each
 * status value and each Check "is on". `typed` show only for a search: each
 * Select option, each Check "is off", and "is set" / "is empty" for every field.
 */
export function getSentences(fields, { ownFieldname, statusValues = [] }) {
  const conditionFields = getConditionFields(fields, ownFieldname)
  const status = getStatusField(fields)
  const sentence = (fieldname, operator, value = '') => {
    const row = { fieldname, operator, value }
    return {
      label: sayRow(row, fields),
      value: writeCondition({ join: 'and', rows: [row] }),
    }
  }
  const isStatus = (field) => status && field.fieldname === status.fieldname
  const listed = [
    ...(status && status.fieldname !== ownFieldname
      ? statusValues.map((value) => sentence(status.fieldname, 'eq', value))
      : []),
    ...conditionFields
      .filter((field) => field.fieldtype === 'Check')
      .map((field) => sentence(field.fieldname, 'on')),
  ]
  const typed = conditionFields.flatMap((field) => {
    if (field.fieldtype === 'Check') return [sentence(field.fieldname, 'off')]
    const options =
      field.fieldtype === 'Select' && !isStatus(field)
        ? getSelectOptions(field).map((value) =>
            sentence(field.fieldname, 'eq', value),
          )
        : []
    return [
      ...options,
      sentence(field.fieldname, 'set'),
      sentence(field.fieldname, 'empty'),
    ]
  })
  return { listed, typed }
}

/** A field's three conditions: the text each is stored in, and the switch Required and Read-only fold in. */
export function getConditionKinds() {
  return [
    {
      key: 'visible',
      title: __('Visible'),
      empty: __('Always'),
      textKey: 'depends_on',
    },
    {
      key: 'required',
      title: __('Required'),
      empty: __('Never'),
      textKey: 'mandatory_depends_on',
      switchKey: 'reqd',
    },
    {
      key: 'readOnly',
      title: __('Read-only'),
      empty: __('Never'),
      textKey: 'read_only_depends_on',
      switchKey: 'read_only',
    },
  ]
}

/**
 * A section's one condition: Always is no condition, Never turns `hidden` on
 * and keeps the saved text, as Required's Always keeps it.
 */
export function getSectionVisibleKind() {
  return {
    key: 'visible',
    title: __('Visible'),
    empty: __('Always'),
    textKey: 'depends_on',
    switchKey: 'hidden',
    switchPick: NEVER,
    switchValues: [false, true],
  }
}

/** The picker's values for "Always", "Never" and for no condition (Visible "Always", or "Never"). */
export const ALWAYS = '@always'
export const NEVER = '@never'
export const EMPTY = '@empty'

/** What turns a kind's switch on (Always, or a section's Never), and the switch's off and on values. */
export function getSwitch(kind) {
  const pick = kind.switchPick || ALWAYS
  const [off, on] = kind.switchValues || [0, 1]
  return { pick, label: pick === NEVER ? __('Never') : __('Always'), off, on }
}

/**
 * What a pick in a condition picker changes, as `[key, value]` pairs: the
 * switch's pick turns it on and keeps the saved text; no condition clears
 * both; a condition turns the switch off and sets the text.
 */
export function getPickChanges(kind, isOn, picked) {
  const { switchKey, textKey } = kind
  const { pick, off, on } = getSwitch(kind)
  if (switchKey && picked === pick) return [[switchKey, on]]
  const changes = switchKey && isOn ? [[switchKey, off]] : []
  return [...changes, [textKey, picked === EMPTY ? '' : picked]]
}
