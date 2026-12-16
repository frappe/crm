// The installed apps that layer a doctype's page files, in order. It loads no file, so the checker bundle can use it.

/**
 * The apps whose `crm_pages` folder counts on this site, in installed order:
 * the boot's `page_apps.apps` (crm/www/crm.py), CRM alone without it. An app
 * on the bench that is not installed is left out.
 */
export function getPageApps(boot = globalThis.page_apps) {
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
export function getLayerApps(doctype, boot = globalThis.page_apps) {
  const apps = getPageApps(boot)
  const owner = boot?.owners?.[getDoctypeFolder(doctype)]
  if (!owner || !apps.includes(owner)) return apps
  return [owner, ...apps.filter((app) => app !== owner)]
}
