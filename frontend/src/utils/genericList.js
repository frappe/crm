import { formatDate, formatDuration } from '@/utils'

const DOCSTATUS = [
  { label: 'Draft', theme: 'gray' },
  { label: 'Submitted', theme: 'blue' },
  { label: 'Cancelled', theme: 'red' },
]
const TIMESTAMP_KEYS = ['modified', 'creation']
const SPLIT_FIELDTYPES = ['Select', 'Link']

/**
 * What a generic list cell shows, from its column and the record's raw value.
 * `kind` picks the cell's look in GenericCell; `value` stays raw for click-to-filter.
 * The list keeps raw records as its rows, so `name` stays the record's name.
 */
export function getCell(column, record, options = {}) {
  const { linkTitles = {}, meta = null, formatters = {} } = options
  const value = record[column.key]
  const cell = { kind: 'text', value, label: value ?? '' }

  if (column.key === (meta?.title_field || 'name')) {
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
  if (formatters[column.type] && value != null && value !== '') {
    return { ...cell, label: formatters[column.type](column.key, record) }
  }
  return { ...cell, ...getTypedCell(column, value, linkTitles) }
}

function getTypedCell(column, value, linkTitles) {
  switch (column.type) {
    case 'Link':
      return {
        kind: 'text',
        label: getLinkTitle(column.options, value, linkTitles),
      }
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
    default:
      return {}
  }
}

export function getDocstatus(docstatus) {
  const status = DOCSTATUS[docstatus || 0] || DOCSTATUS[0]
  return { label: status.label, theme: status.theme }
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

/** The view types a doctype offers; Kanban needs a Select or Link field. */
export function getAllowedViews(fields) {
  const views = ['list', 'group_by']
  if (getSplitFields(fields).length) views.push('kanban')
  return views
}

/** Bulk actions the user may run, from get_data's permissions. */
export function getBulkActionOptions(permissions = {}) {
  return {
    hideEdit: !permissions.write,
    hideAssign: !permissions.write,
    hideDelete: !permissions.delete,
    showExport: !!permissions.export,
    showSubmit: !!permissions.submit,
    showCancel: !!permissions.cancel,
  }
}

/**
 * CRM's columns ({key, label, width}) as the shared List's columns ({fieldname, label, width}).
 * Default columns share the width, as desk v2's do; a saved view keeps its widths.
 */
export function getListColumns(columns = [], { autoWidth = false } = {}) {
  return columns.map((column, index) => ({
    fieldname: column.key,
    label: __(column.label),
    width: (!autoWidth && column.width) || undefined,
    align: index === columns.length - 1 ? 'right' : 'left',
  }))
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
