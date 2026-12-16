import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import { WEBSITE_COLUMN } from '@pages/doctypes/listColumns'
import {
  afterLeadCreated,
  checkContactValues,
  getSalesDefaults,
  toServerValues,
} from '@pages/doctypes/salesCreate'
import { statusesStore } from '@/stores/statuses'
import { markRaw } from 'vue'

// New opens the lead's Quick Entry layout, then the lead. A lead converted
// to a deal is hidden until the user turns the switch off.
export default {
  onOpen() {
    // New waits for the list script, so its first status is loaded
    return statusesStore().leadStatuses.list.promise
  },
  columns: { website: WEBSITE_COLUMN },
  create: {
    dialogSize: '3xl',
    form: { doctype: 'CRM Lead', layout: 'Quick Entry' },
    defaults: (page, values) =>
      getSalesDefaults(page, values, {
        ownerField: 'lead_owner',
        statuses: 'leadStatuses',
      }),
    beforeRun: checkContactValues,
    run: 'frappe.client.insert',
    args: (page, values) => ({
      doc: { doctype: 'CRM Lead', ...toServerValues(values) },
    }),
    afterRun: afterLeadCreated,
  },
  switches: {
    hide_converted: {
      label: () => __('Hide converted leads'),
      icon: 'lucide-eye-off',
      filters: { converted: 0 },
      default: true,
    },
  },
  emptyState: {
    title: () => __('No leads yet'),
    description: () =>
      __(
        'A lead is someone who might buy from you. Add one yourself, import a list, or capture them from a web form.',
      ),
    docsLink: 'https://docs.frappe.io/crm/lead',
    icon: markRaw(LeadsIcon),
  },
}
