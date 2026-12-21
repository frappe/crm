import { getDoctypeLabel, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getViewIcon } from '@/utils/inbox'
import { viewRoute } from '@/utils/landingPage'
import { DOCTYPE_ICON, VIEW_ICON, viewPageLabel } from '@/utils/navigation'

const SIDEBAR_WEIGHT = 0.7
// Below the sidebar's own rows: a doctype the person put in the sidebar is the one they mean.
const DOCTYPE_WEIGHT = 0.6
// A view's title is longer than its list's, so "leads" still puts Leads above its views.
const VIEW_WEIGHT = 0.6
// a list page's pinned views before any text
export const PAGE_VIEW_LIMIT = 3

/**
 * Navigate: every sidebar row as the sidebar draws it, then each found doctype's list.
 * `sections` is from getSidebarSections; `doctypes` the doctypes matched for the query.
 * A doctype whose list a sidebar row already opens is left out. `resolve` turns a route
 * into its address; `doctypeOf` names the doctype whose list a route opens, or null.
 * A row that opens a doctype's own list (not a saved view) carries `doctype`, with the
 * doctype's name in `aliases`, so "crm lead" finds Leads and says why.
 */
export function navigateCommands(
  sections,
  doctypes,
  resolve,
  doctypeOf = () => null,
  views = [],
) {
  const saved = new Map(
    savedViews(views, resolve).map((view) => {
      const command = savedViewCommand(view, resolve)
      return [command.href, command]
    }),
  )
  // a saved view in the sidebar draws as the view, shown before any text as there
  const sidebar = sidebarCommands(sections, resolve, doctypeOf).map(
    (command) =>
      saved.has(command.href)
        ? { ...saved.get(command.href), hideWhenEmpty: false }
        : command,
  )
  const opened = new Set(sidebar.map((command) => command.href))
  const others = [...saved.values()].filter(
    (command) => !opened.has(command.href),
  )
  const lists = doctypes
    .map(({ doctype }) => doctypeCommand(doctype, resolve))
    .filter((command) => command && !opened.has(command.href))
  return [...sidebar, ...others, ...lists]
}

/**
 * A list page's pinned views as the first rows of the page's `group`, before any
 * text: up to 3, the view open now left out. Each runs as its Navigate row, so
 * Recent keeps one row for it.
 */
export function pageViewCommands(
  views,
  { doctype, current, group, rank, resolve },
) {
  return savedViews(views, resolve)
    .filter((view) => view.pinned && view.dt === doctype)
    .filter((view) => String(view.name) !== String(current || ''))
    .slice(0, PAGE_VIEW_LIMIT)
    .map((view, index) => ({
      id: `page-view-${view.name}`,
      recentId: `navigate-${resolve(viewRoute(view))}`,
      title: view.label,
      translate: false,
      subtitle: __('View'),
      group,
      icon: savedViewIcon(view),
      // with Search in, New and Filter: a phone keeps them among its top rows
      primary: true,
      rank: rank - index / 1000,
      hideWhenEmpty: false,
      savedView: true,
      to: viewRoute(view),
    }))
}

// the user's own and the public views that open a list; not the standard ones
function savedViews(views, resolve) {
  return views.filter((view) => !view.is_standard && viewHref(view, resolve))
}

// null for a view the router cannot open (a route name from an older version):
// one such view must not take every row down with it
function viewHref(view, resolve) {
  const to = viewRoute(view)
  if (!to) return null
  try {
    return resolve(to)
  } catch (error) {
    console.warn(`Command palette: view ${view.name} has no route`, error)
    return null
  }
}

// as the sidebar draws it: an Inbox view's channel, else the view's own icon
function savedViewIcon(view) {
  return view.route_name === 'Inbox'
    ? getViewIcon(view)
    : view.icon || VIEW_ICON
}

function savedViewCommand(view, resolve) {
  const to = viewRoute(view)
  const href = resolve(to)
  const list =
    viewPageLabel(view) ||
    (view.dt ? getDoctypeLabel(view.dt) : __(view.route_name))
  return {
    id: `navigate-${href}`,
    title: view.label,
    translate: false,
    // the list it opens, in gray; the type label says it is a view
    value: list,
    subtitle: __('View'),
    group: 'Navigate',
    icon: savedViewIcon(view),
    weight: VIEW_WEIGHT,
    keywords: `go open view ${list}`,
    // typed for: the empty palette lists only the sidebar's
    hideWhenEmpty: true,
    savedView: true,
    href,
    to,
  }
}

function sidebarCommands(sections, resolve, doctypeOf) {
  const commands = new Map()
  for (const section of sections) {
    for (const link of section.views) {
      const href = resolve(link.to)
      if (commands.has(href)) continue
      const doctype = link.to?.query?.view ? null : doctypeOf(link.to)
      commands.set(href, sidebarCommand(link, section, href, doctype))
    }
  }
  return [...commands.values()]
}

function sidebarCommand(link, section, href, doctype) {
  return {
    ...(doctype && { doctype, aliases: [doctype] }),
    id: `navigate-${href}`,
    title: link.label,
    // The main list's rows need no section name; a view's tells where it sits.
    subtitle: section.hideLabel ? '' : __(section.name),
    group: 'Navigate',
    icon: link.icon,
    weight: SIDEBAR_WEIGHT,
    keywords: `go open ${link.label}`,
    href,
    to: link.to,
    ...(link.goTo && { goTo: link.goTo }),
  }
}

function doctypeCommand(doctype, resolve) {
  const to = getDoctypeRoute(doctype)
  if (!to) return null
  const title = getDoctypeLabel(doctype)
  return {
    id: `navigate-doctype-${doctype}`,
    title,
    translate: false,
    group: 'Navigate',
    icon: DOCTYPE_ICON,
    weight: DOCTYPE_WEIGHT,
    keywords: 'go open list',
    aliases: [doctype],
    // found by its name; before any text only Recent may list it
    hideWhenEmpty: true,
    doctype,
    href: resolve(to),
    to,
  }
}
