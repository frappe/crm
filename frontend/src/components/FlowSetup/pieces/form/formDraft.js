import {
  BREAK_TYPES,
  fieldsFromSections,
  newSection,
  sectionsFromFields,
} from '../../../FormEditor/formLayout'
import {
  addToForm,
  getFieldtype,
  getRow,
  getShownRows,
  guessType,
  newField,
} from '../../../FormEditor/formModel'

export {
  NEW_FIELD_TYPES,
  getFieldtype,
  getShownRows,
  getTypeLabel,
  guessType,
  isBlocked,
  newField,
} from '../../../FormEditor/formModel'

/*
 * The web form piece's draft, a form editor model (FormEditor/formModel.js)
 * for a CRM Lead form, mapped to and from `crm.api.settings` forms: the seed
 * and suggested fields, Flow's fill, the preview and save_form rows.
 */

// a new form's fields, as the server seeds them (web_forms.SEED_LAYOUT), in reading order
export const SEED_FIELDS = ['first_name', 'last_name', 'email', 'phone']
// offered off the form, to tick on
export const SUGGESTED_FIELDS = [
  'organization',
  'job_title',
  'mobile_no',
  'website',
]

/* A new form's draft: one untitled section of the seed fields, a few useful ones off the form. */
export function createDraft(catalog, hiddenSeed = []) {
  const seed = pickFields(catalog, SEED_FIELDS)
  const section = newSection()
  section.columns[0].keys = seed.map((row) => row.key)
  return {
    title: __('Contact us'),
    description: '',
    submitLabel: __('Submit'),
    rows: [...seed, ...pickFields(catalog, SUGGESTED_FIELDS)],
    sections: [section],
    hidden: hiddenSeed.map(toHidden),
  }
}

/* A saved form's draft: its sections, columns and fields, then the suggestions it lacks. */
export function draftFromConfig(config, catalog) {
  const byName = Object.fromEntries(
    catalog.map((field) => [field.fieldname, field]),
  )
  const rows = config.fields
    .filter((field) => !BREAK_TYPES.includes(field.fieldtype))
    .map((field) => ({
      ...fromCatalog(byName[field.fieldname] ?? field),
      label: field.label || field.fieldname,
      reqd: Boolean(field.reqd),
      description: field.field_description || '',
      saved: field,
    }))
  const used = rows.map((row) => row.fieldname)
  const rest = SUGGESTED_FIELDS.filter((fieldname) => !used.includes(fieldname))
  return {
    title: config.title || __('Contact us'),
    description: config.description || '',
    submitLabel: config.submit_button_label || __('Submit'),
    rows: [...rows, ...pickFields(catalog, rest)],
    sections: sectionsFromFields(config.fields),
    hidden: (config.hidden_fields ?? []).map(toHidden),
  }
}

/*
 * Flow's fill on a copy of the draft: a label that matches a row puts it on
 * the form, one that matches another field adds it, the rest become new fields.
 */
export function applyPrefill(draft, catalog, labels = []) {
  const next = JSON.parse(JSON.stringify(draft))
  for (const label of labels.map((text) => text.trim()).filter(Boolean)) {
    const match =
      next.rows.find((entry) => isSameLabel(entry.label, label)) ??
      catalog.find((entry) => isSameLabel(entry.label, label))
    const row = match
      ? getRow(next, match.key ?? match.fieldname) ?? fromCatalog(match)
      : newField(label, guessType(label))
    addToForm(next, row)
  }
  return next
}

/* New fields to create on publish: on the form, not made yet. */
export function getNewFields(draft) {
  return getShownRows(draft)
    .filter((row) => row.isNew && !row.fieldname)
    .map((row) => ({
      key: row.key,
      label: row.label.trim(),
      ...getFieldtype(row),
    }))
}

/* The form's rows for save_form, its breaks included; a field keeps its saved row's other settings. */
export function toFormFields(draft) {
  return fieldsFromSections(draft.sections, (key) => {
    const row = getRow(draft, key)
    return {
      ...(row.saved ?? {}),
      fieldname: row.fieldname,
      label: row.label.trim(),
      ...getFieldtype(row),
      reqd: row.reqd || row.locked ? 1 : 0,
      field_description: row.description || '',
    }
  })
}

/* What save_form gets besides the fields, every time; `route` is added on create. */
export function getChanges(draft) {
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    submit_button_label: draft.submitLabel.trim() || __('Submit'),
    hidden_fields: draft.hidden.map((field) => ({ ...field })),
  }
}

/* The form as the live preview draws it: sections of columns, and the fields flat for Flow. */
export function toPreviewForm(draft, site = '') {
  const toField = (row) => ({
    label: row.label.trim(),
    fieldtype: getFieldtype(row).fieldtype,
    reqd: Boolean(row.reqd || row.locked),
  })
  return {
    title: draft.title.trim(),
    description: draft.description.trim(),
    submitLabel: draft.submitLabel.trim(),
    sections: draft.sections.map((section) => ({
      label: section.label.trim(),
      columns: section.columns.map((column) =>
        column.keys
          .map((key) => getRow(draft, key))
          .filter(Boolean)
          .map(toField),
      ),
    })),
    fields: getShownRows(draft).map(toField),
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
    locked: Boolean(field.reqd),
    isNew: false,
    description: '',
  }
}

function toHidden(field) {
  return {
    fieldname: field.fieldname,
    label: field.label || field.fieldname,
    fieldtype: field.fieldtype,
    options: field.options || '',
    default: field.default ?? '',
  }
}

function isSameLabel(one, other) {
  return one.trim().toLowerCase() === other.trim().toLowerCase()
}
