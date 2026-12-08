// @framework/ui links to frappe/ui, absent in CI; the generic list page imports this.
import { defineComponent, h } from 'vue'

export const ColumnSettings = defineComponent({
  name: 'ColumnSettings',
  render: () => h('div'),
})

// as frappe/ui's: the meta fields that can be a column, then the synthetic ones
export const getColumnOptions = (fields = [], synthetic = []) => [
  ...fields
    .filter((f) => f.label && f.fieldname)
    .map((f) => ({
      label: f.label,
      value: f.fieldname,
      fieldname: f.fieldname,
    })),
  ...synthetic.map((s) => ({ label: s.label, value: s.key, fieldname: s.key })),
]
