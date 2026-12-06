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
