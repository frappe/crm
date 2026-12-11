import appFiles from 'virtual:app-pages'

// CRM's own folder, which its build always has; other apps' come from virtual:app-pages
const CRM_FILES = { 'commands.js': () => import('@pages/commands.js') }

/**
 * The apps whose `crm_pages` folder counts on this site, in installed order:
 * the boot's `page_apps.apps` (crm/www/crm.py), CRM alone without it. An app
 * on the bench that is not installed is left out.
 */
export function getPageApps(boot = window.page_apps) {
  return boot?.apps?.length ? boot.apps : ['crm']
}

/** The folder name of `doctype`'s page files, as `crm_lead` for CRM Lead. */
export function getDoctypeFolder(doctype) {
  return (doctype || '').toLowerCase().replaceAll(' ', '_')
}

/**
 * The apps whose page files layer `doctype`'s pages, in order: the app that
 * owns the doctype, then the others in installed order. The boot names the
 * owner (`page_apps.owners`) where more than one app has the doctype's folder.
 */
export function getLayerApps(doctype, boot = window.page_apps) {
  const apps = getPageApps(boot)
  const owner = boot?.owners?.[getDoctypeFolder(doctype)]
  if (!owner || !apps.includes(owner)) return apps
  return [owner, ...apps.filter((app) => app !== owner)]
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
