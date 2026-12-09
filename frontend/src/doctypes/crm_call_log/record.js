import CallSummary from '@/doctypes/crm_call_log/CallSummary.vue'
import CallSummarySkeleton from '@/doctypes/crm_call_log/CallSummarySkeleton.vue'
import { markRaw } from 'vue'

// A call log opens on its summary: who spoke, the recording and what the call led to.
// Its header holds the call's actions (callActions.js); Edit Call Log shows the fields.
export default {
  body: {
    component: markRaw(CallSummary),
    skeleton: markRaw(CallSummarySkeleton),
    // a list row has the other party (`_contact`), so the people draw at once
    data: {
      url: 'crm.fcrm.doctype.crm_call_log.crm_call_log.get_call_log',
      params: (name) => ({ name }),
      seed: (row) => ('_contact' in row ? { contact: row._contact } : null),
    },
  },
}
