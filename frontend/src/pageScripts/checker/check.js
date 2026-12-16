import { parse } from 'acorn'
import { AccessChecker } from './access'
import { Definition, toOutline } from './definition'
import {
  checkAppOnly,
  checkStoredSettings,
  getFunctionParams,
  getValueFunctions,
} from './values'
import { PageSchema } from '../core/schema'
import { isPlainObject, validateDefinition } from '../core/validate'
import {
  getAppTabs,
  getDoctypeViews,
  getViewsProblems,
  isDialogRecord,
} from '../../pageFiles/views'
import { checkCardKeys } from '../cardRules'
import { checkShortcutKeys } from '../shortcutRules'

// the runtime's own compile step (compilePageScript in ../core/source.js)
const EXPORT_DEFAULT = /^[ \t]*export\s+default\b/m
const RESULT = '__pageScript__'

/**
 * Reads one JSON request on stdin and writes the result on stdout. It parses
 * scripts and never runs them.
 * `{ mode: 'check', source, schema, doctype, view, page, knownNames, docFields, tables }`
 * gives `{ problems, definition, methods, appTabs }`, where `appTabs` are the
 * tabs the doctype's record.js adds, which the script may patch as built-in
 * tabs. A List or Kanban request also
 * has `rowFields`, the fields every row loads, and `fetchSources`, the other
 * List page scripts, whose `fetch` the rows load too. `{ mode: 'outline', sources }` gives
 * the classes and functions of old-format scripts. `{ mode: 'views', doctype, views?, pages? }` gives
 * `views`, or else the doctype's views.json in the bundle ({} without one), with
 * `problems`, what it gets wrong. `pages` holds, by page key, the page files of
 * the app that sets it (PageApps.get_page_files): a page with no file is wrong.
 * `{ mode: 'appItems', source }` gives the names of the tabs, panel sections,
 * quick actions and header actions a CRM record.js adds, by key, so a site
 * script may hide or order them. `{ mode: 'appActions', source }` gives the
 * header actions and List `create` of a CRM record.js or list.js (getAppActions).
 * `{ mode: 'commands', source }` gives the
 * declarations of an app's commands.js, `{ <name>: { args, doc, views? } }`.
 * A check request may have `commands`, the installed apps' declarations by
 * app, `otherApps`, the bench's apps that are not installed, and `views`,
 * the doctype's views.json merged from the installed apps' layers.
 * A Cards request also has `fieldTypes`, each row field's type.
 */
async function main() {
  const request = JSON.parse(await readStdin())
  process.stdout.write(JSON.stringify(answer(request)))
}

function answer(request) {
  if (request.mode === 'outline') return request.sources.map(outlineOldScript)
  if (request.mode === 'views') {
    const views = request.views || getDoctypeViews(request.doctype)
    return { ...views, problems: getViewsProblems(views, request.pages) }
  }
  if (request.mode === 'appItems') return getAppItemNames(request.source)
  if (request.mode === 'appActions') return getAppActions(request.source)
  if (request.mode === 'commands') return getCommandDeclarations(request.source)
  return checkScript(request)
}

/**
 * What a site script needs to know of each action a CRM record.js or list.js
 * gives (`header` items, List `create`): its `form` as written, `calls`,
 * the run path, 'a function' or 'a component', and its `dialogSize` when set.
 */
function getAppActions(source) {
  const value = buildModuleExport(source) || {}
  const header = isPlainObject(value.header) ? value.header : {}
  const actions = Object.fromEntries(
    Object.entries(header).map(([name, item]) => [name, describeAction(item)]),
  )
  const rowActions = isPlainObject(value.rowActions)
    ? Object.fromEntries(
        Object.entries(value.rowActions).map(([name, item]) => [
          name,
          describeAction(item),
        ]),
      )
    : {}
  const create = value.create && describeAction(value.create)
  return { header: actions, rowActions, ...(create ? { create } : {}) }
}

function describeAction(item) {
  if (typeof item === 'function') return { calls: 'a function' }
  if (!isPlainObject(item)) return {}
  if (item.component) return { calls: 'a component' }
  const calls =
    typeof item.run === 'string' ? item.run : item.run && 'a function'
  const form = isPlainObject(item.form) ? toOutline(item.form) : undefined
  const dialogSize =
    typeof item.dialogSize === 'string' ? item.dialogSize : undefined
  return withoutEmpty({ form, calls, dialogSize })
}

const APP_ITEM_KEYS = [
  'tabs',
  'panelSections',
  'quickActions',
  'header',
  'rowActions',
]

function getAppItemNames(source) {
  const value = buildModuleExport(source)
  if (!value) return {}
  const names = APP_ITEM_KEYS.filter((key) => isPlainObject(value[key])).map(
    (key) => [key, Object.keys(value[key])],
  )
  return Object.fromEntries(names)
}

// what a commands.js declares of each command: args, doc and views, when written as literals
function getCommandDeclarations(source) {
  const value = buildModuleExport(source) || {}
  const declarations = Object.entries(value)
    .filter(([, command]) => isPlainObject(command))
    .map(([name, { args, doc, views }]) => [
      name,
      {
        args: typeof args === 'string' ? args : '(args)',
        doc: typeof doc === 'string' ? doc : '',
        ...(Array.isArray(views) ? { views } : {}),
      },
    ])
  return Object.fromEntries(declarations)
}

// the default export of a module (an app's own file), built without running it
function buildModuleExport(source) {
  const program = parse(source, {
    ecmaVersion: 'latest',
    sourceType: 'module',
    locations: true,
  })
  const exported = program.body.find(
    (statement) => statement.type === 'ExportDefaultDeclaration',
  )?.declaration
  if (exported?.type !== 'ObjectExpression') return null
  return new Definition(program).build(exported)
}

// a record that opens in a dialog draws its tabs and side panel on its full page only
const FULL_PAGE_KEYS = ['panelSections', 'tabs']

function checkDialogKeys(value, request, report) {
  const isDialog = request.views
    ? request.views.record === 'dialog'
    : isDialogRecord(request.doctype)
  if (request.view !== 'Form' || !isDialog) return
  for (const key of FULL_PAGE_KEYS.filter((key) => key in value)) {
    const message = `${request.doctype} opens in a dialog: ${key} show only on its full page`
    report({ path: key, code: 'full_page_only', message })
  }
}

// a column's map by value, such as icon: { High: 'crm-priority-high' }
const MAP_PROPERTIES = ['badge', 'icon', 'tooltip']

/** Warn about a column map's key that is not an option of its Select field. */
function checkOptionMaps(value, selectOptions = {}, report) {
  const columns = value?.columns
  if (!columns || typeof columns !== 'object') return
  for (const [fieldname, options] of Object.entries(selectOptions)) {
    const column = columns[fieldname]
    for (const property of MAP_PROPERTIES) {
      const map = column?.[property]
      if (!map || typeof map !== 'object' || Array.isArray(map)) continue
      for (const key of Object.keys(map).filter((k) => !options.includes(k))) {
        const message = `"${key}" is not an option of ${fieldname}: ${options.join(', ')}`
        report({
          path: `columns.${fieldname}.${property}.${key}`,
          code: 'unknown_option',
          message,
        })
      }
    }
  }
}

function checkScript(request) {
  const problems = []
  const report = (problem) => problems.push(withoutEmpty(problem))
  const program = parseLikeRuntime(request.source, report)
  const exported = program && findExport(program)
  if (!program && problems.length)
    return { problems, definition: null, methods: [] }
  if (!exported) {
    const message =
      'The default export must be an object literal: export default { ... }'
    report({ path: '', code: 'no_default_export', message })
    return { problems, definition: null, methods: [] }
  }
  const schema = new PageSchema(request.schema, {
    view: request.view,
    page: request.page,
  })
  const appTabs =
    request.view === 'Form'
      ? Object.keys(
          request.views
            ? request.views.tabs || {}
            : getAppTabs(request.doctype),
        )
      : []
  const definition = new Definition(program)
  const value = definition.build(exported)
  const reportAtPath = (problem) =>
    report({ ...problem, line: definition.getLine(problem.path) })
  validateDefinition(value, schema, {
    doctype: request.doctype,
    knownNames: request.knownNames,
    addedNames: { tabs: appTabs },
    isUnknown: Definition.isUnknown,
    report: reportAtPath,
  })
  definition.dynamicMethods.forEach(report)
  checkStoredSettings(value, request.knownNames.fields, reportAtPath)
  checkAppOnly(value, schema, reportAtPath)
  checkDialogKeys(value, request, reportAtPath)
  checkOptionMaps(value, request.selectOptions, reportAtPath)
  checkShortcutKeys(value, reportAtPath)
  if (request.view === 'Cards')
    checkCardKeys(value, request.fieldTypes, reportAtPath)
  const access = new AccessChecker({
    schema,
    doctype: request.doctype,
    docFields: request.docFields,
    tables: request.tables,
    tabs: getTabs(schema, value, appTabs),
    functionParams: getFunctionParams(value, schema, definition.functions),
    valueFunctions: getValueFunctions(value, schema, definition.functions),
    rowFields: getRowFields(request, value),
    listFields: request.knownNames.fields,
    commands: request.commands,
    otherApps: request.otherApps,
    report,
  })
  const methods = [
    ...definition.methods.map((method) => withRunSends(method, schema)),
    ...access.check(program),
  ]
  return {
    problems: unique(problems),
    definition: toOutline(value),
    methods,
    appTabs,
  }
}

// the tabs a script may activate: the page's and its app's, less those on a
// phone only, and the script's own
function getTabs(schema, value, appTabs) {
  const when = schema.getKeyOnPage('tabs')?.builtinWhen || {}
  const builtin = schema.getBuiltinNames('tabs')
  const phoneOnly = builtin.filter((name) => when[name] === 'phone only')
  const added =
    value?.tabs && typeof value.tabs === 'object' ? Object.keys(value.tabs) : []
  const desktop = [
    ...new Set([
      ...builtin.filter((name) => !phoneOnly.includes(name)),
      ...appTabs,
      ...added,
    ]),
  ]
  return { desktop, phoneOnly }
}

// a run path on a list gets what its key sends, such as {doctype, names} for a bulk action
function withRunSends(method, schema) {
  const sends = schema.getKey(method.path.split('.')[0])?.runSends
  if (!sends || !method.arguments) return method
  return { ...method, arguments: { ...method.arguments, engine: sends } }
}

// what a row has: the list's default fields and every List script's literal
// `fetch`; null (no row check) when a fetch is not a literal list of names
function getRowFields(request, value) {
  if (!request.rowFields) return null
  const others = (request.fetchSources || []).map((source) => {
    const program = parseLikeRuntime(source, () => {})
    const exported = program && findExport(program)
    return exported ? getFetch(new Definition(program).build(exported)) : []
  })
  const fetches = [getFetch(value), ...others]
  if (fetches.includes(null)) return null
  const cardFields = request.view === 'Cards' ? getCardFieldnames(value) : []
  return [...request.rowFields, ...cardFields, ...fetches.flat()]
}

// the fields a card loads because cards.js names them
function getCardFieldnames(definition) {
  const { title, subtitle, body, footer } = definition || {}
  return [
    title,
    subtitle,
    body,
    ...(Array.isArray(footer) ? footer : []),
  ].filter((name) => typeof name === 'string')
}

function getFetch(definition) {
  const fetch = definition?.fetch
  if (fetch === undefined) return []
  const isNames =
    Array.isArray(fetch) && fetch.every((name) => typeof name === 'string')
  return isNames ? fetch : null
}

// as the runtime compiles it: a function body whose `export default` is a local
function parseLikeRuntime(source, report) {
  if (!EXPORT_DEFAULT.test(source)) return null
  const body = source.replace(EXPORT_DEFAULT, `const ${RESULT} =`)
  try {
    return parse(body, {
      ecmaVersion: 'latest',
      sourceType: 'script',
      locations: true,
      allowReturnOutsideFunction: true,
    })
  } catch (error) {
    report({
      path: '',
      code: 'syntax',
      message: error.message,
      line: error.loc?.line,
    })
    return null
  }
}

function findExport(program) {
  for (const statement of program.body) {
    if (statement.type !== 'VariableDeclaration') continue
    const declarator = statement.declarations.find(
      (d) => d.id.type === 'Identifier' && d.id.name === RESULT,
    )
    if (declarator)
      return declarator.init?.type === 'ObjectExpression'
        ? declarator.init
        : null
  }
  return null
}

/** The classes and their methods, and the top-level functions, of an old-format script. */
function outlineOldScript(source) {
  try {
    const program = parse(source, {
      ecmaVersion: 'latest',
      sourceType: 'script',
      allowReturnOutsideFunction: true,
    })
    const classes = []
    const functions = []
    for (const statement of program.body) {
      if (statement.type === 'ClassDeclaration' && statement.id) {
        const methods = statement.body.body.filter(
          (m) => m.type === 'MethodDefinition' && m.key.name,
        )
        classes.push({
          name: statement.id.name,
          methods: methods.map((m) => m.key.name),
        })
      }
      if (statement.type === 'FunctionDeclaration' && statement.id)
        functions.push(statement.id.name)
    }
    return { classes, functions }
  } catch {
    return null
  }
}

function unique(problems) {
  const seen = new Set()
  return problems.filter((problem) => {
    const key = [problem.path, problem.code, problem.message].join('\u0000')
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

function withoutEmpty(object) {
  return Object.fromEntries(
    Object.entries(object).filter(
      ([, value]) => value !== undefined && value !== null,
    ),
  )
}

async function readStdin() {
  let text = ''
  for await (const chunk of process.stdin) text += chunk
  return text
}

await main()
