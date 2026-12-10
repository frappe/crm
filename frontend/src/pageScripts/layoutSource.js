import { parse } from 'acorn'

/**
 * Reads and edits the page layout keys of a site's Form page script as
 * source: `order.tabs`, `order.panelSections`, `tabs.<name>.hidden` and
 * `panelSections.<name>.hidden`. Every other byte of the script stays as it
 * is. A list is "in code" when the script sets it with anything but a literal
 * (a function, a variable, a spread), so it cannot be changed here.
 */
export const LAYOUT_LISTS = ['tabs', 'panelSections']

const LINE_WIDTH = 80

/**
 * What the script says of each layout list: `{ isCode, tabs, panelSections }`,
 * each list `{ order, isOrderCode, hidden, isHiddenCode, codeHidden }`:
 * `order` the literal order or null, `hidden` the names a literal `hidden:
 * true` hides, `codeHidden` the names whose `hidden` (or item) is code.
 * `isCode` is true when the default export is not an object literal, or the
 * script does not parse.
 */
export function readLayout(source) {
  const root = source ? getRootOrNull(source) : null
  if (source && !root) return { isCode: true, ...emptyLists(true) }
  const layout = { isCode: false }
  for (const list of LAYOUT_LISTS) layout[list] = readList(root, list)
  return layout
}

/**
 * The script with each list's `order` written in full and the `hide` and
 * `show` names changed: `changes` is `{ tabs: { order, hide, show },
 * panelSections: {...} }`, any part left out. No source makes a new script.
 */
export function patchLayout(source, changes) {
  let text = source || 'export default {}\n'
  for (const list of LAYOUT_LISTS) {
    const { order, hide = [], show = [] } = changes[list] || {}
    if (order) text = setPath(text, ['order', list], renderList(order))
    for (const name of hide)
      text = setPath(text, [list, name, 'hidden'], 'true')
    for (const name of show) text = removeHidden(text, list, name)
  }
  return text
}

/** The script without the four layout keys, so the page shows its default layout. */
export function resetLayout(source) {
  if (!source) return source
  let text = source
  for (const list of LAYOUT_LISTS) {
    text = removePath(text, ['order', list])
    const items = findPath(getRoot(text), [list])
    for (const name of items ? getKeys(items) : []) {
      text = removeHidden(text, list, name)
    }
  }
  return text
}

function readList(root, list) {
  const read = {
    order: null,
    isOrderCode: false,
    hidden: [],
    isHiddenCode: false,
    codeHidden: [],
  }
  if (!root) return read
  if (hasSpread(root)) return { ...read, isOrderCode: true, isHiddenCode: true }
  const order = getValue(root, 'order')
  const orderList = isObject(order) ? getValue(order, list) : null
  if (order && (!isObject(order) || hasSpread(order))) read.isOrderCode = true
  else if (orderList && !isStringArray(orderList)) read.isOrderCode = true
  else if (orderList) read.order = orderList.elements.map((node) => node.value)
  const items = getValue(root, list)
  if (items && (!isObject(items) || hasSpread(items))) read.isHiddenCode = true
  for (const property of isObject(items) ? getProperties(items) : []) {
    const name = getKeyName(property)
    const hidden = isObject(property.value)
      ? getValue(property.value, 'hidden')
      : property.value
    if (!hidden) continue
    if (hidden.type === 'Literal' && typeof hidden.value === 'boolean') {
      if (hidden.value) read.hidden.push(name)
    } else read.codeHidden.push(name)
  }
  return read
}

function emptyLists(isCode) {
  const list = {
    order: null,
    isOrderCode: isCode,
    hidden: [],
    isHiddenCode: isCode,
    codeHidden: [],
  }
  return { tabs: { ...list }, panelSections: { ...list } }
}

// drops `hidden`, then the item and the list when that left them empty
function removeHidden(source, list, name) {
  return removePath(source, [list, name, 'hidden'])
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

// a script that does not parse is code here too: the page reports its error
function getRootOrNull(source) {
  try {
    return getRoot(source)
  } catch (error) {
    if (error instanceof SyntaxError) return null
    throw error
  }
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

function getKeys(object) {
  return isObject(object) ? getProperties(object).map(getKeyName) : []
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
