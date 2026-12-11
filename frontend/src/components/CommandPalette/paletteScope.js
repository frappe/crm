import {
  BUILT_IN_PAGES,
  getDoctypeFromSlug,
  getDoctypeLabel,
  getRouteRecord,
} from '@/utils/doctypeRoutes'
import { setCommandPaletteScope } from '@/composables/useCommandPalette'
import { scoreCommand } from '@/utils/commandPalette'

/** The `get_searchable_doctypes` row of `doctype`, or null. */
export function getDoctypeRow(rows, doctype) {
  return rows.find((row) => row.doctype === doctype) || null
}

/**
 * A doctype can be a scope when `search_records` finds its records: the sidebar
 * doctypes always, any other only while Global Search Settings index it.
 */
export function canScope(rows, doctype) {
  return Boolean(doctype && getDoctypeRow(rows, doctype)?.in_record_search)
}

/** The doctype whose list a resolved route opens (a saved view's too), or null. */
export function getListRouteDoctype(route) {
  if (route?.name === 'Generic List')
    return getDoctypeFromSlug(route.params.slug)
  return (
    Object.keys(BUILT_IN_PAGES).find(
      (doctype) => BUILT_IN_PAGES[doctype].list === route?.name,
    ) || null
  )
}

/** The doctype of the list or record page `route` shows, or null. */
export function getPageDoctype(route) {
  return getListRouteDoctype(route) || getRouteRecord(route)?.doctype || null
}

export function scopeTitle(doctype) {
  return __('Search in {0}', [getDoctypeLabel(doctype)])
}

export function scopePlaceholder(doctype) {
  return __('Search {0}', [getDoctypeLabel(doctype).toLocaleLowerCase()])
}

/** A row's Tab action that narrows the search to `doctype`. */
export function scopeTab(doctype) {
  return {
    label: scopeTitle(doctype),
    run: () => setCommandPaletteScope(doctype),
  }
}

/** The "Search in Leads" row; Enter narrows the search and clears the text. */
export function scopeCommand(doctype, fields = {}) {
  return {
    id: `scope-${doctype}`,
    title: scopeTitle(doctype),
    translate: false,
    icon: 'search',
    aliases: [doctype],
    keepOpen: true,
    perform: () => setCommandPaletteScope(doctype),
    ...fields,
  }
}

/**
 * The "Search in Leads" row for typed text, ranked just below the best
 * Navigate row that can be a scope and whose name holds the text (a
 * scattered-letter match is not a type name); null when none does.
 * `navigate` rows carry `doctype` and a `tab` when they can be a scope.
 */
export function typedScopeCommand(navigate, query) {
  const term = query.trim().toLocaleLowerCase()
  if (!term) return null
  const names = (command) => [command.title, ...(command.aliases || [])]
  const best = navigate
    .filter((command) => command.tab && command.doctype)
    .filter((command) =>
      names(command).some((name) =>
        String(name).toLocaleLowerCase().includes(term),
      ),
    )
    .map((command) => ({ command, score: scoreCommand(command, query) }))
    .sort((a, b) => b.score - a.score)[0]
  if (!best) return null
  return scopeCommand(best.command.doctype, {
    group: best.command.group,
    rank: best.score - 0.001,
  })
}

/** A scope's only row before any text when it has no recent records. */
export function scopeHintCommand(doctype) {
  return {
    id: 'scope-hint',
    title: __('Type to search {0}', [
      getDoctypeLabel(doctype).toLocaleLowerCase(),
    ]),
    translate: false,
    icon: 'search',
    rank: 0,
    disabled: true,
  }
}
