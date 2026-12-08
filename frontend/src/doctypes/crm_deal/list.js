import DealModal from '@/components/Modals/DealModal.vue'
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
    this.create = { component: markRaw(DealModal) }
  }
}
