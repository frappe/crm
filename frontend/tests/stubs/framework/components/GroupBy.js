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
export const groupsByAssignee = (settings) =>
  settings.fields.includes('_assign')

// the real one also sorts by a chosen column; this one by the first value, as its default
export const serializeGroupBy = ({ fields, aggregates = [] }) => ({
  fields: [
    ...fields,
    ...aggregates.map((a, i) => ({
      [a.function.toUpperCase()]: a.function === 'count' ? 'name' : a.fieldname,
      as: `_aggregate_${i}`,
    })),
  ],
  group_by: fields.join(', '),
  order_by: [
    ...(aggregates.length ? ['_aggregate_0 desc'] : []),
    ...fields.map((f) => `${f} asc`),
  ].join(', '),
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

// the row key GroupByTable reads an aggregate's value from
export const aggregateKey = (index) => `_aggregate_${index}`

// the chosen header sort while its column is shown, else the first aggregate, largest first
export function effectiveSort({ fields, aggregates, sort }) {
  const chosen = sort?.[0]
  if (
    chosen &&
    [...fields, ...aggregates.map(columnId)].includes(chosen.fieldname)
  ) {
    return [chosen]
  }
  return aggregates.length
    ? [{ fieldname: columnId(aggregates[0]), direction: 'desc' }]
    : []
}
