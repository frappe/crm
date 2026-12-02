// @framework/ui links to frappe/ui, absent in CI; the field actions open this writer.
import { defineComponent, h } from 'vue'

export const EmailComposerHost = defineComponent({
  name: 'EmailComposerHost',
  render: () => h('div'),
})
export const openEmailAway = () => {}
