import DealsIcon from '@/components/Icons/DealsIcon.vue'
import DealModal from '@/components/Modals/DealModal.vue'
import { WEBSITE_COLUMN } from '@/doctypes/listColumns'
import { statusesStore } from '@/stores/statuses'
import { markRaw } from 'vue'

// The Deals page and a linked Deals tab, such as an Organization's, create
// deals in CRM's own dialog
export class CRMDeal {
  onLoad() {
    // DealModal's Status options are read once from the loaded statuses
    statusesStore()
  }

  onRender() {
    this.columns = [WEBSITE_COLUMN]
    this.create = { component: markRaw(DealModal) }
    this.emptyState = {
      title: __('No deals yet'),
      description: __(
        'A deal is a sale you are working on. Create one, or convert a lead into a deal once it looks promising.',
      ),
      docsLink: 'https://docs.frappe.io/crm/deal',
      icon: markRaw(DealsIcon),
    }
  }
}
