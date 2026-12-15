import appFiles from 'virtual:app-pages'
import { getPageApps } from './layers'

// CRM's own folder, which its build always has; other apps' come from virtual:app-pages
const CRM_PAGES = import.meta.glob(
  '../../../crm/crm_pages/doctypes/*/pages/*.js',
)
const CRM_FILES = {
  'commands.js': () => import('@pages/commands.js'),
  ...Object.fromEntries(
    Object.entries(CRM_PAGES).map(([path, loader]) => [
      path.slice(path.indexOf('doctypes/')),
      loader,
    ]),
  ),
}

/** The loader of an app's file, by its path in the app's `crm_pages` folder, or null. */
export function getAppFileLoader(app, file, files = appFiles) {
  const own = app === 'crm' ? CRM_FILES : files[app]
  return own?.[file] || null
}

/**
 * The installed apps' commands, `{ <app>: { <name>: { args, doc, views?, run } } }`,
 * in installed order. An app with no `commands.js` has none; one whose file
 * fails to load is reported and left out, so the others still work.
 */
export async function loadCommands({
  boot = window.page_apps,
  files = appFiles,
  report = console.error,
} = {}) {
  const groups = await Promise.all(
    getPageApps(boot).map(async (app) => {
      const loader = getAppFileLoader(app, 'commands.js', files)
      if (!loader) return null
      try {
        return [app, (await loader()).default || {}]
      } catch (error) {
        report(`CRM: could not load the ${app} app's commands.js`, error)
        return null
      }
    }),
  )
  return Object.fromEntries(groups.filter(Boolean))
}

let loadingCommands = null

/** `loadCommands` once per session. */
export function getCommands() {
  loadingCommands ||= loadCommands()
  return loadingCommands
}
