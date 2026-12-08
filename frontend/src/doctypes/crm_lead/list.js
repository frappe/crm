import LeadModal from '@/components/Modals/LeadModal.vue'
import { statusesStore } from '@/stores/statuses'
import { markRaw } from 'vue'

// The Leads page and a linked Leads tab create leads in CRM's own dialog
export class CRMLead {
  onLoad() {
    // LeadModal's Status options are read once from the loaded statuses
    statusesStore()
  }

  onRender() {
    this.create = { component: markRaw(LeadModal) }
  }
}
