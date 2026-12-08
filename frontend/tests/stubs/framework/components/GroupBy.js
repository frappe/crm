// @framework/ui links to frappe/ui, absent in CI; the list pages and the Breakdown dialog import these.
import { defineComponent, h } from 'vue'

export const GroupBy = defineComponent({
  name: 'GroupBy',
  render: () => h('div'),
})
export const GroupByTable = defineComponent({
  name: 'GroupByTable',
  render: () => h('div'),
})
export const AGGREGATE_FUNCTIONS = [
  { label: 'Count', value: 'count' },
  { label: 'Sum', value: 'sum' },
]
export const findGroupByField = (fields, fieldname) =>
  fields.find((f) => f.fieldname === fieldname)
export const columnId = (column) =>
  typeof column === 'string'
    ? column
    : column.function === 'count'
      ? 'count:'
      : `${column.function}:${column.fieldname}`
export const getGroupByFields = (fields) => fields
export const getAggregateFields = () => []
export const serializeGroupBy = () => ({
  fields: [],
  group_by: '',
  order_by: '',
})

// the real one also checks each aggregate; a grouping with no fields reads as null
export function parseGroupBy(raw) {
  const value = typeof raw === 'string' ? safeParse(raw) : raw
  return value && Array.isArray(value.fields) && value.fields.length
    ? value
    : null
}

function safeParse(text) {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}
