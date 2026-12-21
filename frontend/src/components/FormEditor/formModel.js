import {
  addSection,
  findField,
  getKeys,
  moveField,
  removeField,
} from './formLayout'

/*
 * The form editor's model: { title, description, submitLabel, rows, sections,
 * hidden }. `rows` holds every field the form may hold, keyed by `key`; the
 * layout (`sections`, see formLayout.js) decides which are on the form. A row
 * is { key, fieldname, label, fieldtype, options, reqd, locked, isNew, type,
 * copiedType, description, saved }: `isNew` rows are fields still to make, `type`
 * their NEW_FIELD_TYPES key, `copiedType` a type only a copied form gives (a
 * dropdown's options or a tick box), `saved` the form row read back.
 * `hidden` is the form's hidden values: { fieldname, label, fieldtype, options, default }.
 */

export const NEW_FIELD_TYPES = [
  { value: 'text', label: () => __('Text'), fieldtype: 'Data' },
  { value: 'long', label: () => __('Long text'), fieldtype: 'Small Text' },
  { value: 'number', label: () => __('Number'), fieldtype: 'Int' },
  { value: 'date', label: () => __('Date'), fieldtype: 'Date' },
  {
    value: 'email',
    label: () => __('Email'),
    fieldtype: 'Data',
    options: 'Email',
  },
  {
    value: 'phone',
    label: () => __('Phone'),
    fieldtype: 'Data',
    options: 'Phone',
  },
  // only a copied form's field takes these: the editor has no options box
  {
    value: 'select',
    label: () => __('Dropdown'),
    fieldtype: 'Select',
    copied: true,
  },
  {
    value: 'check',
    label: () => __('Checkbox'),
    fieldtype: 'Check',
    copied: true,
  },
]

/* The types a new field may switch to: a copied field keeps its own copied type on offer. */
export function getTypeOptions(row) {
  return NEW_FIELD_TYPES.filter(
    (type) => !type.copied || type.value === row?.copiedType,
  ).map((type) => ({ label: type.label(), value: type.value }))
}

const LONG_TYPES = [
  'Small Text',
  'Text',
  'Long Text',
  'Text Editor',
  'HTML Editor',
  'Markdown Editor',
]

let lastKey = 0
export function newField(label = '', type = 'text') {
  return {
    key: `new-${++lastKey}`,
    fieldname: '',
    label,
    reqd: false,
    locked: false,
    isNew: true,
    type,
    description: '',
  }
}

/* A row for a field of the doctype, not on the form yet; one it requires is locked on. */
export function rowFromField(field) {
  return {
    key: field.fieldname,
    fieldname: field.fieldname,
    label: field.label || field.fieldname,
    fieldtype: field.fieldtype,
    options: field.options ?? '',
    reqd: Boolean(field.reqd),
    locked: Boolean(field.reqd),
    isNew: false,
    description: '',
  }
}

export function guessType(label) {
  const text = label.toLowerCase()
  if (/e-?mail/.test(text)) return 'email'
  if (/phone|mobile|whatsapp/.test(text)) return 'phone'
  if (/date|day|when/.test(text)) return 'date'
  if (/number of|how many|count|size|budget/.test(text)) return 'number'
  if (/message|note|comment|detail|about|question/.test(text)) return 'long'
  return 'text'
}

export function getFieldtype(row) {
  if (!row.isNew) return { fieldtype: row.fieldtype, options: row.options }
  const type = getNewType(row.type)
  // a copied dropdown keeps its choices, one per line
  const options = type.fieldtype === 'Select' ? row.options : type.options
  return { fieldtype: type.fieldtype, options: options ?? '' }
}

/* What a field holds, in words. */
export function getTypeLabel(row) {
  if (row.isNew) return getNewType(row.type).label()
  if (row.options === 'Email') return __('Email')
  if (row.options === 'Phone' || row.fieldtype === 'Phone') return __('Phone')
  const words = {
    Data: __('Text'),
    'Small Text': __('Long text'),
    Text: __('Long text'),
    'Long Text': __('Long text'),
    Int: __('Number'),
    Float: __('Number'),
    Currency: __('Amount'),
    Select: __('Dropdown'),
    Link: __('Dropdown'),
    Date: __('Date'),
    Datetime: __('Date and time'),
    Check: __('Checkbox'),
  }
  return words[row.fieldtype] ?? row.fieldtype
}

/* The input shape the public page draws for a fieldtype (crm_form_fields.html). */
export function getFieldKind(fieldtype) {
  if (LONG_TYPES.includes(fieldtype)) return 'long'
  if (['Select', 'Link'].includes(fieldtype)) return 'select'
  return fieldtype === 'Check' ? 'check' : 'text'
}

/* Locked (never off the form) or mandatory (required, may move to the hidden values). */
export function isAlwaysRequired(row) {
  return Boolean(row.locked || row.mandatory)
}

export function cloneModel(model) {
  return JSON.parse(JSON.stringify(model))
}

export function getRow(model, key) {
  return model.rows.find((row) => row.key === key)
}

export function isOnForm(model, key) {
  return Boolean(findField(model.sections, key))
}

/* The rows on the form, in reading order. */
export function getShownRows(model) {
  return getKeys(model.sections)
    .map((key) => getRow(model, key))
    .filter(Boolean)
}

export function getOffRows(model) {
  const on = new Set(getKeys(model.sections))
  return model.rows.filter((row) => !on.has(row.key))
}

/* Adds a row (kept in `rows` if new) at the end of a section's first column; the last section by default. */
export function addToForm(
  model,
  row,
  section = model.sections.length - 1,
  column = 0,
) {
  if (!getRow(model, row.key)) model.rows.push(row)
  if (isOnForm(model, row.key)) return
  if (!model.sections.length) addSection(model.sections)
  moveField(model.sections, row.key, { section, column })
}

/* A field the doctype requires never leaves the form. */
export function removeFromForm(model, key) {
  if (getRow(model, key)?.locked) return false
  removeField(model.sections, key)
  return true
}

/* A new field not made yet goes away with its row. */
export function deleteNewField(model, key) {
  const row = getRow(model, key)
  if (!row?.isNew || row.fieldname) return
  removeField(model.sections, key)
  model.rows.splice(model.rows.indexOf(row), 1)
}

/* What stops a save: no field, an empty label or title, or an empty hidden value. */
export function isBlocked(model) {
  const shown = getShownRows(model)
  return (
    !shown.length ||
    shown.some((row) => !row.label.trim()) ||
    !model.title.trim() ||
    model.hidden.some((field) => !String(field.default ?? '').trim())
  )
}

function getNewType(value) {
  return (
    NEW_FIELD_TYPES.find((type) => type.value === value) ?? NEW_FIELD_TYPES[0]
  )
}
