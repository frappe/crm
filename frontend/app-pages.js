import fs from 'fs'
import path from 'path'

// the bench's apps folder: CRM's checkout is apps/crm
const APPS_FOLDER = path.resolve(import.meta.dirname, '../..')
const VIRTUAL_ID = 'virtual:app-pages'
const RESOLVED_ID = '\0' + VIRTUAL_ID
// the page files another app's folder may layer on a doctype
const LAYER_FILES = ['record', 'list']
const EXTENSIONS = ['.js', '.ts']

/**
 * The `crm_pages` folder of each other app in the bench, `{ app, folder }`,
 * by app name. An app counts when `apps/<app>/<app>/crm_pages` is a folder:
 * a checkout outside a bench finds none. CRM's own folder is read by its
 * globs (`@pages`), so it is left out.
 */
export function getAppPageFolders(appsFolder = APPS_FOLDER) {
  if (!fs.existsSync(appsFolder)) return []
  return fs
    .readdirSync(appsFolder)
    .filter((app) => app !== 'crm')
    .sort()
    .map((app) => ({
      app,
      folder: path.join(appsFolder, app, app, 'crm_pages'),
    }))
    .filter(({ folder }) => isFolder(folder))
}

/**
 * The files of one app's `crm_pages` folder that CRM loads, by their path in
 * the folder: `commands.js`, and each doctype's `record`, `list` (`.js` or
 * `.ts`), `views.json` and page files (`pages/<name>.js`, pageFiles/pages.js).
 */
export function getAppPageFiles(folder) {
  const files = ['commands.js', 'commands.ts'].filter((name) =>
    fs.existsSync(path.join(folder, name)),
  )
  const doctypes = path.join(folder, 'doctypes')
  if (!isFolder(doctypes)) return files
  for (const doctype of fs.readdirSync(doctypes).sort()) {
    if (!isFolder(path.join(doctypes, doctype))) continue
    const names = [
      ...LAYER_FILES.flatMap((name) => EXTENSIONS.map((ext) => name + ext)),
      'views.json',
    ]
    for (const name of names) {
      if (fs.existsSync(path.join(doctypes, doctype, name)))
        files.push(`doctypes/${doctype}/${name}`)
    }
    files.push(...getPageFiles(path.join(doctypes, doctype), doctype))
  }
  return files
}

// a doctype folder's page files, `doctypes/<folder>/pages/<name>.js`
function getPageFiles(folder, doctype) {
  const pages = path.join(folder, 'pages')
  if (!isFolder(pages)) return []
  return fs
    .readdirSync(pages)
    .filter((name) => name.endsWith('.js'))
    .sort()
    .map((name) => `doctypes/${doctype}/pages/${name}`)
}

/**
 * The module `virtual:app-pages`: its default export holds each other app's
 * `commands` and page files, by app, then by path in its folder, as
 * `() => import(file)`; `views` holds each app's `views.json` files, by app,
 * then by doctype folder, imported at once as CRM's own are. An app added to
 * the bench after CRM was built is absent until CRM is built again.
 */
export function writeAppPagesModule(folders = getAppPageFolders()) {
  const imports = []
  const loaders = []
  const views = []
  for (const { app, folder } of folders) {
    const files = getAppPageFiles(folder)
    const target = (file) => JSON.stringify(path.join(folder, file))
    const entries = files
      .filter((file) => !file.endsWith('.json'))
      .map((file) => `${JSON.stringify(file)}: () => import(${target(file)})`)
    const jsons = files
      .filter((file) => file.endsWith('views.json'))
      .map((file) => {
        const name = `views${imports.length}`
        imports.push(`import ${name} from ${target(file)}`)
        return `${JSON.stringify(file.split('/').at(-2))}: ${name}`
      })
    loaders.push(`${JSON.stringify(app)}: { ${entries.join(', ')} }`)
    views.push(`${JSON.stringify(app)}: { ${jsons.join(', ')} }`)
  }
  return [
    ...imports,
    `export const views = { ${views.join(', ')} }`,
    `export default { ${loaders.join(', ')} }`,
    '',
  ].join('\n')
}

/**
 * Collects other bench apps' `crm_pages` folders into CRM's build. Their
 * files import `vue`, `frappe-ui` and `@/…` from CRM, as CRM's own page files
 * do (`resolve.dedupe` and the `@` alias): the other app has no node_modules.
 * `appPages([])` gives the module with no app, as the checker bundle has.
 */
export function appPages(folders = getAppPageFolders()) {
  return {
    name: 'crm-app-pages',
    resolveId: (id) => (id === VIRTUAL_ID ? RESOLVED_ID : null),
    load: (id) => (id === RESOLVED_ID ? writeAppPagesModule(folders) : null),
    configureServer(server) {
      // a page file added or removed in another app's folder changes the module
      for (const { folder } of folders) server.watcher.add(folder)
      const refresh = (file) => {
        if (!folders.some(({ folder }) => file.startsWith(folder))) return
        const module = server.moduleGraph.getModuleById(RESOLVED_ID)
        if (module) server.moduleGraph.invalidateModule(module)
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', refresh)
      server.watcher.on('unlink', refresh)
    },
  }
}

function isFolder(folder) {
  return fs.existsSync(folder) && fs.statSync(folder).isDirectory()
}
