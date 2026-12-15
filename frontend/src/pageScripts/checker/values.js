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
    // a value that is a function of its own args, such as rowTitle's (row)
    if (spec?.shape === 'value' && spec.args && functions.has(items))
      found.set(functions.get(items), { args: spec.args })
    // one object's function properties, such as autoReload's when(row)
    if (spec?.shape === 'object')
      collectParams(items, spec.kind, { schema, functions, found })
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

// what a site script does instead, by `kind.property`, else by property or key
const APP_ONLY_HINTS = {
  'column.component':
    "draw the cell with render: (h, { row, value }) => h('span', value)",
  'tab.component': "draw it with render: (h, { doc }) => h('div', doc.name)",
  'section.component':
    "draw it with render: (h, { doc }) => h('div', doc.name)",
  'action.component': 'give it a label and run',
  'field.create': 'leave it out; the field keeps its own Create New',
  create: 'make create a function of (page, values)',
  icon: "name an icon, such as 'lucide-users'",
  props: 'leave it out; render gets doctype, docname and doc',
  tooltip: 'leave it out; say it in description',
  primary: 'leave it out; script actions are plain buttons',
  shortLabel: 'leave it out; keep label short',
  action: 'add a header action with label and run',
  menuItem: 'add a header action with label and run',
}

/**
 * What only CRM's own files may set, which import components and app code
 * (`component`, a `{ component }` object, `commands`, `primary`, ...):
 * refuse it in a site script, with what to do instead.
 */
export function checkAppOnly(value, schema, report) {
  if (!isPlainObject(value)) return
  for (const [key, item] of Object.entries(value)) {
    const spec = schema.getKey(key)
    const patchable = spec?.shape === 'value' && schema.getPatchable(key)
    if (patchable && isPlainObject(item) && !item.component)
      checkActionPatch(key, item, { patchable, schema, report })
    else if (isAppOnly(spec, item)) reportAppOnly(key, key, report)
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
    if (!isAppOnly(schema.getProperty(kindName, property), value)) continue
    const hint = `${kindName}.${property}`
    reportAppOnly(
      `${path}.${property}`,
      hint in APP_ONLY_HINTS ? hint : property,
      report,
    )
  }
}

function isAppOnly(spec, value) {
  if (!spec?.appOnly || value == null) return false
  return spec.appOnly === true || isPlainObject(value)
}

// a site script's object on CRM's action (List create) sets only its hooks and dialogSize
function checkActionPatch(key, item, { patchable, schema, report }) {
  for (const [property, value] of Object.entries(item)) {
    if (patchable.includes(property)) {
      checkOption(
        `${key}.${property}`,
        value,
        schema.getProperty('action', property),
        report,
      )
      continue
    }
    report({
      path: `${key}.${property}`,
      code: 'not_patchable',
      message: `'${key}' is CRM's action: a site script sets ${patchable.join(', ')}, not '${property}'. A function replaces the whole action.`,
      known: patchable,
      level: 'error',
    })
  }
}

function checkOption(path, value, spec, report) {
  if (!spec?.values || typeof value !== 'string' || spec.values.includes(value))
    return
  const property = path.split('.').pop()
  report({
    path,
    code: 'unknown_option',
    message: `"${value}" is not a ${property}: ${spec.values.join(', ')}`,
    known: spec.values,
  })
}

function reportAppOnly(path, hint, report) {
  const message =
    `'${path}' works only in CRM's own files, which can import components and app code. ` +
    `In a site script, ${APP_ONLY_HINTS[hint] || 'leave it out'}.`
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
