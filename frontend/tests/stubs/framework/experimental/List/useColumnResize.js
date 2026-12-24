// @framework/ui links to frappe/ui, absent in CI; the Group by view imports this.
import { ref } from 'vue'

export function useColumnResize() {
  return {
    drafts: ref({}),
    resizingFieldname: ref(null),
    startResize: () => {},
    resetColumn: () => {},
  }
}
