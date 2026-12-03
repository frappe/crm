import { getDoctypeLabel, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { DOCTYPE_ICON } from '@/utils/navigation'

const SIDEBAR_WEIGHT = 0.7
// Below the sidebar's own rows: a doctype the person put in the sidebar is the one they mean.
const DOCTYPE_WEIGHT = 0.6

/**
 * Navigate: every sidebar row as the sidebar draws it, then each found doctype's list.
 * `sections` is from getSidebarSections; `doctypes` the server's matches for the query.
 * A doctype whose list a sidebar row already opens is left out. `resolve` turns a route
 * into its address.
 */
export function navigateCommands(sections, doctypes, resolve) {
  const sidebar = sidebarCommands(sections, resolve)
  const opened = new Set(sidebar.map((command) => command.href))
  const lists = doctypes
    .map(({ doctype }) => doctypeCommand(doctype, resolve))
    .filter((command) => command && !opened.has(command.href))
  return [...sidebar, ...lists]
}

function sidebarCommands(sections, resolve) {
  const commands = new Map()
  for (const section of sections) {
    for (const link of section.views) {
      // A link row has its own address; every other row a route.
      const href = link.href || resolve(link.to)
      if (commands.has(href)) continue
      commands.set(href, sidebarCommand(link, section, href))
    }
  }
  return [...commands.values()]
}

function sidebarCommand(link, section, href) {
  return {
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
    newTab: link.newTab,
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
    subtitle: title === doctype ? '' : doctype,
    group: 'Navigate',
    icon: DOCTYPE_ICON,
    weight: DOCTYPE_WEIGHT,
    keywords: `go open list ${doctype}`,
    href: resolve(to),
    to,
  }
}
