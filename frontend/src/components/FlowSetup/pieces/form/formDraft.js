/*
 * The web form piece's draft: one row per field the form may hold, mapped to
 * and from `crm.api.settings` form rows. A row is { key, fieldname, label,
 * fieldtype, options, reqd, on, locked, isNew, type, saved }: `isNew` rows
 * become Custom Fields on CRM Lead when the form is published, `type` is their
 * NEW_FIELD_TYPES key, `saved` the form row read back in Change mode.
 */

// a new form's fields, as the server seeds them (web_forms.SEED_LAYOUT), in reading order
export const SEED_FIELDS = ['first_name', 'last_name', 'email', 'phone']
// offered unticked under the seed fields
export const SUGGESTED_FIELDS = [
  'organization',
  'job_title',
  'mobile_no',
  'website',
]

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
]

const BREAKS = ['Section Break', 'Column Break']

/* A new form's draft: the seed fields ticked, a few useful ones unticked. */
export function createDraft(catalog) {
  const seed = pickFields(catalog, SEED_FIELDS).map((field) => ({
    ...field,
    on: true,
  }))
  return [...seed, ...pickFields(catalog, SUGGESTED_FIELDS)]
}

/* A saved form's draft: its fields ticked, in its order, then the suggestions it lacks. */
export function draftFromConfig(config, catalog) {
  const byName = Object.fromEntries(
    catalog.map((field) => [field.fieldname, field]),
  )
  const rows = config.fields
    .filter((field) => !BREAKS.includes(field.fieldtype))
    .map((field) => ({
      ...fromCatalog(byName[field.fieldname] ?? field),
      label: field.label || field.fieldname,
      reqd: Boolean(field.reqd),
      on: true,
      saved: field,
    }))
  const used = rows.map((row) => row.fieldname)
  const rest = SUGGESTED_FIELDS.filter((fieldname) => !used.includes(fieldname))
  return [...rows, ...pickFields(catalog, rest)]
}

let lastKey = 0
export function newField(label = '', type = 'text') {
  return {
    key: `new-${++lastKey}`,
    fieldname: '',
    label,
    reqd: false,
    on: true,
    locked: false,
    isNew: true,
    type,
  }
}

/*
 * Flow's fill: `labels` that match a row tick it, ones that match another
 * field the form may hold add it, the rest become new fields.
 */
export function applyPrefill(rows, catalog, labels = []) {
  const next = rows.map((row) => ({ ...row }))
  for (const label of labels.map((text) => text.trim()).filter(Boolean)) {
    const row = next.find((entry) => isSameLabel(entry.label, label))
    if (row) {
      row.on = true
      continue
    }
    const field = catalog.find((entry) => isSameLabel(entry.label, label))
    next.push(
      field
        ? { ...fromCatalog(field), on: true }
        : newField(label, guessType(label)),
    )
  }
  return next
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
  return { fieldtype: type.fieldtype, options: type.options ?? '' }
}

/* What a field holds, in words, for its row. */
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

export function getShownRows(rows) {
  return rows.filter((row) => row.on)
}

/* New fields to create on publish: ticked, not made yet. */
export function getNewFields(rows) {
  return getShownRows(rows)
    .filter((row) => row.isNew && !row.fieldname)
    .map((row) => ({
      key: row.key,
      label: row.label.trim(),
      ...getFieldtype(row),
    }))
}

export function moveRow(rows, from, to) {
  if (from === to || !rows[from] || !rows[to]) return rows
  const next = rows.slice()
  next.splice(to, 0, next.splice(from, 1)[0])
  return next
}

export function isBlocked(rows) {
  const shown = getShownRows(rows)
  return !shown.length || shown.some((row) => !row.label.trim())
}

/*
 * The form's rows for save_form. A saved form keeps its sections and columns:
 * the ticked fields flow through its field slots in their new order.
 */
export function toFormFields(rows, savedFields = []) {
  const fields = getShownRows(rows).map((row) => ({
    ...(row.saved ?? {}),
    fieldname: row.fieldname,
    label: row.label.trim(),
    ...getFieldtype(row),
    reqd: row.reqd ? 1 : 0,
  }))
  return flowIntoLayout(savedFields, fields)
}

export function flowIntoLayout(savedFields, fields) {
  const queue = [...fields]
  const rows = []
  for (const row of savedFields) {
    if (BREAKS.includes(row.fieldtype)) rows.push(row)
    else if (queue.length) rows.push(queue.shift())
  }
  rows.push(...queue)
  while (rows.length && BREAKS.includes(rows.at(-1).fieldtype)) rows.pop()
  return rows
}

/* The form as the live preview draws it. */
export function toPreviewForm(title, rows, site = '') {
  return {
    title: title.trim(),
    fields: getShownRows(rows).map((row) => ({
      label: row.label.trim(),
      fieldtype: getFieldtype(row).fieldtype,
      reqd: Boolean(row.reqd),
    })),
    site,
  }
}

export function slugify(text) {
  return (text || '')
    .toString()
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
}

/* The title's slug, numbered when another form has that route. */
export function getFreeRoute(title, takenRoutes = []) {
  const base = slugify(title) || 'contact'
  let route = base
  for (let count = 2; takenRoutes.includes(route); count++) {
    route = `${base}-${count}`
  }
  return route
}

// the server's ALLOWED_EMBEDDING_DOMAIN_RE (crm/www/crm_form.py), as Settings checks it
const DOMAIN =
  /^(https?:\/\/)?(\*\.)?[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?(?::\d+)?$/

/* "Allowed on" text: domains split on spaces or commas, and the ones the server would drop. */
export function parseDomains(text) {
  const domains = (text || '').split(/[\s,]+/).filter(Boolean)
  return {
    domains,
    invalid: domains.filter((domain) => !DOMAIN.test(domain)),
  }
}

export function getFieldsCount(count) {
  return count === 1 ? __('1 field') : __('{0} fields', [count])
}

function pickFields(catalog, fieldnames) {
  return fieldnames
    .map((fieldname) => catalog.find((field) => field.fieldname === fieldname))
    .filter(Boolean)
    .map(fromCatalog)
}

/* Fields the doctype requires stay on the form (Settings keeps them required too). */
function fromCatalog(field) {
  return {
    key: field.fieldname,
    fieldname: field.fieldname,
    label: field.label || field.fieldname,
    fieldtype: field.fieldtype,
    options: field.options ?? '',
    reqd: Boolean(field.reqd),
    on: false,
    locked: Boolean(field.reqd),
    isNew: false,
  }
}

function getNewType(value) {
  return (
    NEW_FIELD_TYPES.find((type) => type.value === value) ?? NEW_FIELD_TYPES[0]
  )
}

function isSameLabel(one, other) {
  return one.trim().toLowerCase() === other.trim().toLowerCase()
}
