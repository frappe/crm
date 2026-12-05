import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import OrganizationsIcon from '@/components/Icons/OrganizationsIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import LucideClipboardList from '~icons/lucide/clipboard-list'
import LucideHouse from '~icons/lucide/house'
import LucideLayoutDashboard from '~icons/lucide/layout-dashboard'
import router from '@/router'

export const navigationItems = [
  { label: 'Home', icon: LucideHouse, route: 'Home', desktopOnly: true },
  {
    label: 'Dashboard',
    icon: LucideLayoutDashboard,
    route: 'Dashboard',
    desktopOnly: true,
  },
  { label: 'Leads', icon: LeadsIcon, route: 'Leads' },
  { label: 'Deals', icon: DealsIcon, route: 'Deals' },
  { label: 'Contacts', icon: ContactsIcon, route: 'Contacts' },
  { label: 'Organizations', icon: OrganizationsIcon, route: 'Organizations' },
  { label: 'Notes', icon: NoteIcon, route: 'Notes' },
  { label: 'Tasks', icon: TaskIcon, route: 'Tasks' },
  // Visits are the superset (follow-ups + calls); the page lives in wekona_china
  // and the route only hands over to it, so it cannot be a landing page.
  {
    label: '拜访记录',
    icon: LucideClipboardList,
    route: 'VisitRecords',
    external: true,
    keywords: 'visit visits call call log follow up 拜访 通话',
  },
]

export function getNavigationItems({ mobile = false } = {}) {
  return navigationItems.filter(
    (item) => router.hasRoute(item.route) && (!mobile || !item.desktopOnly),
  )
}

export function getLandingPageItems() {
  return getNavigationItems().filter((item) => !item.external)
}
