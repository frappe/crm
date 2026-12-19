import { COLUMNS } from './previewCamera'

/*
 * What the preview's Leads page hands CRM's own list parts (the kit List,
 * GenericCell, QuickFilterInputs, EmptyState), so they draw it as the real
 * Leads page does, from preview rows and no site data.
 */

/* The CRM Lead meta GenericCell reads: its title field gets the avatar. */
export const LEAD_META = {
  name: 'CRM Lead',
  title_field: 'lead_name',
  image_field: 'image',
  fields: [],
}

/* The lead statuses' colours, as the install adds them (crm/install.py). */
export const LEAD_STATUS_COLORS = {
  New: 'gray',
  Contacted: 'orange',
  Nurture: 'blue',
  Qualified: 'green',
  Converted: 'teal',
  Unqualified: 'red',
  Junk: 'purple',
}

/* The columns, labelled as the real Leads list labels them, at the camera's widths. */
export function getListColumns() {
  return [
    column('lead_name', __('Full Name'), COLUMNS.name),
    column('source', __('Source'), COLUMNS.source),
    column('_assign', __('Assigned To'), COLUMNS.owner),
    column('status', __('Status'), COLUMNS.status, 'CRM Lead Status'),
    column('organization', __('Organization'), COLUMNS.organization),
  ]
}

/* A preview row as the record GenericCell reads. */
export function getCellRecord(row) {
  return {
    name: row.key,
    lead_name: row.name,
    image: null,
    source: row.source,
    status: row.status,
    organization: row.organization,
  }
}

/* GenericCell's options: a status dot in the status's colour, or none while muted. */
export function getCellOptions(row) {
  return {
    meta: LEAD_META,
    statusColors: row.muted ? {} : LEAD_STATUS_COLORS,
  }
}

/* The quick filter's fields, as the install sets them for CRM Lead. */
export function getQuickFilterFields() {
  return [
    field('lead_name', __('Full Name'), 'Data'),
    field('email', __('Email'), 'Data', 'Email'),
    field('organization', __('Organization'), 'Data'),
    field('status', __('Status'), 'Link', 'CRM Lead Status'),
    field('source', __('Source'), 'Link', 'CRM Lead Source'),
  ]
}

/* The Leads page's empty state, from the Leads list script's own. */
export function getEmptyState(script) {
  const own = script?.emptyState || {}
  return {
    title: resolve(own.title) || __('No leads yet'),
    description: resolve(own.description) || '',
    docsLink: own.docsLink || '',
    icon: own.icon || 'file-text',
  }
}

/*
 * The web form's fields as crm_form_fields.html draws each fieldtype: a text
 * box, a long text box, a select (Select and Link) or a checkbox.
 */
export function getFormFields(form) {
  const given = form.fields?.length
    ? form.fields
    : DEFAULT_FORM_FIELDS.map((label) => __(label))
  return given.map((entry, index) => {
    const field = typeof entry === 'string' ? { label: entry } : entry
    return {
      key: `${index}-${field.label}`,
      label: field.label || __('Untitled'),
      kind: getFieldKind(field.fieldtype),
      required: Boolean(field.reqd ?? field.required),
    }
  })
}

const DEFAULT_FORM_FIELDS = ['First Name', 'Last Name', 'Email', 'Organization']
const LONG_TYPES = [
  'Small Text',
  'Text',
  'Long Text',
  'Text Editor',
  'HTML Editor',
  'Markdown Editor',
]

function getFieldKind(fieldtype) {
  if (LONG_TYPES.includes(fieldtype)) return 'long'
  if (['Select', 'Link'].includes(fieldtype)) return 'select'
  return fieldtype === 'Check' ? 'check' : 'text'
}

function column(key, label, width, options) {
  return { key, fieldname: key, label, width: `${width}px`, options }
}

function field(fieldname, label, fieldtype, options) {
  return { fieldname, value: fieldname, label, fieldtype, options }
}

function resolve(value) {
  return typeof value === 'function' ? value() : value
}
