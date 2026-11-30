import CalendarIcon from '@/components/Icons/CalendarIcon.vue'
import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import OrganizationsIcon from '@/components/Icons/OrganizationsIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import LucideHouse from '~icons/lucide/house'
import LucideLayoutDashboard from '~icons/lucide/layout-dashboard'
import router from '@/router'
import { BUILT_IN_PAGES, getDoctypeRoute } from '@/utils/doctypeRoutes'

export const navigationItems = [
  {
    key: 'home',
    label: 'Home',
    icon: LucideHouse,
    route: 'Home',
    desktopOnly: true,
  },
  {
    key: 'dashboard',
    label: 'Dashboard',
    icon: LucideLayoutDashboard,
    route: 'Dashboard',
    desktopOnly: true,
  },
  { key: 'leads', label: 'Leads', icon: LeadsIcon, route: 'Leads' },
  { key: 'deals', label: 'Deals', icon: DealsIcon, route: 'Deals' },
  { key: 'contacts', label: 'Contacts', icon: ContactsIcon, route: 'Contacts' },
  {
    key: 'organizations',
    label: 'Organizations',
    icon: OrganizationsIcon,
    route: 'Organizations',
  },
  { key: 'notes', label: 'Notes', icon: NoteIcon, route: 'Notes' },
  { key: 'tasks', label: 'Tasks', icon: TaskIcon, route: 'Tasks' },
  {
    key: 'calendar',
    label: 'Calendar',
    icon: CalendarIcon,
    route: 'Calendar',
    desktopOnly: true,
  },
  { key: 'call_logs', label: 'Call Logs', icon: PhoneIcon, route: 'Call Logs' },
]

export function getNavigationItems({ mobile = false } = {}) {
  return navigationItems.filter(
    (item) => router.hasRoute(item.route) && (!mobile || !item.desktopOnly),
  )
}

export const DOCTYPE_ICON = 'table'

/** DocTypes a built-in page already opens, with that page's label. A sidebar row cannot open them. */
export const BUILT_IN_DOCTYPES = Object.fromEntries(
  Object.entries(BUILT_IN_PAGES).flatMap(([doctype, page]) => {
    const item = navigationItems.find((entry) => entry.route === page.list)
    return item ? [[doctype, item.label]] : []
  }),
)

/** The built-in page a CRM Page row opens; `link_to` is its route name. */
export function builtInPage(item) {
  return item.type === 'CRM Page'
    ? navigationItems.find((page) => page.route === item.link_to)
    : undefined
}

/** The sidebar key of a DocType row, also what `AppSidebar` highlights on its list. */
export function doctypeLinkKey(doctype) {
  return `doctype:${doctype}`
}

/**
 * The merged sidebar as the main list and its sections. `items` come from
 * `crm.api.sidebar.get_sidebar`, already filtered for the user: a flat list where
 * a section's rows follow it with `child: 1`. Main list rows draw above every
 * section. A built-in page also needs its route and, on mobile, must not be
 * desktop only.
 */
export function getSidebarLayout(items, { mobile = false } = {}) {
  const main = []
  const sections = []
  for (const item of items) {
    if (isSidebarSection(item)) {
      sections.push(sidebarSection(item))
      continue
    }
    const link = sidebarLink(item, mobile)
    if (!link) continue
    const list = item.child && sections.length ? sections.at(-1).links : main
    list.push(link)
  }
  return { main, sections }
}

function isSidebarSection(item) {
  return item.type === 'Section Break' || item.type === 'View Section'
}

function sidebarSection(item) {
  return {
    key: item.key,
    label: item.label,
    collapsible: Boolean(item.collapsible),
    opened: !(item.collapsible && item.keep_closed),
    fillsFrom: item.type === 'View Section' ? item.key : null,
    links: [],
  }
}

function sidebarLink(item, mobile) {
  if (item.type === 'CRM Page') return pageLink(item, mobile)
  const to = item.link_type === 'DocType' && getDoctypeRoute(item.link_to)
  if (!to) return null
  return {
    key: doctypeLinkKey(item.link_to),
    label: item.label || item.link_to,
    icon: item.icon || DOCTYPE_ICON,
    to,
  }
}

function pageLink(item, mobile) {
  const page = builtInPage(item)
  if (!router.hasRoute(item.link_to) || (mobile && page?.desktopOnly)) {
    return null
  }
  return {
    key: item.link_to,
    label: item.label || page?.label || item.link_to,
    icon: item.icon || page?.icon,
    to: { name: item.link_to },
  }
}
