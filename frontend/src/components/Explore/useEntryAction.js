import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { openSettings } from '@/composables/settings'
import { isWhatsAppInstalled } from '@/composables/whatsapp'
import { hasPermission } from '@/data/permission'
import { usersStore } from '@/stores/users'

const lists = {
  lead: ['Leads', 'CRM Lead', __('Open Leads')],
  deal: ['Deals', 'CRM Deal', __('Open Deals')],
  contact: ['Contacts', 'Contact', __('Open Contacts')],
  organization: ['Organizations', 'CRM Organization', __('Open Organizations')],
  note: ['Notes', 'FCRM Note', __('Open Notes')],
  task: ['Tasks', 'CRM Task', __('Open Tasks')],
  'call-log': ['Call Logs', 'CRM Call Log', __('Open Call Logs')],
  dashboard: ['Dashboard', 'CRM Dashboard', __('Open Dashboard')],
}

const automations = ['workflow-automations', __('Open Workflow Automations')]
const settings = {
  'automations/introduction': automations,
  'automations/getting-started': automations,
  'assignment-rule': ['assignment-rules', __('Open Assignment Rules')],
  'service-level-agreement': ['sla-policies', __('Open SLA Policies')],
  'email-template': ['email-templates', __('Open Email Templates')],
  whatsapp: ['whatsapp', __('Open WhatsApp settings')],
  erpnext: ['erpnext', __('Open ERPNext settings')],
}

/** The place in CRM that a docs page is about, as `{ label, run }`, when the user can open it. */
export function useEntryAction(entryId) {
  const router = useRouter()
  const { isManager } = usersStore()

  return computed(() => {
    const list = lists[entryId]
    if (list && hasPermission(list[1], 'read')) {
      return { label: list[2], run: () => router.push({ name: list[0] }) }
    }
    if (entryId === 'whatsapp' && !isWhatsAppInstalled.value) return null
    const page = settings[entryId]
    if (page && isManager()) {
      return { label: page[1], run: () => openSettings(page[0]) }
    }
    return null
  })
}
