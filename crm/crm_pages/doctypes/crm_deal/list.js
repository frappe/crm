import DealsIcon from '@/components/Icons/DealsIcon.vue'
import { WEBSITE_COLUMN } from '@pages/doctypes/listColumns'
import {
  afterDealCreated,
  checkContactValues,
  getSalesDefaults,
  toServerValues,
} from '@pages/doctypes/salesCreate'
import { statusesStore } from '@/stores/statuses'
import { markRaw } from 'vue'

// New opens the deal's Quick Entry layout, where an existing organization
// or contact takes the place of its details section, then the deal. A
// linked Deals tab, such as an Organization's, opens with that one chosen.
export default {
  onOpen() {
    // New waits for the list script, so its first status is loaded
    return statusesStore().dealStatuses.list.promise
  },
  columns: { website: WEBSITE_COLUMN },
  create: {
    dialogSize: '3xl',
    form: {
      doctype: 'CRM Deal',
      layout: 'Quick Entry',
      existing: {
        organization: 'organization_details_section',
        contact: 'contact_details_section',
      },
    },
    defaults: (page, values) =>
      getSalesDefaults(page, values, {
        ownerField: 'deal_owner',
        statuses: 'dealStatuses',
      }),
    beforeRun: checkContactValues,
    run: 'crm.fcrm.doctype.crm_deal.crm_deal.create_deal',
    args: (page, values) => ({ doc: toServerValues(values) }),
    afterRun: afterDealCreated,
  },
  emptyState: {
    title: () => __('No deals yet'),
    description: () =>
      __(
        'A deal is a sale you are working on. Create one, or convert a lead into a deal once it looks promising.',
      ),
    docsLink: 'https://docs.frappe.io/crm/deal',
    icon: markRaw(DealsIcon),
  },
}
