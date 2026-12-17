// keys whose built-in items are CRM's actions, which a site script patches
// only as the key's `patchable` says
export const ACTION_KEYS = ['header', 'rowActions']
// what makes CRM's action do something else; a site script may not set it
export const ACTION_REPLACES = ['run', 'args', 'form']

const KIND_LABELS = {
  action: 'action',
  tab: 'tab',
  section: 'section',
  field: 'field',
  rowAction: 'row action',
  bulkAction: 'bulk action',
  switch: 'switch',
}

/**
 * Report what a page script's default export gets wrong against the schema:
 * unknown keys, items, properties and fields, wrong shapes and types, and keys
 * or properties this page does not have. `knownNames` holds the names the site
 * knows for a key, such as `fields` from the doctype's meta; a key without an
 * entry is not checked for unknown items when its names are dynamic.
 * `knownNames.added` holds, by key, the items an earlier script adds, which a
 * later one may change as it likes.
 * `addedNames` holds the items an earlier layer adds, such as the tabs of the
 * doctype's record.js: a script patches one by name, and every property it
 * sets merges over the item's.
 * `isUnknown` marks a value the caller could not work out, as the server's
 * checker does for an expression it does not run: it passes every check.
 */
export function validateDefinition(definition, schema, options) {
  const context = {
    schema,
    knownNames: {},
    addedNames: {},
    doctype: '',
    isUnknown: () => false,
    ...options,
  }
  if (!isPlainObject(definition)) {
    problem(context, '', 'wrong_shape', 'The default export must be an object')
    return
  }
  for (const [key, value] of Object.entries(definition)) {
    validateKey(context, key, value)
  }
}

function validateKey(context, key, value) {
  const { schema } = context
  if (!schema.keyNames.includes(key)) {
    problem(
      context,
      key,
      'unknown_key',
      `Unknown key '${key}'`,
      schema.keyNames,
    )
    return
  }
  if (schema.handlerNames.includes(key)) {
    if (typeof value !== 'function') {
      problem(context, key, 'wrong_type', `'${key}' must be a function`)
    }
    return
  }
  if (!schema.getKeyOnPage(key)) {
    problem(
      context,
      key,
      'not_on_page',
      `'${key}' does not apply on the ${context.doctype} page`,
    )
    return
  }
  const spec = schema.getKey(key)
  if (spec.shape === 'list') return validateList(context, key, value)
  if (spec.shape === 'order') return validateOrder(context, key, value)
  if (spec.shape === 'object') return validateObject(context, key, value)
  if (spec.shape === 'value') return validateValue(context, key, value)
  validateItems(context, key, spec.kind, value)
}

// one object of the key's kind, such as emptyState
function validateObject(context, key, value) {
  if (context.isUnknown(value) || value == null) return
  if (!isPlainObject(value)) {
    problem(context, key, 'wrong_shape', `'${key}' must be an object`)
    return
  }
  validateProperties(context, key, context.schema.getKey(key).kind, key, value)
}

function validateValue(context, key, value) {
  const spec = context.schema.getKey(key)
  if (context.isUnknown(value)) return
  if (!hasType(spec, value)) {
    problem(
      context,
      key,
      'wrong_type',
      `'${key}' must be ${describeType(spec)}`,
    )
  } else if (spec.fieldname && typeof value === 'string') {
    validateFieldnames(context, key, [value])
  }
}

function validateItems(context, path, kindName, items) {
  if (context.isUnknown(items)) return
  if (!isPlainObject(items)) {
    problem(
      context,
      path,
      'wrong_shape',
      `'${path}' must be an object of items keyed by name`,
    )
    return
  }
  for (const [name, item] of Object.entries(items)) {
    const itemPath = `${path}.${name}`
    if (context.isUnknown(item)) continue
    if (!isPlainObject(item)) {
      problem(
        context,
        itemPath,
        'wrong_shape',
        'An item must be an object of properties',
      )
      continue
    }
    validateItemName(context, path, kindName, name, item)
    validateProperties(context, path, kindName, itemPath, item)
  }
}

function validateItemName(context, path, kindName, name, item) {
  const { schema, knownNames, addedNames, doctype } = context
  const key = path.split('.')[0]
  const isTopLevel = !path.includes('.')
  if (!isTopLevel) return
  // an item an earlier script adds (CRM's record.js) takes what a new one
  // does; a header or row action CRM's file adds is CRM's action (validatePatch)
  if (knownNames.added?.[key]?.includes(name)) {
    if (ACTION_KEYS.includes(key)) validatePatch(context, key, name, item)
    return
  }
  const builtin = [...schema.getBuiltinNames(key), ...(knownNames[key] || [])]
  if (builtin.includes(name)) return validatePatch(context, key, name, item)
  const added = addedNames[key] || []
  if (added.includes(name)) return
  if (kindName === 'column')
    return validateFieldnames(context, `${path}.${name}`, [name])
  if (kindName === 'field') {
    // a layout tab or section takes hidden and label; its names are not known here
    if (knownNames.fields && !isLayoutPatch(item)) {
      const message = `${doctype} has no field '${name}'`
      problem(context, `${path}.${name}`, 'unknown_field', message)
    }
    return
  }
  if (schema.hasDynamicNames(key) && !knownNames[key]) return
  if (schema.canAdd(kindName, item)) return
  const needs = (schema.getKind(kindName).addsWith || [])
    .map((set) => set.join(' and '))
    .join(', or ')
  const message = `No ${KIND_LABELS[kindName]} named '${name}' on ${doctype}, and the item has no ${needs} to add one`
  problem(context, `${path}.${name}`, 'unknown_item', message, [
    ...builtin,
    ...added,
  ])
}

// run, args or form on CRM's action is an error: it would change what the
// action does; a property on another built-in item only has no effect
function validatePatch(context, key, name, item) {
  const patchable = context.schema.getPatchable(key)
  if (!patchable) return
  const isAction = ACTION_KEYS.includes(key)
  for (const property of Object.keys(item)) {
    if (patchable.includes(property)) continue
    if (isAction && !ACTION_REPLACES.includes(property)) continue
    const message = isAction
      ? `'${name}' is CRM's action: a site script sets ${patchable.join(', ')}, not '${property}'`
      : `'${property}' has no effect on the built-in '${name}'`
    problem(
      context,
      `${key}.${name}.${property}`,
      'not_patchable',
      message,
      patchable,
      isAction ? 'error' : undefined,
    )
  }
}

function validateProperties(context, key, kindName, itemPath, item) {
  const { schema } = context
  for (const [property, value] of Object.entries(item)) {
    const path = `${itemPath}.${property}`
    const spec = schema.getProperty(kindName, property)
    if (!spec) {
      const known = schema.getPropertyNames(kindName)
      problem(
        context,
        path,
        'unknown_property',
        `Unknown property '${property}'`,
        known,
      )
      continue
    }
    if (!schema.isPropertyOnPage(key.split('.')[0], property)) {
      problem(
        context,
        path,
        'not_on_page',
        `'${property}' does not apply on the ${context.doctype} page`,
      )
      continue
    }
    if (spec.type === 'items') {
      validateItems(context, path, spec.kind, value)
      continue
    }
    if (!context.isUnknown(value) && !hasType(spec, value)) {
      problem(
        context,
        path,
        'wrong_type',
        `'${property}' must be ${describeType(spec)}`,
      )
    } else if (spec.fieldnames && isPlainObject(value)) {
      validateFieldnames(context, path, Object.keys(value))
    } else if (spec.values && !spec.values.includes(value)) {
      const message = `"${value}" is not a ${property}: ${spec.values.join(', ')}`
      problem(context, path, 'unknown_option', message, spec.values)
    }
  }
}

function validateList(context, key, value) {
  if (typeof value === 'function') return
  if (!Array.isArray(value)) {
    problem(context, key, 'wrong_shape', `'${key}' must be a list of names`)
    return
  }
  const { names, fieldnames } = context.schema.getKey(key)
  if (fieldnames) return validateFieldnames(context, key, value)
  if (!names) return
  for (const name of value) {
    if (names.includes(name) || context.isUnknown(name)) continue
    const message = `Unknown ${key} name '${name}'`
    problem(context, key, 'unknown_item', message, names)
  }
}

function validateOrder(context, key, value) {
  if (context.isUnknown(value)) return
  if (!isPlainObject(value)) {
    problem(
      context,
      key,
      'wrong_shape',
      `'${key}' must be an object of name lists`,
    )
    return
  }
  const lists = Object.keys(context.schema.getKey(key).lists)
  const onPage = context.schema.getOrderLists()
  for (const [list, names] of Object.entries(value)) {
    const path = `${key}.${list}`
    if (!lists.includes(list)) {
      problem(
        context,
        path,
        'unknown_property',
        `Unknown order list '${list}'`,
        lists,
      )
    } else if (!onPage.includes(list)) {
      problem(
        context,
        path,
        'not_on_page',
        `'${path}' does not apply on the ${context.doctype} page`,
      )
    } else if (!Array.isArray(names) && typeof names !== 'function') {
      problem(context, path, 'wrong_shape', `'${path}' must be a list of names`)
    }
  }
}

// names a list's rows may load, as `fetch` and a switch's `filters` name them;
// checked only when the caller knows the doctype's fields
function validateFieldnames(context, path, names) {
  const fields = context.knownNames.fields
  if (!fields) return
  for (const name of names) {
    if (fields.includes(name) || context.isUnknown(name)) continue
    const message = `${context.doctype} has no field '${name}'`
    problem(context, path, 'unknown_field', message, undefined, 'error')
  }
}

function isLayoutPatch(item) {
  return Object.keys(item).every((property) =>
    ['hidden', 'label'].includes(property),
  )
}

function hasType(spec, value) {
  if (value == null) return true
  const types = [].concat(spec.type)
  if (typeof value === 'function') {
    return (
      types.includes('function') || (spec.function !== false && !spec.handler)
    )
  }
  return types.some((type) => typeOf(value) === type)
}

function typeOf(value) {
  if (Array.isArray(value)) return 'array'
  return typeof value
}

function describeType(spec) {
  const types = [].concat(spec.type).join(' or ')
  if (spec.handler || types.includes('function')) return `a ${types}`
  return spec.function === false
    ? `a ${types}`
    : `a ${types}, or a function that returns one`
}

function problem(context, path, code, message, known, level) {
  context.report({ path, code, message, known, level })
}

export function isPlainObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
