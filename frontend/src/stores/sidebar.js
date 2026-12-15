import { navigationItems } from '@/utils/navigation'
import { frappeRequest } from 'frappe-ui'
import { ref } from 'vue'

/** The standard sidebar, for a site whose boot has none (before the migrate that adds the "Frappe CRM" Sidebar). */
const STANDARD_ITEMS = [
  ...navigationItems.map((page) => ({
    key: page.key,
    type: 'CRM Page',
    label: page.label,
    link_to: page.route,
    child: 0,
  })),
  ...[
    { key: 'chats', label: 'Chats', keep_closed: 1 },
    { key: 'public_views', label: 'Public Views', keep_closed: 0 },
    { key: 'pinned_views', label: 'Pinned Views', keep_closed: 0 },
  ].map((section) => ({
    ...section,
    type: 'View Section',
    collapsible: 1,
    child: 0,
  })),
]

/** The merged sidebar the session user sees, from the boot and then after each save. */
export const sidebarItems = ref(window.crm_sidebar || STANDARD_ITEMS)

export async function reloadSidebar() {
  sidebarItems.value = await frappeRequest({
    url: '/api/method/crm.api.customize.ui.get_sidebar',
    method: 'GET',
  })
}
