// views.json beside a doctype's record.js and list.js says how its pages show in
// CRM: `"record": "dialog"` opens its records in a dialog over the page. The page
// script checker bundles these files too (pageScripts/checker).
const files = import.meta.glob('./*/views.json', {
  eager: true,
  import: 'default',
})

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
