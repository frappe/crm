// @framework/ui links to frappe/ui, absent in CI; GenericCell draws these.
import { defineComponent, h } from 'vue'

export const FieldActionButtons = defineComponent({
  name: 'FieldActionButtons',
  render: () => h('span'),
})
export const FieldActionsKey = Symbol('FieldActions')
