import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getInboxViewRoute } from '@/utils/inbox'

export const LANDING_PAGE_KEY = 'crm_landing_page'

export function getLandingPage() {
  return window.sysdefaults?.[LANDING_PAGE_KEY] || 'Home'
}

export function setLandingPageLocally(page) {
  window.sysdefaults = { ...window.sysdefaults, [LANDING_PAGE_KEY]: page }
}

export function landingRoute(page, views, hasRoute) {
  if (!page || page === 'Home') return null
  const view = views?.find((v) => v.name === page)
  if (view) return viewRoute(view)
  // a generic doctype's landing page is stored as its path, `app/<slug>`
  if (page.startsWith('app/')) return { path: '/' + page }
  return hasRoute(page) ? { name: page } : null
}

export function viewRoute({
  route_name,
  dt,
  type,
  name,
  is_standard,
  filters,
}) {
  if (route_name === 'Inbox')
    return getInboxViewRoute(is_standard ? null : { name, filters })
  // a generic doctype's views have no route_name; null when the doctype has no URL
  if (!route_name && dt) {
    const view = name && !is_standard ? name : undefined
    return getDoctypeRoute(dt, null, { viewType: type, view })
  }
  route_name = route_name || 'Leads'
  if (name && !is_standard) {
    return {
      name: route_name,
      params: { viewType: type },
      query: { view: name },
    }
  }
  return { name: route_name, params: { viewType: type } }
}

export function landingViews(views, user) {
  return (views || []).filter(
    (v) => !v.is_standard && (v.user === user || v.public || v.pinned),
  )
}
