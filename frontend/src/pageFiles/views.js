import { views as appViews } from 'virtual:app-pages'
import { getDoctypeFolder, getLayerApps } from './layers'

// views.json beside a doctype's record.js and list.js says how its pages show in
// CRM: `"record": "dialog"` opens its records in a dialog over the page;
// `"views"` lists the list page's view types and `"default_view"` the one it
// opens on until the user sets a default of their own; `"tabs"` names the tabs
// its record.js adds to the record page, each with `when` it shows, which a
// page script may hide, relabel, re-icon and order as it does a built-in tab;
// `"panelSections"` names the side panel sections it adds, each with `when`
// it shows, for get_script_context; `"goTo"` is the letter G then that letter
// opens its list with, from a sidebar row for the doctype (one letter A to Z).
// The page script checker bundles CRM's files too (pageScripts/checker).
// Other apps' files layer on, in record.js's order (mergeViews).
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

// views.json keys whose items are named: a later layer adds names and replaces a name it repeats
const NAMED_KEYS = ['tabs', 'panelSections']

/**
 * One views.json from layers, earliest first: a later layer's key replaces
 * the earlier one, but `tabs` and `panelSections` merge by name.
 * crm/page_scripts/apps.py merge_views does the same.
 */
export function mergeViews(layers) {
  return layers.reduce((merged, layer) => {
    const next = { ...merged, ...layer }
    for (const key of NAMED_KEYS) {
      if (isNamed(merged[key]) && isNamed(layer[key]))
        next[key] = { ...merged[key], ...layer[key] }
    }
    return next
  }, {})
}

function isNamed(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

/**
 * How `doctype`'s pages show: the views.json of each installed app with a
 * folder for it, in layer order (getLayerApps), merged; {} without one.
 */
export function getDoctypeViews(doctype, boot = globalThis.page_apps) {
  const folder = getDoctypeFolder(doctype)
  const layers = getLayerApps(doctype, boot)
    .map((app) => (app === 'crm' ? VIEWS : appViews[app] || {}))
    .filter((views) => Object.hasOwn(views, folder))
    .map((views) => views[folder])
  return mergeViews(layers)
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
 * know, a `default_view` that is not in its `views`, or a `goTo` that is not
 * one letter.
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
  if (views.goTo !== undefined && !/^[a-z]$/i.test(views.goTo)) {
    report('goTo', '"goTo" must be one letter, A to Z, such as "P"')
  }
  return problems
}
