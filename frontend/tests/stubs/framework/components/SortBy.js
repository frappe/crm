// @framework/ui links to frappe/ui, absent in CI; the generic list page imports this.
import { defineComponent, h } from 'vue'

export const SortBy = defineComponent({
  name: 'SortBy',
  render: () => h('div'),
})
