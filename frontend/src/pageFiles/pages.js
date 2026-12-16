import { defineAsyncComponent, markRaw, reactive } from 'vue'
import { STANDARD_PAGE_QUERY } from '@/utils/doctypeRoutes'
import { getAppFileLoader } from './apps'
import { getDoctypeFolder } from './layers'
import { DIALOG_PAGE, getViewLayers, mergeViews } from './views'

// A doctype's views.json may name a page file of the same app for `record`,
// `list` or `body` (with `"record": "dialog"`): `pages/<name>.js`, one line,
// `export default { component: () => import('./MyPage.vue'), title? }`. The
// page then replaces the record page, the list page or the form in the record
// dialog. `?standard=1` on the address draws the standard page.

// loaders whose page file or component failed: their doctype's standard page draws
const failed = reactive(new Set())
// one component per loader, so a render never remounts the page
const components = new Map()
const titles = reactive(new Map())
// problems already logged, by their text, so each logs once
const reported = new Set()

/**
 * The page that replaces `doctype`'s `key` page, `{ app, page, component,
 * title }`, or null for the standard page: none is declared, `record` is
 * "dialog", `body` has no `"record": "dialog"`, the page file is missing or it
 * failed to load. When more than one app sets the key, the last layer wins
 * (getViewLayers' order). `title` is the page file's, once it loaded.
 */
export function getReplacement(doctype, key, { boot, views, files } = {}) {
  const allLayers = getViewLayers(doctype, boot, views)
  const layers = allLayers.filter(({ views }) => Object.hasOwn(views, key))
  if (!layers.length) return null
  const { app, views: winner } = layers.at(-1)
  const page = winner[key]
  reportClash(doctype, key, layers)
  if (key === 'record' && page === DIALOG_PAGE) return null
  if (key === 'body' && !isDialogBody(doctype, app, allLayers)) return null
  const file = `doctypes/${getDoctypeFolder(doctype)}/pages/${page}.js`
  const loader = getAppFileLoader(app, file, files)
  if (!loader) {
    report(
      `CRM: the ${app} app's views.json sets "${key}": "${page}" for ${doctype}, but it has no ${file}. The standard page shows.`,
    )
    return null
  }
  if (failed.has(loader)) return null
  return {
    app,
    page,
    component: getPageComponent(loader, `${app}/${file}`),
    title: titles.get(loader) || null,
  }
}

/** Whether `route` asks for the standard page, with `?standard=1`. */
export function isStandardRoute(route) {
  return route?.query?.[STANDARD_PAGE_QUERY] === '1'
}

/** The component of a page file's loader: nothing while its code loads. */
export function getPageComponent(loader, path) {
  if (!components.has(loader)) {
    const component = defineAsyncComponent(() => loadPage(loader, path))
    components.set(loader, markRaw(component))
  }
  return components.get(loader)
}

async function loadPage(loader, path) {
  try {
    const file = (await loader()).default
    if (file?.title) titles.set(loader, file.title)
    const module = await file.component()
    return module.default || module
  } catch (error) {
    report(
      `CRM: could not load the page ${path}. The standard page shows.`,
      error,
    )
    failed.add(loader)
    return markRaw({ render: () => null })
  }
}

function isDialogBody(doctype, app, layers) {
  const merged = mergeViews(layers.map(({ views }) => views))
  if (merged.record === DIALOG_PAGE) return true
  report(
    `CRM: the ${app} app's views.json sets "body" for ${doctype}, whose records do not open in a dialog ("record": "dialog"). The standard form shows.`,
  )
  return false
}

// apps that name different pages for one key: the last layer wins
function reportClash(doctype, key, layers) {
  const pages = new Set(layers.map(({ views }) => views[key]))
  if (pages.size < 2) return
  const winner = layers.at(-1)
  const ignored = layers.slice(0, -1).map(({ app }) => app)
  report(
    `CRM: more than one app sets "${key}" in ${doctype}'s views.json. The ${winner.app} app's "${winner.views[key]}" shows; ignored: ${ignored.join(', ')}.`,
  )
}

function report(message, error) {
  if (reported.has(message)) return
  reported.add(message)
  if (error) console.error(message, error)
  else console.error(message)
}
