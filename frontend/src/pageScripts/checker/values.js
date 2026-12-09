import { isPlainObject } from '../core/validate'

const STORED_SETTINGS = ['reqd', 'hidden', 'read_only']

/**
 * The functions that give an item property its value, such as `hidden` or
 * `label`, keyed by syntax node, with the property's path. Handlers (`run`,
 * `onChange`) and `render` are not value functions.
 */
export function getValueFunctions(value, schema, functions) {
  const found = new Map()
  if (!isPlainObject(value)) return found
  for (const [key, items] of Object.entries(value)) {
    const kind = schema.getKey(key)?.kind
    if (kind)
      collectValueFunctions(items, kind, key, { schema, functions, found })
  }
  return found
}

function collectValueFunctions(items, kindName, path, context) {
  if (!isPlainObject(items)) return
  for (const [name, item] of Object.entries(items)) {
    if (!isPlainObject(item)) continue
    for (const [property, value] of Object.entries(item)) {
      const spec = context.schema.getProperty(kindName, property)
      const propertyPath = `${path}.${name}.${property}`
      if (spec?.type === 'items')
        collectValueFunctions(value, spec.kind, propertyPath, context)
      else if (
        spec &&
        !spec.handler &&
        !spec.render &&
        context.functions.has(value)
      ) {
        context.found.set(context.functions.get(value), propertyPath)
      }
    }
  }
}

/**
 * What each function's parameters are, keyed by syntax node: `args` names
 * them as the schema does (`['page', 'row', 'values']`, `['value', 'row']`,
 * `['h', 'props']` for a render), and `column` is the fieldname of a
 * column's function. Any other function, such as a handler or one in an
 * `input` list, gets `page` first.
 */
export function getFunctionParams(value, schema, functions) {
  const found = new Map(
    [...functions.values()].map((node) => [node, { args: ['page'] }]),
  )
  if (!isPlainObject(value)) return found
  for (const [key, items] of Object.entries(value)) {
    const spec = schema.getKey(key)
    if (spec?.shape !== 'items' || !isPlainObject(items)) continue
    for (const [name, item] of Object.entries(items)) {
      const column = key === 'columns' ? name : undefined
      collectParams(item, spec.kind, { schema, functions, found, column })
    }
  }
  return found
}

function collectParams(item, kindName, context) {
  if (!isPlainObject(item)) return
  for (const [property, value] of Object.entries(item)) {
    const spec = context.schema.getProperty(kindName, property)
    if (spec?.type === 'items' && isPlainObject(value)) {
      for (const child of Object.values(value))
        collectParams(child, spec.kind, { ...context, column: undefined })
    }
    if (!spec || !context.functions.has(value)) continue
    const args = spec.render ? ['h', 'props'] : spec.args || ['page']
    const params = { args, column: context.column }
    context.found.set(context.functions.get(value), params)
  }
}

const APP_ONLY_HINTS = {
  component:
    "draw the cell with render: (h, { row, value }) => h('span', value)",
  create: 'make create a function of (page, values)',
  icon: "name an icon, such as 'lucide-users'",
}

/**
 * A component (`component`, or a `{ component }` object) works only in CRM's
 * own files, which import it; refuse it in a site script.
 */
export function checkAppOnly(value, schema, report) {
  if (!isPlainObject(value)) return
  for (const [key, item] of Object.entries(value)) {
    const spec = schema.getKey(key)
    if (isAppOnly(spec, item)) reportAppOnly(key, key, report)
    if (spec?.shape === 'object')
      checkAppOnlyProperties(item, spec.kind, key, { schema, report })
    if (spec?.shape !== 'items' || !isPlainObject(item)) continue
    for (const [name, properties] of Object.entries(item)) {
      const path = `${key}.${name}`
      checkAppOnlyProperties(properties, spec.kind, path, { schema, report })
    }
  }
}

function checkAppOnlyProperties(item, kindName, path, { schema, report }) {
  if (!isPlainObject(item)) return
  for (const [property, value] of Object.entries(item)) {
    if (isAppOnly(schema.getProperty(kindName, property), value))
      reportAppOnly(`${path}.${property}`, property, report)
  }
}

function isAppOnly(spec, value) {
  if (!spec?.appOnly || value == null) return false
  return spec.appOnly === true || isPlainObject(value)
}

function reportAppOnly(path, name, report) {
  const message =
    `'${path}' takes a component, which only CRM's own files can import. ` +
    `In a site script, ${APP_ONLY_HINTS[name] || 'leave it out'}.`
  report({ path, code: 'app_only', message })
}

/**
 * A plain `reqd`, `hidden` or `read_only` on a field is a setting the field
 * keeps, not page behaviour: refuse it and name the field setting.
 */
export function checkStoredSettings(value, fieldnames, report) {
  const fields = isPlainObject(value) ? value.fields : null
  if (!isPlainObject(fields)) return
  const known = new Set(fieldnames)
  for (const [name, item] of Object.entries(fields)) {
    if (!known.has(name) || !isPlainObject(item)) continue
    for (const setting of STORED_SETTINGS) {
      if (typeof item[setting] !== 'boolean') continue
      const message =
        `'${setting}: ${item[setting]}' on '${name}' is a field setting, not a script: set it once on the field ` +
        `(Customize Form, or a Property Setter with property '${setting}'). In a script '${setting}' takes a ` +
        `condition, such as ${setting}: (page) => page.doc.status === 'Lost'.`
      report({
        path: `fields.${name}.${setting}`,
        code: 'stored_setting',
        message,
      })
    }
  }
}
