// @framework/ui links to frappe/ui, absent in CI; the generic list page imports this.
import { defineComponent, h } from 'vue'

export const ColumnSettings = defineComponent({
  name: 'ColumnSettings',
  render: () => h('div'),
})
// the Columns picker's fields: the meta fields with a label, then the declared columns
export const getColumnOptions = (fields = [], synthetic = []) => [
  ...fields
    .filter((f) => f.label && f.fieldname && f.fieldtype !== 'Table')
    .map((f) => ({
      label: f.label,
      value: f.fieldname,
      fieldname: f.fieldname,
    })),
  ...synthetic.map((s) => ({ label: s.label, value: s.key, fieldname: s.key })),
]
