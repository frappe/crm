// The generic list page's view state as CRM stores and sends it.
// Filters travel as CRM's dict: {fieldname: value} or {fieldname: [operator, value]}.

import { postDownload } from '@/utils'
import { getTitleKey } from '@/utils/genericList'
import { getSlaFields } from '@/utils/slaClock'
import { parseGroupBy } from '@framework/ui/components/GroupBy'

const RESERVED_QUERY_KEYS = ['view']
// a built-in list page's extra filters, as JSON, in one query key
export const LIST_FILTERS_QUERY = 'filters'
// the record those filters link to, as the list's filter chip names it
export const LIST_FILTERS_LABEL_QUERY = 'linked_to'
const LIKE_OPERATORS = ['LIKE', 'NOT LIKE']
export const PAGE_SIZES = [20, 50, 100, 500]
const PAGE_SIZE_KEY = 'crm-list-page-size'
const STANDARD_COLUMN_TYPES = {
  name: { type: 'Data' },
  creation: { type: 'Datetime' },
  modified: { type: 'Datetime' },
  owner: { type: 'Link', options: 'User' },
  modified_by: { type: 'Link', options: 'User' },
}

/** Wire triples as CRM's filter dict; a Check's boolean goes as 1 or 0. */
export function getFilterDict(wire = []) {
  const filters = {}
  for (const [fieldname, operator, raw] of wire) {
    const value = typeof raw === 'boolean' ? Number(raw) : raw
    filters[fieldname] = operator === '=' ? value : [operator, value]
  }
  return filters
}

/** CRM's filter dict as wire triples, with a Check's 1 or 0 as the boolean the Filter control reads. */
export function getWireFilters(filters = {}, fields = []) {
  const checks = new Set(
    fields.filter((f) => f.fieldtype === 'Check').map((f) => f.fieldname),
  )
  return Object.entries(filters).map(([fieldname, raw]) => {
    const [operator, value] = Array.isArray(raw)
      ? [getWireOperator(raw[0]), raw[1]]
      : ['=', raw]
    if (operator === '=' && checks.has(fieldname)) {
      return [fieldname, operator, [1, '1', true, 'Yes'].includes(value)]
    }
    return [fieldname, operator, value]
  })
}

/** A like condition shows its text without the % the wire wraps it in. */
export function getBareLikeCondition(condition) {
  const { operator, value } = condition
  if (!operator?.includes('like') || typeof value !== 'string') return condition
  if (!value.startsWith('%') || !value.endsWith('%')) return condition
  return { ...condition, value: value.slice(1, -1) }
}

/** A standard view keeps its filters in the URL: one key per field, a non-equals as JSON. */
export function getFilterQuery(filters = {}) {
  const query = {}
  for (const [fieldname, value] of Object.entries(filters)) {
    const isBare = typeof value === 'string' && !value.startsWith('[')
    query[fieldname] = isBare ? value : JSON.stringify(value)
  }
  return query
}

/** The filters a built-in list page reads from its URL. */
export function getListQueryFilters(query = {}) {
  const filters = parseJson(query[LIST_FILTERS_QUERY])
  return filters && typeof filters === 'object' ? filters : {}
}

/** A standard view's filters from its URL; `ignoredKeys` carry other state. */
export function getQueryFilters(query = {}, ignoredKeys = []) {
  const ignored = [...RESERVED_QUERY_KEYS, ...ignoredKeys]
  const filters = {}
  for (const [key, raw] of Object.entries(query)) {
    if (ignored.includes(key) || typeof raw !== 'string') continue
    filters[key] = raw.startsWith('[') ? parseJson(raw) ?? raw : raw
  }
  return filters
}

/** The view state a saved CRM View Settings row holds; empty settings are left to the server. */
export function getSavedViewState(view) {
  if (!view) return {}
  return {
    filters: parseJson(view.filters) || {},
    orderBy: view.order_by || null,
    columns: view.load_default_columns ? null : nonEmpty(view.columns),
    groupByField: view.group_by_field || null,
    columnField: view.column_field || null,
    titleField: view.title_field || null,
    cardFields: nonEmpty(view.kanban_fields),
    kanbanColumns: nonEmpty(view.kanban_columns),
    groupBySettings: parseGroupBy(view.group_by_settings),
  }
}

/** The state a response fills where the client sent nothing: the server's defaults. */
export function getResponseState(response) {
  const view = response.view || {}
  const state = { orderBy: view.order_by || null }
  if (view.type === 'kanban') {
    return {
      ...state,
      columnField: view.column_field || null,
      titleField: view.title_field || null,
      cardFields: view.card_fields || null,
      kanbanColumns: getResponseKanbanColumns(response),
    }
  }
  return {
    ...state,
    columns: response.columns,
    groupByField: view.group_by_field || null,
  }
}

/** The server's default kanban columns; hidden ones come last, for Add Column. */
export function getResponseKanbanColumns(response) {
  return mergeKanbanColumns(
    [],
    response.columns.map(({ name }) => name),
    response.hidden_columns,
  )
}

/** The client's kanban columns reconciled with the server's: drop values it no longer lists, keep hidden ones, add new ones. */
export function mergeKanbanColumns(own = [], names = [], hiddenNames = []) {
  const valid = new Set([...names, ...hiddenNames])
  // a column the user hid is kept so it can come back; one whose value was deleted is dropped
  const kept = own.filter((column) => valid.has(column.name) || column.delete)
  const known = new Set(kept.map((column) => column.name))
  const added = names
    .filter((name) => !known.has(name))
    .map((name) => ({ name }))
  const hidden = hiddenNames
    .filter((name) => !known.has(name))
    .map((name) => ({ name, delete: true }))
  return [...kept, ...added, ...hidden]
}

/** The kanban settings to keep: no counts, and no page length a Load more raised. */
export function getKanbanSettingsColumns(columns = []) {
  return columns.map(({ name, color, order, delete: deleted }) =>
    dropEmpty({ name, color, order, delete: deleted }),
  )
}

/** get_kanban_view's response as KanbanView's model; deleted columns stay so they can come back. */
export function getKanbanData(response, kanbanColumns = []) {
  const loaded = new Map(
    response.columns.map((column) => [column.name, column]),
  )
  const view = response.view || {}
  return {
    view_type: 'kanban',
    column_field: view.column_field,
    title_field: view.title_field,
    kanban_columns: kanbanColumns,
    data: kanbanColumns.map((column) => {
      const {
        count = 0,
        total = 0,
        records = [],
      } = loaded.get(column.name) || {}
      return {
        column: { ...column, count, all_count: total },
        fields: view.card_fields || [],
        data: records,
      }
    }),
  }
}

/** CRM's {key, label, type, width} columns as ColumnSettings' {fieldname, label, width}. */
export function getSettingsColumns(columns = []) {
  return columns.map(({ key, label, width }) =>
    dropEmpty({ fieldname: key, label, width }),
  )
}

/** ColumnSettings' columns back as CRM's, typed from meta so cells draw Link titles. */
export function getCrmColumns(columns = [], fields = []) {
  return columns.map((column) => {
    const key = column.fieldname ?? column.key
    const field = fields.find((f) => f.fieldname === key)
    const typed = field
      ? { type: field.fieldtype, options: field.options }
      : STANDARD_COLUMN_TYPES[key] || { type: 'Data' }
    return dropEmpty({
      ...typed,
      key,
      label: column.label,
      width: column.width,
    })
  })
}

/** The Group by field with the values on this page, in the field's own order for a Select. */
export function getGroupByField(records = [], field) {
  if (!field) return null
  const values = [...new Set(records.map((r) => r[field.fieldname] ?? ''))]
  if (field.fieldtype === 'Select') {
    const order = (field.options || '').split('\n')
    values.sort((a, b) => order.indexOf(a) - order.indexOf(b))
  }
  return { fieldname: field.fieldname, label: field.label, options: values }
}

/** The fields cells need beyond the columns: title, image, docstatus and the SLA clock's. */
export function getExtraFields(meta) {
  if (!meta) return []
  const titleKey = getTitleKey(meta)
  const fields = [titleKey !== 'name' && titleKey, meta.image_field]
  if (meta.is_submittable) fields.push('docstatus')
  // the SLA cell draws its clock from these
  fields.push(...getSlaFields(meta))
  return fields.filter(Boolean)
}

/** Whether two filter values are the same condition, whatever the operator's case. */
export function isSameFilter(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return a === b
  const [operatorA, ...restA] = a
  const [operatorB, ...restB] = b
  return (
    String(operatorA).toLowerCase() === String(operatorB).toLowerCase() &&
    JSON.stringify(restA) === JSON.stringify(restB)
  )
}

/** The Like header's filter: records the user liked. */
export function getLikedFilter(user) {
  return ['like', `%${user}%`]
}

export function hasLikedFilter(filters = {}, user) {
  return isSameFilter(filters._liked_by, getLikedFilter(user))
}

/** "@me" in a filter as the user, for requests the server does not resolve it in. */
export function resolveCurrentUser(filters = {}, user) {
  const resolve = (value) =>
    value === '@me' ? user : value === '%@me%' ? `%${user}%` : value
  return Object.fromEntries(
    Object.entries(filters).map(([key, value]) => [
      key,
      Array.isArray(value) ? value.map(resolve) : resolve(value),
    ]),
  )
}

/**
 * Downloads a list as desk's report view exports it: the shown columns, the filters
 * and sort, the selected rows or the first `pageLength` records (0: every record).
 * export_query is POST-only, so a link cannot download it.
 */
export function exportList({
  doctype,
  fileType,
  columns,
  filters,
  orderBy,
  pageLength,
  selection = [],
}) {
  const params = {
    file_format_type: fileType,
    title: doctype,
    doctype,
    fields: JSON.stringify(columns.map((column) => column.key)),
    filters: JSON.stringify(filters),
    order_by: orderBy,
    page_length: pageLength,
    start: 0,
    view: 'Report',
    with_comment_count: 1,
  }
  if (selection.length) params.selected_items = JSON.stringify(selection)
  return postDownload('frappe.desk.reportview.export_query', params)
}

/** The page size this browser last chose for a doctype; null when none or storage is blocked. */
export function getStoredPageSize(doctype) {
  try {
    const size = Number(localStorage.getItem(`${PAGE_SIZE_KEY}:${doctype}`))
    return PAGE_SIZES.includes(size) ? size : null
  } catch {
    return null
  }
}

export function storePageSize(doctype, size) {
  try {
    localStorage.setItem(`${PAGE_SIZE_KEY}:${doctype}`, String(size))
  } catch {
    // blocked storage only costs the remembered size
  }
}

/**
 * Wraps a resource fetcher so a request a newer one replaced ends as an abort,
 * whether it succeeded or failed: createResource then drops it without touching
 * data, error or onError.
 */
export function getLatestOnlyFetcher(fetcher) {
  let latest = 0
  return (options) => {
    const request = ++latest
    const replaced = () =>
      new DOMException('A newer request replaced this one', 'AbortError')
    return fetcher(options).then(
      (data) => {
        if (request !== latest) throw replaced()
        return data
      },
      (error) => {
        throw request === latest ? error : replaced()
      },
    )
  }
}

/**
 * Wraps a get_list_view fetcher so a page_length over the server's cap (the
 * largest page size) loads as pages of at most that many rows, joined into one
 * answer: Load more past 500 rows keeps working.
 */
export function getPagedListFetcher(fetcher) {
  const maxLength = Math.max(...PAGE_SIZES)
  return (options) => {
    const { page_length: length, start = 0, ...params } = options.params || {}
    if (!(length > maxLength)) return fetcher(options)
    const pages = []
    for (let offset = 0; offset < length; offset += maxLength) {
      const page_length = Math.min(maxLength, length - offset)
      const pageParams = { ...params, start: start + offset, page_length }
      pages.push(fetcher({ ...options, params: pageParams }))
    }
    return Promise.all(pages).then(([first, ...rest]) => ({
      ...first,
      records: [first, ...rest].flatMap((page) => page.records),
      link_titles: Object.assign(
        {},
        ...[first, ...rest].map((page) => page.link_titles),
      ),
    }))
  }
}

/**
 * The quick filters a list shows: the saved fieldnames (or their JSON text),
 * else the doctype's `in_standard_filter` fields, led by Name only where the
 * name means something (see `isNameReadable`). Undefined until the meta loads.
 */
export function getQuickFilterFields(json, meta) {
  if (!meta) return undefined
  const doctype = meta.name
  const byName = new Map(meta.fields.map((field) => [field.fieldname, field]))
  byName.set('name', {
    label: 'Name',
    fieldname: 'name',
    fieldtype: 'Link',
    options: doctype,
  })
  const saved = parseJson(json)
  const fieldnames = Array.isArray(saved)
    ? saved
    : [
        ...(isNameReadable(meta) ? ['name'] : []),
        ...meta.fields
          .filter((field) => field.in_standard_filter)
          .map((field) => field.fieldname),
      ]
  return fieldnames
    .map((fieldname) => byName.get(fieldname))
    .filter(Boolean)
    .map(({ label, fieldname, fieldtype, options }) => ({
      label: label || fieldname,
      value: fieldname,
      fieldname,
      fieldtype,
      options,
    }))
}

/** The sources of a list's List scripts, in run order, from get_list_controls. */
export function getListScriptSources(controls) {
  return (controls?.list_scripts || [])
    .filter((row) => row.view === 'List')
    .map((row) => row.script)
}

const VIEW_JSON_KEYS = [
  'filters',
  'columns',
  'kanban_columns',
  'kanban_fields',
  'group_by_settings',
]

/**
 * crm.api.lists.save_view's arguments from a view: the list's own payload, or
 * a saved view's row, whose settings are JSON text.
 */
export function getSaveViewArgs(view) {
  const args = {
    doctype: view.doctype || view.dt,
    label: view.label,
    icon: view.icon,
    view_type: view.view_type || view.type || 'list',
    order_by: view.order_by,
    group_by_field: view.group_by_field,
    column_field: view.column_field,
    title_field: view.title_field,
  }
  for (const key of VIEW_JSON_KEYS) args[key] = parseJson(view[key])
  return dropEmpty(args)
}

/**
 * Whether a doctype's records are known by their name: false when a title
 * field names them or the name is a random hash (Frappe's default).
 */
export function isNameReadable(meta) {
  if (meta.title_field && meta.title_field !== 'name') return false
  return !['', 'hash', 'uuid'].includes((meta.autoname || '').toLowerCase())
}

function getWireOperator(operator = '') {
  const upper = String(operator).toUpperCase()
  if (LIKE_OPERATORS.includes(upper)) return upper
  return upper === 'EQUALS' ? '=' : String(operator).toLowerCase()
}

function nonEmpty(json) {
  const value = parseJson(json)
  return Array.isArray(value) && value.length ? value : null
}

function dropEmpty(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value != null),
  )
}

function parseJson(value) {
  if (typeof value !== 'string') return value ?? null
  try {
    return JSON.parse(value)
  } catch {
    return null
  }
}
