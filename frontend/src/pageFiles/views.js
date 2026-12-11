import { views as appViews } from 'virtual:app-pages'

// views.json beside a doctype's record.js and list.js says how its pages show in
// CRM: `"record": "dialog"` opens its records in a dialog over the page;
// `"views"` lists the list page's view types and `"default_view"` the one it
// opens on until the user sets a default of their own; `"tabs"` names the tabs
// its record.js adds to the record page, each with `when` it shows, which a
// page script may hide, relabel, re-icon and order as it does a built-in tab;
// `"panelSections"` names the side panel sections it adds, each with `when`
// it shows, for get_script_context.
// The page script checker bundles these files too (pageScripts/checker).
// A doctype another app owns reads that app's views.json (virtual:app-pages).
const files = import.meta.glob('../../../crm/crm_pages/doctypes/*/views.json', {
  eager: true,
  import: 'default',
})

/** The list page's view types. Cards shows only where a views.json lists it. */
export const VIEW_TYPES = ['list', 'kanban', 'group_by', 'cards']
// what a doctype with no `views` offers; Kanban needs a field to split by (getAllowedViews)
const DEFAULT_VIEWS = ['list', 'group_by', 'kanban']

const VIEWS = Object.fromEntries(
  Object.entries(files).map(([path, views]) => [path.split('/').at(-2), views]),
)

/** How `doctype`'s pages show, from its views.json; {} without one. */
export function getDoctypeViews(doctype, boot = globalThis.page_apps) {
  // the folder name, as data/script.js finds record.js
  const folder = (doctype || '').toLowerCase().replaceAll(' ', '_')
  const owner = boot?.owners?.[folder]
  const views = owner && owner !== 'crm' ? appViews[owner] || {} : VIEWS
  return Object.hasOwn(views, folder) ? views[folder] : {}
}

/** Whether `doctype`'s record opens in a dialog over the page. */
export function isDialogRecord(doctype) {
  return getDoctypeViews(doctype).record === 'dialog'
}

/** The tabs `doctype`'s record.js adds, each `{ when }`; {} without any. */
export function getAppTabs(doctype) {
  return getDoctypeViews(doctype).tabs || {}
}

/** The view types `doctype`'s list page offers, in its views.json's order. */
export function getViewTypes(doctype) {
  return getDoctypeViews(doctype).views || DEFAULT_VIEWS
}

/** The view type `doctype`'s list opens on when the user has no default view. */
export function getDefaultViewType(doctype) {
  return getDoctypeViews(doctype).default_view || 'list'
}

/**
 * What a views.json gets wrong, as checker problems: a view type CRM does not
 * know, or a `default_view` that is not in its `views`.
 */
export function getViewsProblems(views = {}) {
  const problems = []
  const report = (path, message) =>
    problems.push({ path, code: 'unknown_item', message, level: 'error' })
  const listed = views.views || DEFAULT_VIEWS
  if (views.views !== undefined && !Array.isArray(views.views)) {
    report('views', '"views" must be a list of view types')
    return problems
  }
  for (const type of listed.filter((type) => !VIEW_TYPES.includes(type))) {
    report('views', `Unknown view type "${type}": ${VIEW_TYPES.join(', ')}`)
  }
  const defaultView = views.default_view
  if (defaultView !== undefined && !listed.includes(defaultView)) {
    report(
      'default_view',
      `"${defaultView}" is not in views: ${listed.join(', ')}`,
    )
  }
  return problems
}
