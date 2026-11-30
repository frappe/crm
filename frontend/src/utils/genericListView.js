// The generic list page's view state as CRM stores and sends it.
// Filters travel as CRM's dict: {fieldname: value} or {fieldname: [operator, value]}.

const RESERVED_QUERY_KEYS = ['view']
const LIKE_OPERATORS = ['LIKE', 'NOT LIKE']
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

export function getQueryFilters(query = {}) {
  const filters = {}
  for (const [key, raw] of Object.entries(query)) {
    if (RESERVED_QUERY_KEYS.includes(key) || typeof raw !== 'string') continue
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
      kanbanColumns: response.columns.map(({ name }) => ({ name })),
    }
  }
  return {
    ...state,
    columns: response.columns,
    groupByField: view.group_by_field || null,
  }
}

/** The client's kanban columns plus any the server lists that it lacks. */
export function mergeKanbanColumns(own = [], names = []) {
  const known = new Set(own.map((column) => column.name))
  const added = names
    .filter((name) => !known.has(name))
    .map((name) => ({ name }))
  return [...own, ...added]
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

/** The fields cells need beyond the columns: title, image and docstatus. */
export function getExtraFields(meta) {
  if (!meta) return []
  const fields = [meta.title_field, meta.image_field]
  if (meta.is_submittable) fields.push('docstatus')
  return fields.filter(Boolean)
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
