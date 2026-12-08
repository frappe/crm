import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import LeadModal from '@/components/Modals/LeadModal.vue'
import { WEBSITE_COLUMN } from '@/doctypes/listColumns'
import { statusesStore } from '@/stores/statuses'
import { markRaw } from 'vue'

// The Leads page and a linked Leads tab create leads in CRM's own dialog. A
// lead converted to a deal is hidden until the user turns the switch off.
export class CRMLead {
  onLoad() {
    // LeadModal's Status options are read once from the loaded statuses
    statusesStore()
  }

  onRender() {
    this.columns = [WEBSITE_COLUMN]
    this.create = { component: markRaw(LeadModal) }
    this.switches = [
      {
        name: 'hide_converted',
        label: __('Hide converted leads'),
        icon: 'lucide-eye-off',
        filters: { converted: 0 },
        default: true,
      },
    ]
    this.emptyState = {
      title: __('No leads yet'),
      description: __(
        'A lead is someone who might buy from you. Add one yourself, import a list, or capture them from a web form.',
      ),
      docsLink: 'https://docs.frappe.io/crm/lead',
      icon: markRaw(LeadsIcon),
    }
  }
}
