// views.json beside a doctype's record.js and list.js says how its pages show in
// CRM: `"record": "dialog"` opens its records in a dialog over the page;
// `"views"` lists the list page's view types and `"default_view"` the one it
// opens on until the user sets a default of their own. The page script checker
// bundles these files too (pageScripts/checker).
const files = import.meta.glob('./*/views.json', {
  eager: true,
  import: 'default',
})

/** The list page's view types. Cards shows only where a views.json lists it. */
export const VIEW_TYPES = ['list', 'kanban', 'group_by', 'cards']
// what a doctype with no `views` offers; Kanban needs a field to split by (getAllowedViews)
const DEFAULT_VIEWS = ['list', 'group_by', 'kanban']

const VIEWS = Object.fromEntries(
  Object.entries(files).map(([path, views]) => [path.split('/')[1], views]),
)

/** How `doctype`'s pages show, from its views.json; {} without one. */
export function getDoctypeViews(doctype) {
  // the folder name, as data/script.js finds record.js
  const folder = (doctype || '').toLowerCase().replaceAll(' ', '_')
  return Object.hasOwn(VIEWS, folder) ? VIEWS[folder] : {}
}

/** Whether `doctype`'s record opens in a dialog over the page. */
export function isDialogRecord(doctype) {
  return getDoctypeViews(doctype).record === 'dialog'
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
