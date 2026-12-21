import CalendarIcon from '@/components/Icons/CalendarIcon.vue'
import ContactsIcon from '@/components/Icons/ContactsIcon.vue'
import DealsIcon from '@/components/Icons/DealsIcon.vue'
import LeadsIcon from '@/components/Icons/LeadsIcon.vue'
import NoteIcon from '@/components/Icons/NoteIcon.vue'
import OrganizationsIcon from '@/components/Icons/OrganizationsIcon.vue'
import PhoneIcon from '@/components/Icons/PhoneIcon.vue'
import PinIcon from '@/components/Icons/PinIcon.vue'
import TaskIcon from '@/components/Icons/TaskIcon.vue'
import LucideHouse from '~icons/lucide/house'
import LucideInbox from '~icons/lucide/inbox'
import LucideLayoutDashboard from '~icons/lucide/layout-dashboard'
import router from '@/router'
import { BUILT_IN_PAGES, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getViewIcon } from '@/utils/inbox'
import { viewRoute } from '@/utils/landingPage'
import { getDoctypeViews } from '@/pageFiles/views'

export const navigationItems = [
  {
    key: 'home',
    label: 'Home',
    icon: LucideHouse,
    route: 'Home',
    goTo: 'H',
  },
  {
    key: 'dashboard',
    label: 'Dashboard',
    icon: LucideLayoutDashboard,
    route: 'Dashboard',
  },
  {
    key: 'inbox',
    label: 'Inbox',
    icon: LucideInbox,
    route: 'Inbox',
  },
  { key: 'leads', label: 'Leads', icon: LeadsIcon, route: 'Leads', goTo: 'L' },
  { key: 'deals', label: 'Deals', icon: DealsIcon, route: 'Deals', goTo: 'D' },
  {
    key: 'contacts',
    label: 'Contacts',
    icon: ContactsIcon,
    route: 'Contacts',
    goTo: 'C',
  },
  {
    key: 'organizations',
    label: 'Organizations',
    icon: OrganizationsIcon,
    route: 'Organizations',
    goTo: 'O',
  },
  { key: 'notes', label: 'Notes', icon: NoteIcon, route: 'Notes', goTo: 'N' },
  { key: 'tasks', label: 'Tasks', icon: TaskIcon, route: 'Tasks', goTo: 'T' },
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
export const VIEW_ICON = 'list-filter'
export const SECTION_ICON = 'folder'
const VIEW_SECTION_ICONS = {
  public_views: 'globe',
  pinned_views: 'pin',
  chats: 'messages-square',
}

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

/** The icon a View row draws with no icon of its own: the view's, else its page's. */
export function viewIcon(view) {
  const page = navigationItems.find((entry) => entry.route === view?.route_name)
  return view?.icon || page?.icon || VIEW_ICON
}

/** The name of the sidebar page a view opens, such as Inbox for a CRM Inbox Item view, or null. */
export function viewPageLabel(view) {
  const page = navigationItems.find((entry) => entry.route === view?.route_name)
  return page ? __(page.label) : null
}

/** The icon a section row draws: its own, else Public and Pinned Views' by key, else a folder. */
export function sectionIcon(item) {
  return item.icon || VIEW_SECTION_ICONS[item.key] || SECTION_ICON
}

/** A closed section keeps only the row of the page you are on. */
export function shownLinks(section, opened, activeKey) {
  return opened
    ? section.views
    : section.views.filter((link) => link.key === activeKey)
}

/** A click that opens a new tab or window and leaves this page where it is. */
export function isNewTabClick(event) {
  return (
    event.metaKey ||
    event.ctrlKey ||
    event.shiftKey ||
    event.altKey ||
    event.button === 1
  )
}

/**
 * The merged sidebar as the main list and its sections. `items` come from
 * `crm.api.customize.ui.get_sidebar`, already filtered for the user: a flat list where
 * a section's rows follow it with `child: 1`. Main list rows draw above every
 * section. A built-in page also needs its route. `getView` finds a saved view
 * by name for a View row; a view it does not know, or one with no route, draws
 * nothing.
 */
export function getSidebarLayout(items, { getView = () => null } = {}) {
  const main = []
  const sections = []
  for (const item of items) {
    if (isSidebarSection(item)) {
      sections.push(sidebarSection(item))
      continue
    }
    const link =
      item.type === 'View' ? viewLink(item, getView) : sidebarLink(item)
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
    icon: sectionIcon(item),
    collapsible: Boolean(item.collapsible),
    opened: !(item.collapsible && item.keep_closed),
    fillsFrom: item.type === 'View Section' ? item.key : null,
    links: [],
  }
}

function sidebarLink(item) {
  if (item.type === 'CRM Page') return pageLink(item)
  const to = item.link_type === 'DocType' && getDoctypeRoute(item.link_to)
  if (!to) return null
  return {
    key: doctypeLinkKey(item.link_to),
    label: item.label || item.link_to,
    icon: item.icon || DOCTYPE_ICON,
    to,
    ...goToOf(item, getDoctypeViews(item.link_to)),
  }
}

/** A saved view's row; its key is the view's name, what `?view=` holds on its page. */
function viewLink(item, getView) {
  const view =
    item.link_type === 'CRM View Settings' ? getView(item.link_to) : null
  const to = view && viewRoute(view)
  if (!to) return null
  return {
    key: String(view.name),
    label: item.label || view.label,
    icon: item.icon || viewIcon(view),
    to,
    ...goToOf(item),
  }
}

function pageLink(item) {
  if (!router.hasRoute(item.link_to)) return null
  const page = builtInPage(item)
  return {
    key: item.link_to,
    label: item.label || page?.label || item.link_to,
    icon: item.icon || page?.icon,
    to: { name: item.link_to },
    ...goToOf(item, page),
  }
}

// the Go to letter a row names, else its page's (G then L opens Leads) or
// its doctype's views.json `goTo`; a letter another row took falls back to
// the first free letter of the label (getGoToLetters)
function goToOf(item, page) {
  const goTo = item.goTo || page?.goTo
  return goTo ? { goTo } : {}
}

/**
 * The sidebar as it draws: the main list, then each section with something in it.
 * Public Views and Pinned Views fill themselves from saved views. `views` is the views store.
 * `fills` fills the other View Sections by key, such as Chats: each gives `views`, and can give
 * an `action` for the title and `collapsible: false`. A View Section nothing fills is left out.
 */
export function getSidebarSections(
  items,
  views,
  { fills = {}, getViewCount = () => '' } = {},
) {
  const { main, sections } = getSidebarLayout(items, { getView: views.getView })
  const filledFrom = {
    public_views: () => ({ views: savedViewLinks(views.getPublicViews()) }),
    pinned_views: () => ({
      views: savedViewLinks(views.getPinnedViews(), getViewCount),
    }),
    ...fills,
  }
  return [
    {
      key: 'main',
      name: 'All Views',
      hideLabel: true,
      opened: true,
      collapsible: true,
      views: main,
    },
    ...sections.map((section) => {
      const filled = section.fillsFrom
        ? filledFrom[section.fillsFrom]?.() || { views: [] }
        : { views: section.links }
      return {
        key: section.key,
        name: section.label,
        icon: section.icon,
        opened: section.opened,
        ...filled,
        collapsible: section.collapsible && filled.collapsible !== false,
      }
    }),
  ].filter((section) => section.views.length || section.action)
}

function savedViewLinks(views, getViewCount = () => '') {
  return views
    .filter((view) => viewRoute(view))
    .map((view) => ({
      label: view.label,
      icon: savedViewIcon(view),
      key: String(view.name),
      to: viewRoute(view),
      // a pinned Inbox view's unread items
      count: view.route_name === 'Inbox' ? getViewCount(String(view.name)) : '',
      // its right-click menu has the view's own actions
      isSavedView: true,
    }))
}

const SAVED_VIEW_ICONS = {
  Leads: LeadsIcon,
  Deals: DealsIcon,
  Contacts: ContactsIcon,
  Organizations: OrganizationsIcon,
  Notes: NoteIcon,
  'Call Logs': PhoneIcon,
}

function savedViewIcon(view) {
  if (view.route_name === 'Inbox') return getViewIcon(view)
  return view.icon || SAVED_VIEW_ICONS[view.route_name] || PinIcon
}

// The icon of the sidebar item that opens the doctype's list, if any.
export function getDoctypeIcon(doctype) {
  const route = getDoctypeRoute(doctype)
  return navigationItems.find((item) => item.route === route?.name)?.icon
}
