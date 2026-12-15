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
    ['chats', 'Chats', 1],
    ['public_views', 'Public Views', 0],
    ['pinned_views', 'Pinned Views', 0],
  ].map(([key, label, keep_closed]) => ({
    key,
    type: 'View Section',
    label,
    collapsible: 1,
    keep_closed,
    child: 0,
  })),
]

/** The merged sidebar the session user sees, from the boot and then after each save. */
export const sidebarItems = ref(window.crm_sidebar || STANDARD_ITEMS)

export async function reloadSidebar() {
  sidebarItems.value = await frappeRequest({
    url: '/api/method/crm.api.sidebar.get_sidebar',
    method: 'GET',
  })
}
