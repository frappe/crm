import { parseColor } from '@/utils'
import { getJsonList } from '@/utils/genericList'
import {
  getFormattedText,
  getPhoneLine,
  getPhoneStatus,
  getPhoneTitle,
} from '@/utils/genericListPhone'

const cell = (value) =>
  value && typeof value === 'object' ? value : { label: value }

const join = (...parts) => parts.filter(Boolean).join(' ')

function leadParts(row) {
  const person = cell(row.lead_name)
  const organization = cell(row.organization).label || ''
  const title = person.label || organization || row.name
  return {
    title,
    avatar: { image: person.image, label: person.image_label || title },
    details: person.label && organization ? [organization] : [],
  }
}

function dealParts(row, { formatValue }) {
  const organization = cell(row.organization)
  // the primary contact's name is not on the deal; its email is
  const contact = join(row.first_name, row.last_name) || row.email || ''
  const title = organization.label || contact || row.name
  const value = dealValue(row, formatValue)
  return {
    title,
    avatar: { image: organization.logo, label: title },
    details: [value, organization.label ? contact : ''].filter(Boolean),
  }
}

// a view with a Deal Value column has formatted it already
function dealValue(row, formatValue) {
  if (typeof row.deal_value === 'string') return row.deal_value
  return Number(row.deal_value) && formatValue ? formatValue(row) : ''
}

const PARTS = { 'CRM Lead': leadParts, 'CRM Deal': dealParts }

/**
 * What a split rail row draws, from a list row its page already parsed.
 * `formatValue(row)` formats a deal's value in the deal's currency.
 */
export function getRailRow(doctype, row, options = {}) {
  const status = cell(row.status)
  const time = cell(row.modified)
  return {
    name: row.name,
    ...PARTS[doctype](row, options),
    status: { label: status.label || '', color: status.color || '' },
    time: { label: time.label || '', timeAgo: time.timeAgo || '' },
    assignees: row._assign || [],
  }
}

const NO_TIME = { label: '', timeAgo: '' }

/**
 * What a split rail row draws for a record of any doctype, read from the
 * view's columns as a phone row reads them (`parts` is getPhoneRowParts').
 * `getUser(id)` finds an assignee, `formatTime(value)` gives { label, timeAgo }.
 */
export function getGenericRailRow(record, parts, options = {}) {
  const { cellOptions = {}, scriptColumns = [], getUser = () => null } = options
  const title =
    toPlainText(getPhoneTitle(record, parts, scriptColumns)) ||
    String(record.name)
  const imageField = cellOptions.meta?.image_field
  const status = getPhoneStatus(
    record,
    parts.status,
    cellOptions,
    scriptColumns,
  )
  const line = getPhoneLine(record, parts.line, cellOptions, scriptColumns)
  return {
    name: record.name,
    title,
    avatar: imageField ? { image: record[imageField], label: title } : null,
    status: {
      label: status ? __(status.label) : '',
      color: status ? parseColor(status.theme) : '',
    },
    details: line ? [line] : [],
    time: genericTime(record, parts.time?.key || 'modified', options),
    assignees: getJsonList(record._assign).map((id) => {
      const user = getUser(id)
      return { name: id, label: user?.full_name || id, image: user?.user_image }
    }),
  }
}

function genericTime(record, key, { scriptColumns = [], formatTime }) {
  const text = getFormattedText(scriptColumns, key, record)
  if (text != null) return { label: '', timeAgo: text }
  return record[key] && formatTime ? formatTime(record[key]) : NO_TIME
}

const TEXT_FIELDTYPES = ['Data', 'Small Text', 'Text', 'Long Text']

/**
 * The rail has room for one quick filter: the first one typed as free text
 * (the record's name is searched that way too), else the first.
 */
export function getRailQuickFilter(fields = []) {
  const isText = (field) =>
    field.fieldname === 'name' || TEXT_FIELDTYPES.includes(field.fieldtype)
  return (fields.find(isText) ? [fields.find(isText)] : fields).slice(0, 1)
}

// what a compact Sort button leaves out: each sort's field label and direction
export function getSortSummary(sort = [], fields = []) {
  return sort.map(({ fieldname, direction }) => ({
    label: fields.find((f) => f.fieldname === fieldname)?.label || fieldname,
    direction,
  }))
}

// A Text Editor title field holds markup. Parsed into an inert document, so
// nothing in it loads or runs.
function toPlainText(value) {
  const text = String(value ?? '')
  if (!/[<&]/.test(text)) return text.trim()
  const { body } = new DOMParser().parseFromString(text, 'text/html')
  return body.textContent.replace(/\s+/g, ' ').trim()
}
