// @framework/ui links to frappe/ui, absent in CI; the generic list page imports these.
import { defineComponent, h } from 'vue'

export const Filter = defineComponent({
  name: 'Filter',
  render: () => h('div'),
})
export const getFilterableFields = () => []
export const parseFilters = () => []
export const serializeFilters = () => []
export const getDefaultOperator = () => 'equals'
export const getDefaultValue = () => ''
