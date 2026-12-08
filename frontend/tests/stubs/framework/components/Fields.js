// @framework/ui links to frappe/ui, absent in CI; GenericCell draws these.
// isEmailField and isPhoneField copy frappe/ui's rule.
import { defineComponent, h } from 'vue'

export const FieldActionButtons = defineComponent({
  name: 'FieldActionButtons',
  render: () => h('span'),
})
export const FieldActionsKey = Symbol('FieldActions')
export const isEmailField = (field) =>
  field.fieldtype === 'Data' && field.options === 'Email'
export const isPhoneField = (field) =>
  field.fieldtype === 'Phone' ||
  (field.fieldtype === 'Data' && field.options === 'Phone')
