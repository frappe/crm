import { parse } from 'acorn'
import { AccessChecker } from './access'
import { Definition, toOutline } from './definition'
import { checkStoredSettings, getValueFunctions } from './values'
import { PageSchema } from '../core/schema'
import { validateDefinition } from '../core/validate'

// the runtime's own compile step (compilePageScript in ../core/source.js)
const EXPORT_DEFAULT = /^[ \t]*export\s+default\b/m
const RESULT = '__pageScript__'

/**
 * Reads one JSON request on stdin and writes the result on stdout. It parses
 * scripts and never runs them.
 * `{ mode: 'check', source, schema, doctype, view, page, knownNames, docFields, tables }`
 * gives `{ problems, definition, methods }`; `{ mode: 'outline', sources }` gives
 * the classes and functions of old-format scripts.
 */
async function main() {
  const request = JSON.parse(await readStdin())
  const result =
    request.mode === 'outline'
      ? request.sources.map(outlineOldScript)
      : checkScript(request)
  process.stdout.write(JSON.stringify(result))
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
  const definition = new Definition(program)
  const value = definition.build(exported)
  const reportAtPath = (problem) =>
    report({ ...problem, line: definition.getLine(problem.path) })
  validateDefinition(value, schema, {
    doctype: request.doctype,
    knownNames: request.knownNames,
    isUnknown: Definition.isUnknown,
    report: reportAtPath,
  })
  checkStoredSettings(value, request.knownNames.fields, reportAtPath)
  const access = new AccessChecker({
    schema: request.schema,
    doctype: request.doctype,
    docFields: request.docFields,
    tables: request.tables,
    tabs: getTabs(schema, value),
    pageFunctions: new Set(definition.functions.values()),
    valueFunctions: getValueFunctions(value, schema, definition.functions),
    report,
  })
  const methods = [...definition.methods, ...access.check(program)]
  return { problems: unique(problems), definition: toOutline(value), methods }
}

// the tabs a script may activate: the page's, less those on a phone only, and the script's own
function getTabs(schema, value) {
  const when = schema.getKeyOnPage('tabs')?.builtinWhen || {}
  const builtin = schema.getBuiltinNames('tabs')
  const phoneOnly = builtin.filter((name) => when[name] === 'phone only')
  const added =
    value?.tabs && typeof value.tabs === 'object' ? Object.keys(value.tabs) : []
  const desktop = [
    ...new Set([
      ...builtin.filter((name) => !phoneOnly.includes(name)),
      ...added,
    ]),
  ]
  return { desktop, phoneOnly }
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
