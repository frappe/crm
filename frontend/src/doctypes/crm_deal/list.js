import DealModal from '@/components/Modals/DealModal.vue'
import { markRaw } from 'vue'

// A linked Deals tab, such as an Organization's, creates deals in CRM's own
// dialog, as the Deals page does. The Deals page itself runs no list script.
export class CRMDeal {
  onRender() {
    this.create = { component: markRaw(DealModal) }
  }
}
