import { parse } from 'acorn'

/**
 * Reads and edits the page layout keys of a site's Form page script as
 * source: `order.<list>` and `<list>.<name>.hidden` for the tabs, side panel
 * sections and quick actions, `panelSections.<name>.collapsed` and
 * `.sticky`, and the `label` and `icon` of tabs and quick actions. Every
 * other byte of the script stays as it is. A key is "in code" when the
 * script sets it with anything but a literal (a function, a variable, a
 * spread), so it cannot be changed here. An item with more than these keys
 * defines what it is (`definedItems`): its label and icon are its own, not
 * a rename, so they are not read.
 */
export const LAYOUT_LISTS = ['tabs', 'panelSections', 'quickActions']
export const LIST_KEYS = {
  tabs: ['hidden', 'label', 'icon'],
  panelSections: ['hidden', 'collapsed', 'sticky'],
  quickActions: ['hidden', 'label', 'icon'],
}
const NAME_KEYS = ['label', 'icon']

const LINE_WIDTH = 80

/**
 * What the script says of each layout list: `{ isCode, tabs, panelSections,
 * quickActions }`, each list `{ order, isOrderCode, items, isItemsCode,
 * codeItems, definedItems }`: `order` the literal order or null; `items`
 * each named item's literal LIST_KEYS, as `{ hidden: true, label: 'Calls' }`;
 * `codeItems` the names whose item or one of those keys is code.
 * `isCode` is true when the default export is not an object literal, or the
 * script does not parse; `hasSyntaxError` is true for the latter, a script
 * the page skips when it runs.
 */
export function readLayout(source) {
  let root
  try {
    root = source ? getRoot(source) : null
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error
    return { isCode: true, hasSyntaxError: true, ...emptyLists(true) }
  }
  if (source && !root) return { isCode: true, ...emptyLists(true) }
  const layout = { isCode: false }
  for (const list of LAYOUT_LISTS) layout[list] = readList(root, list)
  return layout
}

/**
 * The script with each list's changes: `changes` is `{ <list>: { order, set
 * } }`, any part left out; `order` is written in full, `set` is `[{ name,
 * key, value }]`, `key` one of the list's LIST_KEYS and a null `value`
 * removing the key. No source makes a new script.
 */
export function patchLayout(source, changes) {
  let text = source || 'export default {}\n'
  for (const list of LAYOUT_LISTS) {
    const { order, set = [] } = changes[list] || {}
    if (order) text = setPath(text, ['order', list], renderList(order))
    for (const { name, key, value } of set) {
      const path = [list, name, key]
      text =
        value == null
          ? removePath(text, path)
          : setPath(text, path, renderValue(value))
    }
  }
  return text
}

/**
 * The script without the tabs' and quick actions' label and icon this page
 * reads; one that does not parse as it is, since the page skips it.
 */
export function resetNames(source) {
  if (!source || readLayout(source).hasSyntaxError) return source
  let text = source
  for (const list of ['tabs', 'quickActions']) {
    for (const [name, values] of Object.entries(
      readList(getRoot(text), list).items,
    )) {
      for (const key of NAME_KEYS)
        if (key in values) text = removePath(text, [list, name, key])
    }
  }
  return text
}

/** The script without its layout keys, so the page shows its default layout. */
export function resetLayout(source) {
  if (!source) return source
  let text = source
  for (const list of LAYOUT_LISTS) {
    text = removePath(text, ['order', list])
    for (const [name, values] of Object.entries(
      readList(getRoot(text), list).items,
    )) {
      for (const key of Object.keys(values))
        text = removePath(text, [list, name, key])
    }
  }
  return text
}

function readList(root, list) {
  const read = {
    order: null,
    isOrderCode: false,
    items: {},
    isItemsCode: false,
    codeItems: [],
    definedItems: [],
  }
  if (!root) return read
  if (hasSpread(root)) return { ...read, isOrderCode: true, isItemsCode: true }
  const order = getValue(root, 'order')
  const orderList = isObject(order) ? getValue(order, list) : null
  if (order && (!isObject(order) || hasSpread(order))) read.isOrderCode = true
  else if (orderList && !isStringArray(orderList)) read.isOrderCode = true
  else if (orderList) read.order = orderList.elements.map((node) => node.value)
  const items = getValue(root, list)
  if (items && (!isObject(items) || hasSpread(items))) read.isItemsCode = true
  for (const property of isObject(items) ? getProperties(items) : []) {
    readItem(read, list, getKeyName(property), property.value)
  }
  return read
}

// an item's literal LIST_KEYS; any of them in code marks the item
function readItem(read, list, name, node) {
  if (!isObject(node) || hasSpread(node)) {
    read.codeItems.push(name)
    return
  }
  const keys = LIST_KEYS[list]
  const isDefined = getProperties(node).some(
    (property) => !keys.includes(getKeyName(property)),
  )
  if (isDefined) read.definedItems.push(name)
  for (const key of keys) {
    if (isDefined && NAME_KEYS.includes(key)) continue
    const value = getValue(node, key)
    if (!value) continue
    if (isLiteralOf(value, key)) (read.items[name] ||= {})[key] = value.value
    else if (!read.codeItems.includes(name)) read.codeItems.push(name)
  }
}

function isLiteralOf(node, key) {
  const type = NAME_KEYS.includes(key) ? 'string' : 'boolean'
  return node.type === 'Literal' && typeof node.value === type
}

function emptyLists(isCode) {
  const list = {
    order: null,
    isOrderCode: isCode,
    items: {},
    isItemsCode: isCode,
    codeItems: [],
    definedItems: [],
  }
  return Object.fromEntries(LAYOUT_LISTS.map((name) => [name, { ...list }]))
}

// sets the value at `keys`, adding the objects on the way that are missing
function setPath(source, keys, valueText) {
  let object = getRoot(source)
  for (let depth = 0; depth < keys.length; depth++) {
    if (!isObject(object) || hasSpread(object)) throw new LayoutCodeError(keys)
    const property = getProperty(object, keys[depth])
    if (!property)
      return insertProperty(source, object, keys.slice(depth), valueText)
    if (depth === keys.length - 1) {
      const indent = getLineIndent(source, property.start)
      const text = indentLines(valueText, indent)
      return splice(source, property.value.start, property.value.end, text)
    }
    object = property.value
  }
  return source
}

// removes the property at `keys`, then each parent object it left empty
function removePath(source, keys) {
  const root = getRoot(source)
  const parent = findPath(root, keys.slice(0, -1))
  const property = isObject(parent) && getProperty(parent, keys.at(-1))
  if (!property) return source
  const text = removeProperty(source, parent, property)
  if (
    keys.length > 1 &&
    isEmptyObject(findPath(getRoot(text), keys.slice(0, -1)))
  )
    return removePath(text, keys.slice(0, -1))
  return text
}

function insertProperty(source, object, keys, valueText) {
  const indent = getChildIndent(source, object)
  const value = nestValue(keys.slice(1), valueText, indent)
  const text = `${renderKey(keys[0])}: ${value}`
  if (!object.properties.length) {
    const close = getLineIndent(source, object.start)
    return splice(
      source,
      object.start,
      object.end,
      `{\n${indent}${text},\n${close}}`,
    )
  }
  if (isOneLine(source, object)) return expandObject(source, object, text)
  const last = object.properties.at(-1)
  const comma = source.slice(last.end, object.end - 1).match(/^\s*,/)
  const at = comma ? last.end + comma[0].length : last.end
  return splice(source, at, at, `${comma ? '' : ','}\n${indent}${text},`)
}

// a one-line object stays on its line while it fits, as Prettier keeps it;
// else it gets a line for each property
function expandObject(source, object, text) {
  const parts = object.properties.map((p) => source.slice(p.start, p.end))
  const inline = `{ ${[...parts, text].join(', ')} }`
  const lineStart = source.lastIndexOf('\n', object.start - 1) + 1
  const lineEnd = source.indexOf('\n', object.end)
  const width =
    object.start -
    lineStart +
    inline.length +
    (lineEnd === -1 ? source.length : lineEnd) -
    object.end
  if (!text.includes('\n') && width <= LINE_WIDTH)
    return splice(source, object.start, object.end, inline)
  const indent = getChildIndent(source, object)
  const close = getLineIndent(source, object.start)
  const lines = object.properties.map(
    (property) => `${indent}${source.slice(property.start, property.end)},`,
  )
  const body = [...lines, `${indent}${text},`].join('\n')
  return splice(source, object.start, object.end, `{\n${body}\n${close}}`)
}

function removeProperty(source, object, property) {
  let start = property.start
  let end = property.end
  const comma = source.slice(end).match(/^\s*,/)
  if (comma) end += comma[0].length
  const lineStart = source.lastIndexOf('\n', start - 1) + 1
  const rest = source.slice(end).match(/^[ \t]*\n/)
  if (/^\s*$/.test(source.slice(lineStart, start)) && rest) {
    start = lineStart
    end += rest[0].length
  } else if (!comma) {
    const before = source.slice(object.start + 1, start).match(/,\s*$/)
    if (before) start -= before[0].length
  } else {
    end += source.slice(end).match(/^[ \t]*/)[0].length
  }
  const text = splice(source, start, end, '')
  return isEmptyObject(findByRange(getRoot(text), object.start))
    ? collapseEmpty(text, object.start)
    : text
}

// an object left with only blank lines reads `{}`
function collapseEmpty(source, start) {
  const end = source.indexOf('}', start) + 1
  return /^\{\s*\}$/.test(source.slice(start, end))
    ? splice(source, start, end, '{}')
    : source
}

function findByRange(node, start) {
  if (!node || node.start === start) return node
  for (const property of getProperties(node)) {
    if (property.value.start <= start && start < property.value.end)
      return isObject(property.value)
        ? findByRange(property.value, start)
        : null
  }
  return null
}

// the value of `keys` nested in objects, its lines indented under a property at `indent`
function nestValue(keys, valueText, indent) {
  if (!keys.length) return indentLines(valueText, indent)
  if (keys.length === 1 && !valueText.includes('\n'))
    return `{ ${renderKey(keys[0])}: ${valueText} }`
  const inner = `${indent}  `
  const value = nestValue(keys.slice(1), valueText, inner)
  return `{\n${inner}${renderKey(keys[0])}: ${value},\n${indent}}`
}

// the order list on one line when it fits, else a name on each line
function renderList(names) {
  const items = names.map(renderString)
  const inline = `[${items.join(', ')}]`
  // about the room left after `    panelSections: ` and the comma
  if (inline.length <= LINE_WIDTH - 20) return inline
  return `[\n${items.map((item) => `  ${item},`).join('\n')}\n]`
}

function indentLines(text, indent) {
  return text.replaceAll('\n', `\n${indent}`)
}

function renderValue(value) {
  return typeof value === 'string' ? renderString(value) : `${value}`
}

function renderKey(name) {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? name : renderString(name)
}

function renderString(value) {
  return `'${String(value).replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`
}

function getChildIndent(source, object) {
  const first = getProperties(object)[0]
  if (first && !isOneLine(source, object))
    return getLineIndent(source, first.start)
  return `${getLineIndent(source, object.start)}  `
}

function getLineIndent(source, position) {
  const lineStart = source.lastIndexOf('\n', position - 1) + 1
  return source.slice(lineStart).match(/^[ \t]*/)[0]
}

function isOneLine(source, node) {
  return !source.slice(node.start, node.end).includes('\n')
}

function splice(source, start, end, text) {
  return source.slice(0, start) + text + source.slice(end)
}

function getRoot(source) {
  const program = parse(source, { ecmaVersion: 'latest', sourceType: 'module' })
  const exported = program.body.find(
    (statement) => statement.type === 'ExportDefaultDeclaration',
  )?.declaration
  return isObject(exported) ? exported : null
}

function findPath(object, keys) {
  let node = object
  for (const key of keys) {
    if (!isObject(node)) return null
    node = getValue(node, key)
  }
  return node
}

// a later property of the same name wins, as in JavaScript
function getProperty(object, name) {
  return getProperties(object).findLast(
    (property) => getKeyName(property) === name,
  )
}

function getValue(object, name) {
  return getProperty(object, name)?.value || null
}

function getProperties(object) {
  return object.properties.filter(
    (property) => property.type === 'Property' && getKeyName(property) != null,
  )
}

function getKeyName(property) {
  if (property.computed) return null
  const { key } = property
  if (key.type === 'Identifier') return key.name
  return key.type === 'Literal' ? String(key.value) : null
}

function hasSpread(object) {
  return object.properties.some((property) => property.type === 'SpreadElement')
}

function isObject(node) {
  return node?.type === 'ObjectExpression'
}

function isEmptyObject(node) {
  return isObject(node) && !node.properties.length
}

function isStringArray(node) {
  return (
    node.type === 'ArrayExpression' &&
    node.elements.every(
      (element) =>
        element?.type === 'Literal' && typeof element.value === 'string',
    )
  )
}

/** A layout key the script sets in code, which this cannot change. */
export class LayoutCodeError extends Error {
  constructor(keys) {
    super(`The script sets ${keys.join('.')} in code`)
    this.name = 'LayoutCodeError'
  }
}
