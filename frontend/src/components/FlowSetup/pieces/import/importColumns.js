import { LEAD_NAME_FIELD, getColumnMappings } from '@/utils/setup'

// what a column can go to besides a lead field
export const SKIP = '__skip__'
export const NOTE = '__note__'
export const NEW = '__new__'
// a lead needs First Name; a full-name column fills it
const FULL_NAME_FIELD = 'lead_name'
const PREVIEW_LEADS = 5

// headers Data Import does not match, for the fields every sheet has
const ALIASES = {
  name: FULL_NAME_FIELD,
  'full name': FULL_NAME_FIELD,
  'contact name': FULL_NAME_FIELD,
  'lead name': FULL_NAME_FIELD,
  mail: 'email',
  'e-mail': 'email',
  'email address': 'email',
  mobile: 'mobile_no',
  'mobile number': 'mobile_no',
  'phone number': 'phone',
  company: 'organization',
  'company name': 'organization',
  organisation: 'organization',
}

/* The types a new field can take, as `createLeadFields` makes them. */
export const NEW_FIELD_TYPES = [
  { key: 'text', label: () => __('Text'), fieldtype: 'Data' },
  { key: 'long', label: () => __('Long text'), fieldtype: 'Small Text' },
  { key: 'number', label: () => __('Number'), fieldtype: 'Float' },
  { key: 'date', label: () => __('Date'), fieldtype: 'Date' },
  {
    key: 'email',
    label: () => __('Email'),
    fieldtype: 'Data',
    options: 'Email',
  },
  { key: 'phone', label: () => __('Phone'), fieldtype: 'Phone' },
  { key: 'dropdown', label: () => __('Dropdown'), fieldtype: 'Select' },
]

/**
 * One row per column of the file: its first value and where it goes. Columns
 * Data Import matched keep their field; the rest become a note when they read
 * like sentences, else a new field. `fields` are the lead fields offered.
 */
export function getColumns(preview, fields) {
  const fieldnames = getFieldLookup(fields)
  const mappings = getColumnMappings(preview).map((mapping) => ({
    ...mapping,
    fieldname: matchField(mapping, fieldnames),
  }))
  const hasFirstName = mappings.some((m) => m.fieldname === LEAD_NAME_FIELD)
  const complete = isWholeFile(preview)
  return mappings.map((mapping) => {
    const values = getValues(preview, mapping.index)
    return {
      index: mapping.index,
      header: mapping.header,
      sample: values[0] ?? '',
      values,
      target: guessTarget(mapping, values, hasFirstName),
      label: mapping.header,
      type: guessType(values, complete),
      fieldname: '',
    }
  })
}

/* The column's choices: lead fields, a note, a new field, or nothing. */
export function getFieldOptions(column, fields) {
  return [
    ...fields.map((field) => ({
      label: __(field.label),
      value: field.fieldname,
    })),
    { label: __('Note on each lead'), value: NOTE },
    {
      label:
        column.target === NEW
          ? column.label.trim() || __('New field')
          : __("+ New field '{0}'", [column.header]),
      value: NEW,
    },
    { label: __("Don't import"), value: SKIP },
  ]
}

/* Why Import cannot run yet, or '' when it can. */
export function getBlockReason(columns, fields) {
  if (!columns.some((column) => column.target === LEAD_NAME_FIELD)) {
    return __('Pick the column that holds the name')
  }
  const twice = getFieldUsedTwice(columns)
  if (twice) {
    const label = fields.find((field) => field.fieldname === twice)?.label
    return __('Two columns go to {0}', [__(label ?? twice)])
  }
  if (getNewFieldColumns(columns).some((column) => !column.label.trim())) {
    return __('Name the new field')
  }
  return ''
}

/* "Adds 120 leads · 1 new field (Board) · 120 notes" */
export function getSummary(columns, rows) {
  const created = getNewFieldColumns(columns)
  const notes = getNoteColumns(columns).length * rows
  const parts = [plural(rows, __('Adds 1 lead'), __('Adds {0} leads', [rows]))]
  if (created.length) {
    const labels = created.map((column) => column.label.trim()).join(', ')
    parts.push(
      plural(
        created.length,
        __('1 new field ({0})', [labels]),
        __('{0} new fields ({1})', [created.length, labels]),
      ),
    )
  }
  if (notes) parts.push(plural(notes, __('1 note'), __('{0} notes', [notes])))
  return parts.join(' · ')
}

/*
 * The first rows as the live preview's leads, from the mapped name and
 * organization; `draft` until the import has made them.
 */
export function getPreviewLeads(columns, preview, { draft = true } = {}) {
  const valueOf = (row, fieldname) => {
    const column = columns.find((entry) => entry.target === fieldname)
    return column ? String(row[column.index + 1] ?? '').trim() : ''
  }
  return (preview?.data ?? [])
    .slice(0, PREVIEW_LEADS)
    .map((row) => ({
      name: [valueOf(row, LEAD_NAME_FIELD), valueOf(row, 'last_name')]
        .filter(Boolean)
        .join(' '),
      organization: valueOf(row, 'organization'),
      source: 'import',
      status: 'New',
      draft,
    }))
    .filter((lead) => lead.name)
}

/* The mapping `useLeadImport().saveMapping` takes: notes and skipped columns go nowhere. */
export function toMappings(columns) {
  return columns.map((column) => ({
    index: column.index,
    fieldname: getFieldname(column),
  }))
}

/* The new fields for `createLeadFields`, keyed by column. */
export function toNewFields(columns) {
  return getNewFieldColumns(columns)
    .filter((column) => !column.fieldname)
    .map((column) => {
      const type = NEW_FIELD_TYPES.find((entry) => entry.key === column.type)
      const options =
        type.key === 'dropdown'
          ? [...new Set(column.values)].join('\n')
          : type.options
      return {
        key: getNewFieldKey(column),
        label: column.label.trim(),
        fieldtype: type.fieldtype,
        ...(options ? { options } : {}),
      }
    })
}

export function getNewFieldKey(column) {
  return `new:${column.index}`
}

export function getNewFieldColumns(columns) {
  return columns.filter((column) => column.target === NEW)
}

export function getNoteColumns(columns) {
  return columns.filter((column) => column.target === NOTE)
}

/* Free text, not a value: most samples are long or run to several words. */
export function isSentences(values) {
  if (!values.length) return false
  const long = values.filter(
    (value) => value.length >= 40 || value.split(/\s+/).length >= 6,
  )
  return long.length * 2 >= values.length
}

/* A new field's type from its samples. A dropdown only when the preview holds the whole file. */
export function guessType(values, complete) {
  if (!values.length) return 'text'
  const all = (pattern) => values.every((value) => pattern.test(value))
  if (all(/^[^\s@]+@[^\s@]+\.[^\s@]+$/)) return 'email'
  if (all(/^\d{4}-\d{2}-\d{2}$/)) return 'date'
  if (values.every(isPhone)) return 'phone'
  if (all(/^-?\d+(\.\d+)?$/)) return 'number'
  if (isSentences(values)) return 'long'
  const distinct = new Set(values)
  const isChoice = distinct.size <= 6 && distinct.size < values.length
  if (complete && isChoice && all(/^.{1,40}$/)) return 'dropdown'
  return 'text'
}

/* A Dropdown's options are the values the preview shows, so it needs the whole file. */
export function isWholeFile(preview) {
  return (preview?.total_number_of_rows ?? 0) <= (preview?.data?.length ?? 0)
}

function getFieldname(column) {
  if (column.target === NEW) return column.fieldname
  if (column.target === NOTE || column.target === SKIP) return ''
  return column.target
}

function getFieldUsedTwice(columns) {
  const used = columns
    .map((column) => column.target)
    .filter((target) => ![NEW, NOTE, SKIP].includes(target))
  return used.find((target, index) => used.indexOf(target) !== index)
}

/* Data Import's match when it is a field we offer, else a case-blind match on label, fieldname or alias. */
function matchField(mapping, fieldnames) {
  if (mapping.fieldname === FULL_NAME_FIELD) return FULL_NAME_FIELD
  if (fieldnames.has(mapping.fieldname)) return mapping.fieldname
  const header = mapping.header?.trim().toLowerCase() ?? ''
  return ALIASES[header] ?? fieldnames.get(header) ?? ''
}

/* A full name fills First Name, the field a lead needs, unless another column holds it. */
function guessTarget(mapping, values, hasFirstName) {
  if (mapping.fieldname === FULL_NAME_FIELD) {
    return hasFirstName ? SKIP : LEAD_NAME_FIELD
  }
  if (mapping.fieldname) return mapping.fieldname
  if (!values.length) return SKIP
  return isSentences(values) ? NOTE : NEW
}

function getFieldLookup(fields) {
  const lookup = new Map()
  for (const field of fields) {
    lookup.set(field.fieldname, field.fieldname)
    lookup.set(field.fieldname.toLowerCase(), field.fieldname)
    if (field.label) lookup.set(field.label.toLowerCase(), field.fieldname)
  }
  return lookup
}

function getValues(preview, index) {
  return (preview?.data ?? [])
    .map((row) => String(row[index + 1] ?? '').trim())
    .filter(Boolean)
}

function isPhone(value) {
  const digits = value.replace(/\D/g, '').length
  return /^\+?[\d\s().-]+$/.test(value) && digits >= 7 && digits <= 15
    ? value.startsWith('+') || /[\s().-]/.test(value) || digits >= 10
    : false
}

export function plural(count, one, many) {
  return count === 1 ? one : many
}
