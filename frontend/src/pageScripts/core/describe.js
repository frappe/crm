import { computed } from 'vue'
import { isPlainObject } from './validate'

/**
 * What a page script says the page shows, as a computed: for each key that
 * applies on this page, its items as `{ name, ...properties }` with each
 * function property called with `page`. A function property that reads the
 * record or `page.state` runs again when they change. Handlers, `render` and
 * properties of a row (`perRow`) stay functions; a `value` key stays as it is.
 * Unknown keys and properties are left out.
 */
export function createDescription(definition, schema, page, report) {
  return computed(() => describe(definition, schema, page, report))
}

function describe(definition, schema, page, report) {
  const description = {}
  for (const key of Object.keys(schema.viewSpec.keys)) {
    if (!(key in definition) || !schema.getKeyOnPage(key)) continue
    const spec = schema.getKey(key)
    const value = definition[key]
    if (spec.shape === 'items') {
      description[key] = describeItems(value, key, spec.kind, {
        schema,
        page,
        report,
      })
    } else if (spec.shape === 'list') {
      description[key] = toList(resolve(value, [page], key, report))
    } else if (spec.shape === 'order') {
      description[key] = describeOrder(value, schema, page, report)
    } else if (spec.shape === 'object') {
      description[key] = isPlainObject(value)
        ? describeItem(key, value, key, spec.kind, { schema, page, report })
        : null
    } else if (spec.shape === 'value') {
      description[key] = value
    }
  }
  return description
}

/** Items keyed by name as a list of `{ name, ...resolved properties }`. */
export function describeItems(items, path, kindName, context) {
  if (!isPlainObject(items)) return []
  return Object.entries(items)
    .filter(([, item]) => isPlainObject(item))
    .map(([name, item]) =>
      describeItem(name, item, `${path}.${name}`, kindName, context),
    )
}

function describeItem(name, item, path, kindName, context) {
  const { schema, page, report } = context
  const key = path.split('.')[0]
  const described = { name }
  for (const [property, value] of Object.entries(item)) {
    const spec = schema.getProperty(kindName, property)
    if (!spec || !schema.isPropertyOnPage(key, property)) continue
    const propertyPath = `${path}.${property}`
    if (spec.type === 'items') {
      described[property] = describeItems(
        value,
        propertyPath,
        spec.kind,
        context,
      )
    } else if (
      spec.handler ||
      spec.render ||
      spec.perRow ||
      spec.function === false
    ) {
      described[property] = value
    } else {
      described[property] = resolve(value, [page], propertyPath, report)
    }
  }
  return described
}

function describeOrder(order, schema, page, report) {
  if (!isPlainObject(order)) return {}
  const described = {}
  for (const list of schema.getOrderLists()) {
    if (list in order)
      described[list] = toList(
        resolve(order[list], [page], `order.${list}`, report),
      )
  }
  return described
}

/** A property's value: the value, or what its function returns; undefined when the function throws or returns a promise. */
export function resolve(value, args, path, report) {
  if (typeof value !== 'function') return value
  try {
    const result = value(...args)
    if (typeof result?.then !== 'function') return result
    // the page cannot wait for a value, so the built-in default applies
    result.then(null, () => {})
    report({
      path,
      code: 'promise_in_value',
      message:
        'returned a promise; load the data in onOpen, keep it in page.state and read page.state here',
    })
    return undefined
  } catch (error) {
    report({
      path,
      code: 'handler_failed',
      message: `failed: ${error?.message || error}`,
      error,
    })
    return undefined
  }
}

function toList(value) {
  return Array.isArray(value) ? value : []
}
