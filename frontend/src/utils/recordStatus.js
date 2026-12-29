// The record page's status options: a Select's options, or the records of the
// doctype a Link status points to when that doctype gives each one a colour.

export const STATUS_LIMIT = 50

/** The record's `status` field, or undefined. */
export function getStatusField(meta) {
  return meta?.fields?.find((field) => field.fieldname === 'status')
}

/** The doctype a Link status points to, or null for any other status. */
export function getStatusLinkDoctype(meta) {
  const field = getStatusField(meta)
  return field?.fieldtype === 'Link' && field.options ? field.options : null
}

/** Whether a status doctype gives each status a colour. */
export function hasStatusColors(statusMeta) {
  return Boolean(statusMeta?.fields?.some((f) => f.fieldname === 'color'))
}

/** createListResource options for a Link status's options, in the doctype's own order. */
export function getStatusQuery(statusMeta) {
  const hasPosition = statusMeta.fields.some((f) => f.fieldname === 'position')
  return {
    doctype: statusMeta.name,
    fields: ['name', 'color'],
    orderBy: hasPosition ? 'position asc' : 'name asc',
    pageLength: STATUS_LIMIT,
  }
}

/**
 * The status picker's options as `{ value, label, color }`: a Select's options,
 * or a Link status's `records`. A script's `statuses` (names, or `{ name }`)
 * keep only those, in the script's order. `translate` decides the labels.
 */
export function getStatusOptions(meta, { records, statuses = [], translate }) {
  const field = getStatusField(meta)
  const all =
    field?.fieldtype === 'Link'
      ? (records || []).map(({ name, color }) => ({ value: name, color }))
      : (field?.options || '').split('\n').map((value) => ({ value }))
  const byValue = new Map(all.filter((o) => o.value).map((o) => [o.value, o]))
  const names = statuses.map((status) => status?.name ?? status)
  return (names.length ? names : [...byValue.keys()])
    .filter((name) => byValue.has(name))
    .map((name) => ({ ...byValue.get(name), label: translate(name) }))
}

/**
 * Run a status change through `runHook` (the scripts' `status` hook, which
 * also sets the value). True when the record should be saved with the new status.
 */
export function applyStatusChange(doc, status, runHook) {
  return applyFieldChange(doc, 'status', status, runHook)
}

/**
 * Run a change of `fieldname` through `runHook` (the scripts' hook for the
 * field, which also sets the value). The hook may stop the change, as a Lost
 * status asking for a reason does: by setting the value back, or by throwing,
 * which puts it back here. True when the record should be saved with `value`.
 */
export async function applyFieldChange(doc, fieldname, value, runHook) {
  const previous = doc[fieldname]
  try {
    await runHook(value)
  } catch {
    doc[fieldname] = previous
    return false
  }
  return doc[fieldname] === value
}
