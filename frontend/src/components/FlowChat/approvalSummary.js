import { toolLabel } from './flowEvents'

const CODE_TOOLS = new Set(['execute'])
export const PAGE_SCRIPT_SAVE = 'crm.api.customize.save_script'

/**
 * What one call waiting for approval will do, as rows of label and value: the fields
 * a create or update sets, the records an update or delete touches, or any other
 * tool's arguments. Code is not summed up: its description stands for it.
 */
export function summarizeCall(call) {
  const args = call.args || call.arguments || {}
  const title = String(call.prompt || '').split('\n')[0] || toolLabel(call)
  if (CODE_TOOLS.has(call.name))
    return { title, code: true, description: args.description || '', rows: [] }
  const pageScript = getPageScriptSave(args)
  if (pageScript)
    return { title, code: false, description: '', rows: [], pageScript }
  return { title, code: false, description: '', rows: rowsFor(call.name, args) }
}

/** save_script's args when a call saves a page script, through call_api or run_action. */
export function getPageScriptSave(args) {
  const path = args.method || args.action
  return path === PAGE_SCRIPT_SAVE && args.args?.doctype ? args.args : null
}

function rowsFor(name, args) {
  if (name === 'create') return createRows(args.records || [])
  if (name === 'update')
    return [recordsRow(args.names), ...fieldRows(args.values || {})]
  if (name === 'delete') return [recordsRow(args.names)]
  return fieldRows(args)
}

function createRows(records) {
  if (records.length === 1) return fieldRows(records[0])
  return records.map((record, index) => ({
    label: `#${index + 1}`,
    value: Object.entries(record)
      .map(([field, value]) => `${fieldLabel(field)}: ${plainValue(value)}`)
      .join(' · '),
  }))
}

function recordsRow(names = []) {
  return { label: __('Records'), value: names.join(', ') }
}

function fieldRows(values) {
  return Object.entries(values).map(([field, value]) => ({
    label: fieldLabel(field),
    value: plainValue(value),
  }))
}

export function fieldLabel(field) {
  const words = String(field).replace(/_/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** A value as text: rich text loses its tags, nested values read as JSON. */
export function plainValue(value) {
  if (value == null || value === '') return '—'
  if (Array.isArray(value) && value.every((item) => typeof item !== 'object'))
    return value.join(', ')
  if (typeof value === 'object') return JSON.stringify(value, null, 2)
  return String(value)
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
