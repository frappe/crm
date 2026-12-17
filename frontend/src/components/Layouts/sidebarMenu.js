// The app sidebar's right-click menus (a computer only): a page or view link,
// a section title, the Notifications row, and the sidebar's empty space and
// brand. Each item runs what its button, ⋯ or key already does.
import {
  fromMenuOptions,
  getSectionGroups,
  groupsOf,
  menuShortcut,
} from '@/components/ContextMenu/recordMenu'
import { standardPageItem } from '@/pageFiles/standardPage'
import { useGenericViewMenu } from '@/composables/genericViewMenu'
import { viewsStore } from '@/stores/views'
import { SHORTCUTS } from '@/utils/shortcuts'
import { computed, inject } from 'vue'
import { useRoute } from 'vue-router'

/**
 * What the sidebar shares with its rows' menus: `customizeItem()` (Customize
 * sidebar) and `hostViewMenu(viewMenu)`, which draws a view's Edit dialog
 * where it outlives the row (a rail menu's row unmounts as the menu closes).
 */
export const SIDEBAR_MENU = Symbol('sidebarMenu')

const NO_SIDEBAR_MENU = { customizeItem: () => null, hostViewMenu: () => {} }

/** The sidebar's menu pieces; outside the sidebar (a test, a phone), none. */
export function useSidebarMenu() {
  return inject(SIDEBAR_MENU, NO_SIDEBAR_MENU)
}

/** Customize sidebar, as the brand menu offers it. */
export function customizeSidebarItem(openEditor) {
  return {
    label: __('Customize sidebar'),
    icon: 'lucide-panel-left',
    onClick: openEditor,
  }
}

/**
 * A page or view link's menu: Open in new tab, Open standard page (where an
 * app's page replaces the list it opens: `openStandard`) and Copy link; for a
 * saved view, its own actions (the view crumb's ⋯: `viewOptions`, menu
 * options); then Customize sidebar; then the view's Delete, last and red.
 */
export function getLinkGroups({
  openInNewTab,
  openStandard = null,
  copyLink,
  viewOptions = [],
  customizeItem,
}) {
  const [viewActions, ...deleteGroups] = fromMenuOptions(viewOptions)
  return groupsOf(
    [
      {
        label: __('Open in new tab'),
        icon: 'lucide-external-link',
        onClick: openInNewTab,
      },
      standardPageItem(openStandard),
      { label: __('Copy link'), icon: 'lucide-link', onClick: copyLink },
    ],
    viewActions,
    [customizeItem],
    ...deleteGroups.map((group) => ({
      ...group,
      items: group.items.map((item) => ({ ...item, theme: 'red' })),
    })),
  )
}

/** A section title's menu: Collapse / Expand where it folds, then Customize sidebar. */
export function getSidebarSectionGroups(
  { collapsible, opened, toggle },
  customizeItem,
) {
  return groupsOf(
    ...getSectionGroups({ isOpen: opened, toggle: collapsible && toggle }),
    [customizeItem],
  )
}

/** The Notifications row's menu: Mark all as read (as its panel, with notifications), then Customize sidebar. */
export function getNotificationsGroups(
  { hasNotifications, markAllAsRead },
  customizeItem,
) {
  return groupsOf(
    [
      hasNotifications && {
        label: __('Mark all as read'),
        icon: 'lucide-check-check',
        onClick: markAllAsRead,
      },
    ],
    [customizeItem],
  )
}

/** The sidebar's empty space and its brand: Customize sidebar, then Collapse / Expand sidebar ([). */
export function getSidebarGroups({ isCollapsed, toggle }, customizeItem) {
  return groupsOf(
    [customizeItem],
    [
      {
        label: isCollapsed ? __('Expand sidebar') : __('Collapse sidebar'),
        icon: isCollapsed
          ? 'lucide-panel-left-open'
          : 'lucide-panel-left-close',
        shortcut: menuShortcut(SHORTCUTS.toggleSidebar),
        onClick: toggle,
      },
    ],
  )
}

/** A rail section's menu of pages stays open while a row's right-click menu is open: provided by the rail cell. */
export const ROW_MENU_OPEN = Symbol('rowMenuOpen')

/** A saved view's own actions, the view crumb's ⋯ for it (useGenericViewMenu). */
export function useSavedViewMenu(name) {
  const route = useRoute()
  const saved = viewsStore().getView(name)
  const viewMenu = useGenericViewMenu({
    doctype: saved?.dt,
    viewType: saved?.type || 'list',
    // deleting the open view opens its list
    viewName: () => route.query.view,
    view: {},
    allowedViews: computed(() => []),
  })
  return { ...viewMenu, doctype: saved?.dt }
}
