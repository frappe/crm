import PinIcon from '@/components/Icons/PinIcon.vue'
import { getNavigationItems, navigationItems } from '@/utils/navigation'
import { viewRoute } from '@/utils/landingPage'

/**
 * The phone Menu's tile sections, from the same source as the sidebar:
 * CRM's pages, then the public and the pinned views.
 */
export function getMenuSections({ publicViews = [], pinnedViews = [] } = {}) {
  const pages = getNavigationItems({ mobile: true }).map((item) => ({
    key: item.route,
    label: __(item.label),
    icon: item.icon,
    to: { name: item.route },
  }))
  return [
    { label: '', tiles: pages },
    { label: __('Public Views'), tiles: viewTiles(publicViews) },
    { label: __('Pinned Views'), tiles: viewTiles(pinnedViews) },
  ].filter((section) => section.tiles.length)
}

function viewTiles(views) {
  return views
    .map((view) => ({ view, to: viewRoute(view) }))
    .filter(({ to }) => to)
    .map(({ view, to }) => ({
      key: view.name,
      label: __(view.label),
      icon: view.icon || pageIcon(view.route_name),
      to,
    }))
}

function pageIcon(routeName) {
  const page = navigationItems.find((item) => item.route === routeName)
  return page?.icon || PinIcon
}

/** The sidebar's key for the open page: a saved view's name, else the route name. */
export function currentMenuKey(route) {
  return route.query.view || route.name
}
