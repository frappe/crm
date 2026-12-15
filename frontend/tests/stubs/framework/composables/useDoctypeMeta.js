// @framework/ui links to frappe/ui, absent in CI; the Breakdown setup imports this.
import { ref } from 'vue'

export const useDoctypeMeta = () => ({ meta: ref({ fields: [] }) })
