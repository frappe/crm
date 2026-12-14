// @framework/ui links to frappe/ui, absent in CI; the generic list page imports this.
import { defineComponent, h } from 'vue'

export const QuickFilter = defineComponent({
  name: 'QuickFilter',
  render: () => h('div'),
})
