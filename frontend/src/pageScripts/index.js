import { buildControllers } from './core/controller'
import { createDescription } from './core/describe'
import { createPage } from './core/page'
import {
  compilePageScript,
  isPageScriptModule,
  isPageScriptSource,
} from './core/source'
import { isPlainObject, validateDefinition } from './core/validate'
import { createRecordHost } from './host'
import { toStores } from './items'
import { addStoreLayer } from './merge'
import { reporterFor } from './problems'
import { getPageSchema } from './schema'
import { getDoctypeFields, getDynamicNames } from './meta'
import { computed, effectScope } from 'vue'

export { isPageScriptModule, isPageScriptSource }

/**
 * Page scripts of a record, as controllers for the class runtime's list.
 * `scripts` are `{ name, definition }` (a bundled module's default export) or
 * `{ name, source }` (a CRM Form Script row). Each script is checked against
 * the schema, its handlers become controllers, and its describe part writes
 * the record's stores while the session lasts. A script that fails to compile
 * is reported and skipped.
 */
export async function setupPageScripts(doctype, view, context, scripts) {
  if (!scripts.length) return []
  const report = reporterFor(doctype)
  if (view !== 'Form') {
    for (const { name } of scripts) {
      reporterFor(name)({
        path: '',
        code: 'not_on_page',
        message: `${view} page scripts are not supported yet; the script was skipped`,
      })
    }
    return []
  }
  const schema = getPageSchema(doctype, view)
  const fields = await getDoctypeFields(doctype).catch((error) => {
    report({
      path: '',
      code: 'handler_failed',
      message: `could not read the fields of ${doctype}`,
      error,
    })
    return null
  })
  const loaded = scripts
    .map((script) => ({ script, definition: getDefinition(script) }))
    .filter(({ definition }) => definition)
  const definitions = loaded.map(({ definition }) => definition)
  const knownNames = await getKnownNames(
    schema,
    doctype,
    fields,
    definitions,
    report,
  )
  const host = createRecordHost(
    doctype,
    context,
    fields?.childDoctypes || {},
    report,
  )
  const controllers = []
  for (const { script, definition } of loaded) {
    controllers.push(
      ...setupPageScript({
        doctype,
        schema,
        host,
        context,
        knownNames,
        childClasses: fields?.childClasses || {},
        script,
        definition,
      }),
    )
  }
  return controllers
}

function setupPageScript({
  doctype,
  schema,
  host,
  context,
  knownNames,
  childClasses,
  script,
  definition,
}) {
  const report = reporterFor(script.name)
  const page = createPage(host, schema, report)
  validateDefinition(definition, schema, {
    report,
    doctype,
    knownNames,
  })
  const controllers = buildControllers(withClearedErrors(definition, host), {
    className: doctype.replace(/\s+/g, ''),
    childClasses,
    page,
    report,
    onSaveStopped: (error) => error?.message && host.toast.error(error.message),
  })
  effectScope(true).run(() => {
    const description = createDescription(definition, schema, page, report)
    addStoreLayer(
      context,
      computed(() =>
        toStores(description.value, { schema, page, report, doctype }),
      ),
    )
  })
  return controllers
}

const NOT_LOADED = Symbol('not loaded')

// a default export that is not an object is reported and skipped, so it cannot
// break the other page scripts of the record
function getDefinition(script) {
  const definition = loadDefinition(script)
  if (definition === NOT_LOADED) return null
  if (isPlainObject(definition)) return definition
  reporterFor(script.name)({
    path: '',
    code: 'wrong_shape',
    message: 'The default export must be an object; the script was skipped',
  })
  return null
}

function loadDefinition({ name, source, definition }) {
  if (definition !== undefined) return definition
  try {
    return compilePageScript(source, { __: globalThis.__ })
  } catch (error) {
    const code = error instanceof SyntaxError ? 'syntax' : 'handler_failed'
    reporterFor(name)({
      path: '',
      code,
      message: `could not load: ${error.message}`,
      error,
    })
    return NOT_LOADED
  }
}

// a field's earlier error goes before each save
function withClearedErrors(definition, host) {
  if (typeof definition.beforeSave !== 'function') return definition
  return {
    ...definition,
    beforeSave: (page) => {
      host.clearErrors()
      return definition.beforeSave(page)
    },
  }
}

// names the site gives a key: the fields, and the Side Panel sections when a
// script names a section the schema does not list
async function getKnownNames(schema, doctype, fields, definitions, report) {
  const knownNames = fields ? { fields: fields.names } : {}
  if (!namesUnlistedSection(schema, definitions)) return knownNames
  try {
    const sections = await getDynamicNames(schema, 'panelSections', doctype)
    if (sections) knownNames.panelSections = sections
  } catch (error) {
    report({
      path: 'panelSections',
      code: 'handler_failed',
      message: 'could not read the Side Panel sections',
      error,
    })
  }
  return knownNames
}

function namesUnlistedSection(schema, definitions) {
  if (!schema.hasDynamicNames('panelSections')) return false
  const builtin = schema.getBuiltinNames('panelSections')
  return definitions.some((definition) =>
    Object.entries(definition.panelSections || {}).some(
      ([name, item]) =>
        !builtin.includes(name) && !schema.canAdd('section', item || {}),
    ),
  )
}
