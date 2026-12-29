import DealModal from '@/components/Modals/DealModal.vue'
import { statusesStore } from '@/stores/statuses'
import { markRaw } from 'vue'

// A linked Deals tab, such as an Organization's, creates deals in CRM's own
// dialog, as the Deals page does. The Deals page itself runs no list script.
export class CRMDeal {
  onLoad() {
    // DealModal's Status options are read once from the loaded statuses
    statusesStore()
  }

  onRender() {
    this.create = { component: markRaw(DealModal) }
  }
}
