import { getViewTypes } from '@/pageFiles/views'
import { formatDate, formatDuration, website } from '@/utils'
import {
  SLA_RESPONSE_TIMES,
  SLA_TIMESTAMP_KEYS,
  hasSla,
} from '@/utils/slaClock'
import { standardFieldsMeta } from '@/utils/model'
import { getListStatusTheme, getStatusMeta } from '@/utils/statusTheme'
import { isEmailField, isPhoneField } from '@framework/ui/components/Fields'

const DOCSTATUS = [
  { label: 'Draft', theme: 'gray' },
  { label: 'Submitted', theme: 'blue' },
  { label: 'Cancelled', theme: 'red' },
]
const TIMESTAMP_KEYS = ['modified', 'creation']
const BLOCKS = [
  'P',
  'H1',
  'H2',
  'H3',
  'H4',
  'H5',
  'H6',
  'DIV',
  'BLOCKQUOTE',
  'PRE',
]
const SKIPPED = ['SCRIPT', 'STYLE']
const SPLIT_FIELDTYPES = ['Select', 'Link']
// owner and modified_by: Links to User that every doctype has and no meta lists
const STANDARD_USER_FIELDS = ['owner', 'modified_by'].map((fieldname) =>
  standardFieldsMeta.find((field) => field.fieldname === fieldname),
)
const COMMENTS_SHOWN = 99
// a header label's 13px text, and the room around it for the padding and sort arrow
const REM_PER_CHAR = 0.45
const HEADER_ROOM_REM = 2.5

/**
 * The field that names a record in a list: the title field, else the field its
 * name is made from (autoname `field:<fieldname>`), else the name.
 */
export function getTitleKey(meta) {
  const autoname = meta?.autoname || ''
  const nameField = autoname.startsWith('field:') ? autoname.slice(6) : null
  return meta?.title_field || nameField || 'name'
}

/**
 * What a generic list cell shows, from its column and the record's raw value.
 * `kind` picks the cell's look in GenericCell; `value` stays raw for click-to-filter.
 * The list keeps raw records as its rows, so `name` stays the record's name.
 */
export function getCell(column, record, options = {}) {
  const { linkTitles = {}, meta = null, formatters = {} } = options
  const value = record[column.key]
  const cell = { kind: 'text', value, label: value ?? '' }
  const statusCell = getStatusColorCell(column, value, options)
  if (statusCell) return { ...cell, ...statusCell }
  const slaCell = hasSla(meta) && getSlaCell(column, record)
  if (slaCell) return { ...cell, ...slaCell }

  if (column.key === getTitleKey(meta)) {
    const image = meta?.image_field ? record[meta.image_field] : null
    const label = value || record.name
    return {
      ...cell,
      kind: 'title',
      label,
      image,
      showAvatar: !!meta?.image_field,
    }
  }
  // the server sent a placeholder such as XXXXXXXX, which no fieldtype can format; it leaves
  // an empty value (a 0) as it is
  if (meta?.masked_fields?.includes(column.key) && typeof value === 'string')
    return { ...cell, masked: true }
  if (TIMESTAMP_KEYS.includes(column.key)) return { ...cell, kind: 'timestamp' }
  if (column.key === '_liked_by') return { ...cell, kind: 'like' }
  if (column.key === 'docstatus') {
    return { ...cell, kind: 'status', ...getDocstatus(value) }
  }
  if (column.key === 'status' && meta?.is_submittable) {
    return {
      ...cell,
      kind: 'status',
      theme: getDocstatus(record.docstatus).theme,
    }
  }
  const metaCell = getMetaCell(column, record, meta)
  if (metaCell) return { ...cell, ...metaCell }
  if (formatters[column.type] && value != null && value !== '') {
    return { ...cell, label: formatters[column.type](column.key, record) }
  }
  return { ...cell, ...getTypedCell(column, record, linkTitles) }
}

/** Cells drawn from the column's key or its meta field: status badges, people, tags, comments, links. */
function getMetaCell(column, record, meta) {
  const value = record[column.key]
  const theme = getListStatusTheme(getStatusMeta(meta), column.key, value)
  if (theme) return { kind: 'status', theme }
  if (column.key === '_assign') {
    return { kind: 'avatars', users: getJsonList(value) }
  }
  if (column.key === '_user_tags') return { kind: 'tags', tags: getTags(value) }
  if (column.key === '_comments') {
    return {
      kind: 'comments',
      label: getCommentCount(record._comment_count ?? value),
    }
  }
  if (!value) return null
  const field = getColumnField(column, meta)
  const kind = getContactKind(field)
  return kind ? { kind, field } : null
}

/**
 * A Link status whose doctype gives each status a colour (`statusColors`,
 * value to colour) draws as the record page does: a dot and the label.
 */
function getStatusColorCell(column, value, { statusColors, linkTitles }) {
  if (column.key !== 'status' || !statusColors || !value) return null
  return {
    kind: 'statusDot',
    color: statusColors[value] || null,
    label: getLinkTitle(column.options, value, linkTitles),
  }
}

/** A doctype's SLA fields: the clock's words, its times as time ago, a response time with when it was given. */
function getSlaCell(column, record) {
  const value = record[column.key]
  if (column.key === 'sla_status') return value ? { kind: 'sla' } : null
  if (SLA_TIMESTAMP_KEYS.includes(column.key)) return { kind: 'timestamp' }
  const givenAt = SLA_RESPONSE_TIMES[column.key]
  if (!givenAt || value == null || value === '') return null
  return {
    label: formatDuration(value),
    tooltip: record[givenAt] ? formatDate(record[givenAt]) : '',
  }
}

function getTypedCell(column, record, linkTitles) {
  const value = record[column.key]
  switch (column.type) {
    case 'Link':
      return {
        kind: column.options === 'User' && value ? 'user' : 'text',
        label: getLinkTitle(column.options, value, linkTitles),
      }
    // its doctype is the value of the field its options name
    case 'Dynamic Link':
      return {
        label: getLinkTitle(record[column.options], value, linkTitles),
      }
    case 'Data':
      return column.options === 'URL' && value
        ? { kind: 'url', label: website(value) }
        : {}
    case 'Check':
      return { kind: 'check' }
    case 'Rating':
      return { kind: 'rating' }
    case 'Date':
      return { kind: 'text', label: formatDate(value, '', true) }
    case 'Datetime':
      return { kind: 'text', label: formatDate(value) }
    case 'Duration':
      return { kind: 'text', label: formatDuration(value) }
    case 'Text Editor':
    case 'HTML Editor':
      return { kind: 'text', label: getPlainText(value) }
    default:
      return {}
  }
}

// a list cell has one line: each block or list item a sentence of it
function getPlainText(html) {
  return getPlainLines(html).replaceAll('\n', ' ')
}

/**
 * Rich text as plain lines: a list item keeps its bullet ("• ") or number
 * ("1. "); headings, bold and links become plain text. A parsed document runs
 * no script and loads no image.
 */
export function getPlainLines(html) {
  if (!html) return ''
  const doc = new DOMParser().parseFromString(html, 'text/html')
  return getText(doc.body)
    .split('\n')
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n')
}

export function getDocstatus(docstatus) {
  const status = DOCSTATUS[docstatus || 0] || DOCSTATUS[0]
  return { label: status.label, theme: status.theme }
}

/** The column's field in meta, else one made from the column, as field actions read it. */
export function getColumnField(column, meta) {
  const field = meta?.fields?.find((f) => f.fieldname === column.key)
  if (field) return field
  const { key, type, options, label } = column
  return { fieldname: key, fieldtype: type, options, label }
}

/** 'email' or 'phone' when the field gets field actions, by the same rule as useFieldActions. */
export function getContactKind(field) {
  if (isPhoneField(field)) return 'phone'
  if (isEmailField(field)) return 'email'
  return null
}

/** A JSON list column's values (`_assign`, `_liked_by`), empty when it is not one. */
export function getJsonList(value) {
  return parseJsonList(value).filter((item) => typeof item === 'string' && item)
}

/** `_user_tags` is a comma string, with a leading comma when set. */
export function getTags(value) {
  if (typeof value !== 'string') return []
  return value
    .split(',')
    .map((tag) => tag.trim())
    .filter(Boolean)
}

/** A comment count, or `_comments` as a JSON list (capped at 100); none shows nothing, past 99 "99+". */
export function getCommentCount(value) {
  const count = typeof value === 'number' ? value : parseJsonList(value).length
  if (!count) return ''
  return count > COMMENTS_SHOWN ? `${COMMENTS_SHOWN}+` : String(count)
}

function parseJsonList(value) {
  try {
    const list = typeof value === 'string' ? JSON.parse(value) : []
    return Array.isArray(list) ? list : []
  } catch {
    return []
  }
}

export function getLinkTitle(doctype, name, linkTitles = {}) {
  if (!name) return ''
  return linkTitles[`${doctype}::${name}`] || name
}

/** The records split by the group by field's values, as ListRows draws groups. */
export function getGroupedRows(records, groupByField, options = {}) {
  const { fieldname } = groupByField
  const field = options.fields?.find((f) => f.fieldname === fieldname)
  const linkDoctype = field?.fieldtype === 'Link' ? field.options : null
  return (groupByField.options || []).map((option) => {
    const groupRecords = records.filter((record) =>
      option ? record[fieldname] == option : !record[fieldname],
    )
    const label = linkDoctype
      ? getLinkTitle(linkDoctype, option, options.linkTitles)
      : option
    return {
      label: groupByField.label,
      group: label || ' ',
      fieldname,
      value: option,
      collapsed: false,
      rows: groupRecords,
    }
  })
}

/** The fields Kanban and Group by can split records by: Select and Link fields. */
export function getSplitFields(fields = []) {
  return fields.filter(
    (field) =>
      SPLIT_FIELDTYPES.includes(field.fieldtype) &&
      field.fieldname &&
      !field.hidden,
  )
}

/**
 * The fields a Kanban or Group by view splits records by. Group by also offers
 * Owner and Modified By; Kanban does not, as a card cannot move to another owner.
 */
export function getViewSplitFields(fields = [], viewType) {
  if (viewType === 'kanban') return getSplitFields(fields)
  return getSplitFields(withStandardUserFields(fields))
}

/** The meta fields plus the standard User links, so a view grouped by owner finds its field. */
export function withStandardUserFields(fields = []) {
  const names = new Set(fields.map((field) => field.fieldname))
  return [
    ...fields,
    ...STANDARD_USER_FIELDS.filter((field) => !names.has(field.fieldname)),
  ]
}

/**
 * The view types a doctype offers: its views.json's `views`, else list, group
 * by and kanban. Kanban needs a Select or Link field.
 */
export function getAllowedViews(fields, doctype = null) {
  const views = getViewTypes(doctype)
  return getSplitFields(fields).length
    ? views
    : views.filter((type) => type !== 'kanban')
}

/**
 * Bulk actions the user may run, from get_data's permissions. `bulkEdit`
 * false (a list script's) drops Edit and Assign To.
 */
export function getBulkActionOptions(permissions = {}, bulkEdit = true) {
  return {
    hideEdit: !permissions.write || !bulkEdit,
    hideAssign: !permissions.write || !bulkEdit,
    hideDelete: !permissions.delete,
    showExport: !!permissions.export,
    showSubmit: !!permissions.submit,
    showCancel: !!permissions.cancel,
  }
}

// the Like header is the "liked by me" filter, never a sort; one fixed width
const LIKE_COLUMN = { sortable: false, resizable: false, width: '32px' }

/**
 * CRM's columns ({key, label, width}) as the shared List's columns ({fieldname, label, width}).
 * A column with no width shares the list's width, as desk v2's do.
 */
export function getListColumns(columns = []) {
  return columns.map((column, index) => {
    const label = __(column.label)
    return {
      fieldname: column.key,
      label,
      width: getColumnWidth(column.width, label),
      align: index === columns.length - 1 ? 'right' : 'left',
      ...(column.key === '_liked_by' && LIKE_COLUMN),
    }
  })
}

/**
 * A view's or a doctype's width (in rem) is never narrower than the header's
 * label and sort arrow; a width the user dragged (in px) stays as it is.
 */
export function getColumnWidth(width, label = '') {
  if (!width || !String(width).endsWith('rem')) return width || undefined
  const labelWidth =
    Math.ceil((label.length * REM_PER_CHAR + HEADER_ROOM_REM) * 2) / 2
  return parseFloat(width) < labelWidth ? `${labelWidth}rem` : width
}

/** An order_by such as "modified desc" as the shared List's sort, [{fieldname, direction}]. */
export function getSort(orderBy = '') {
  return orderBy
    .split(',')
    .map((part) => part.trim().split(/\s+/))
    .filter(([fieldname]) => fieldname)
    .map(([fieldname, direction]) => ({
      fieldname,
      direction: direction?.toLowerCase() === 'asc' ? 'asc' : 'desc',
    }))
}

export function getOrderBy(sort = []) {
  return sort
    .map(({ fieldname, direction }) => `${fieldname} ${direction}`)
    .join(', ')
}

/**
 * The empty list's title, description, docs link and icon: the list script's
 * `emptyState`, else the doctype's own.
 */
export function getEmptyState(doctype, meta, emptyState = null) {
  const own = emptyState || {}
  return {
    title: own.title || __('No {0} yet', [__(doctype)]),
    description: own.description || meta?.description || '',
    docsLink: own.docsLink || '',
    icon: own.icon || 'file-text',
  }
}

// a node's text, a block or list item ending its line, an item with its bullet or number
function getText(node) {
  if (node.nodeType === Node.TEXT_NODE) return node.textContent
  if (node.nodeType !== Node.ELEMENT_NODE || SKIPPED.includes(node.tagName))
    return ''
  if (node.tagName === 'BR') return '\n'
  const text = [...node.childNodes].map(getText).join('')
  // the editor wraps an item's text in a <p>: its text starts on the marker's line
  if (node.tagName === 'LI')
    return `\n${getListMarker(node)}${text.replace(/^\s+/, '')}\n`
  return BLOCKS.includes(node.tagName) ? `\n${text}\n` : text
}

function getListMarker(item) {
  const list = item.parentElement
  if (list?.tagName === 'OL') {
    const items = [...list.children].filter((child) => child.tagName === 'LI')
    return `${items.indexOf(item) + 1}. `
  }
  return list?.tagName === 'UL' ? '• ' : ''
}
