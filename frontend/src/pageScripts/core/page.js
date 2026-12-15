import { reactive } from 'vue'

// names Vue, promises and JSON look up on any object they are handed
const IGNORED = new Set([
  'then',
  'toJSON',
  'constructor',
  'valueOf',
  'toString',
])

/**
 * The `page` a script reads and acts through. `host` holds the page's reads
 * (`doc`, `isNew`, ... as functions) and its commands; a command the host
 * leaves `null` has no meaning on this page, such as `tabs.activate` in Quick
 * Entry: it is skipped and reported, as is another view's read or command
 * (`doc` on a list). A name the schema does not list is reported as an
 * unknown command, and does nothing. `host.commands` holds the installed
 * apps' commands, by app: `page.<app>.<command>(args)` runs one with one
 * object of named arguments.
 */
export function createPage(host, schema, report) {
  const state = reactive({})
  const reads = new Set(schema.pageSpec.reads)
  const groups = schema.commandGroups
  const commands = new Set(schema.pageSpec.commands)
  const apps = host.commands || {}

  const target = {}
  const page = new Proxy(target, {
    get(_, name) {
      if (typeof name === 'symbol' || isIgnored(name)) return undefined
      if (name === 'state') return state
      if (reads.has(name)) return host[name]?.()
      if (groups[name]) return getGroup(host[name], name, groups[name], report)
      if (Object.hasOwn(apps, name))
        return getAppGroup(apps[name], name, {
          page,
          view: schema.view,
          report,
        })
      if (commands.has(name))
        return getCommand(host[name], `page.${name}`, report)
      // another view's read or command does nothing here, as a null host command
      const other = schema.getOtherViewName(name)
      if (other === 'read') return notOnPage(`page.${name}`, report)
      if (other && schema.json.page.groups[name])
        return getGroup({}, name, schema.json.page.groups[name], report)
      if (other) return getCommand(null, `page.${name}`, report)
      report({
        path: `page.${name}`,
        code: 'unknown_command',
        message: `Unknown page command '${name}'`,
        known: [...schema.commands, ...Object.keys(apps)],
      })
      return unknownCommand
    },
    set(_, name) {
      report({
        path: `page.${String(name)}`,
        code: 'unknown_command',
        message: `'page.${String(name)}' cannot be set; keep data in page.state`,
      })
      return true
    },
  })
  return page
}

// `page.<app>`: the app's commands from its commands.js; one of another view does nothing
function getAppGroup(commands, app, { page, view, report }) {
  return new Proxy(
    {},
    {
      get(_, name) {
        if (typeof name === 'symbol' || isIgnored(name)) return undefined
        const path = `page.${app}.${name}`
        const command = Object.hasOwn(commands, name) ? commands[name] : null
        if (!command) {
          report({
            path,
            code: 'unknown_command',
            message: `Unknown page command '${app}.${name}'`,
            known: Object.keys(commands).map((other) => `${app}.${other}`),
          })
          return noop
        }
        if (command.views && !command.views.includes(view))
          return () => notOnPage(path, report)
        return (args = {}) => command.run(page, args)
      },
    },
  )
}

function getGroup(commands, group, names, report) {
  return new Proxy(
    {},
    {
      get(_, name) {
        if (typeof name === 'symbol' || isIgnored(name)) return undefined
        const path = `page.${group}.${name}`
        if (names.includes(name))
          return getCommand(commands?.[name], path, report)
        report({
          path,
          code: 'unknown_command',
          message: `Unknown page command '${group}.${name}'`,
          known: names.map((n) => `${group}.${n}`),
        })
        return noop
      },
    },
  )
}

function getCommand(command, path, report) {
  if (typeof command === 'function') return command
  return () => notOnPage(path, report)
}

function notOnPage(path, report) {
  report({
    path,
    code: 'not_on_page',
    message: `'${path}' does nothing here, so it was skipped`,
  })
}

function isIgnored(name) {
  return IGNORED.has(name) || name.startsWith('__v_')
}

function noop() {}

// an unknown `page.<name>`, such as an app the site does not have: calls and
// `page.<name>.<command>()` do nothing, so the rest of the handler runs
const unknownCommand = new Proxy(noop, {
  get: (target, name) =>
    typeof name === 'symbol' || isIgnored(name) ? undefined : noop,
})
