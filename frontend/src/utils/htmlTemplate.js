/**
 * The template in an HTML field's options, with the tags desk's microtemplate.js reads:
 * `{{ path }}`, `{% if %}`, `{% elif %}`, `{% else %}`, `{% endif %}`, `{% for x in path %}`,
 * `{% endfor %}`. Conditions are JavaScript, as in Depends On. Field values are never run as
 * code, nor read as template. The result is not sanitized here.
 */
import { compileExpression } from '@/utils/expressions'

const TAG = /\{%([\s\S]*?)%\}/
const VALUE = /\{\{\s*(\w+(?:\.\w+)*)\s*\}\}/g
const FOR = /^for\s+([a-z_]\w*)\s+in\s+(\w+(?:\.\w+)*)$/

const CACHE_LIMIT = 200
const cache = new Map()

/** Fill an HTML field's template from the record, or from the row of a child table. */
export function interpolateTemplate(template, doc) {
  if (!template) return ''
  const scope = { doc, locals: {} }
  if (!template.includes('{%')) return fillValues(template, scope)

  const parsed = getParsed(template)
  // a template that does not parse keeps its tags in sight, so its author sees the mistake
  if (!parsed.nodes) return fillValues(template, scope)
  return render(parsed.nodes, scope, parsed)
}

function getParsed(template) {
  let parsed = cache.get(template)
  if (parsed) return parsed

  parsed = { template, nodes: null, warned: false }
  try {
    parsed.nodes = parse(template)
  } catch (error) {
    warnOnce(parsed, error)
  }
  if (cache.size >= CACHE_LIMIT) cache.clear()
  cache.set(template, parsed)
  return parsed
}

function parse(template) {
  const root = { body: [] }
  const open = [root]

  template.split(TAG).forEach((part, index) => {
    const isTag = index % 2 === 1
    if (isTag) readTag(part.trim(), open)
    else if (part) open.at(-1).body.push(part)
  })

  if (open.length > 1)
    throw new Error(`{% ${open.at(-1).type} %} is not closed`)
  return root.body
}

/** `open` holds the blocks around the tag; a block's `body` is where the next part goes. */
function readTag(tag, open) {
  const block = open.at(-1)
  const [, word, rest] = tag.match(/^(\w*)\s*([\s\S]*)$/)
  const inIf = block.type === 'if' && !block.hasElse

  if (word === 'if') {
    openBlock({ type: 'if', branches: [] }, open)
    addBranch(open.at(-1), compileCondition(rest))
  } else if (word === 'elif' && inIf) {
    addBranch(block, compileCondition(rest))
  } else if (tag === 'else' && inIf) {
    addBranch(block, () => true)
    block.hasElse = true
  } else if (FOR.test(tag)) {
    const [, item, list] = tag.match(FOR)
    openBlock({ type: 'for', item, list, body: [] }, open)
  } else if (block.type && tag === `end${block.type}`) {
    open.pop()
  } else {
    throw new Error(`{% ${tag} %} is not a known tag, or is out of place`)
  }
}

function openBlock(block, open) {
  open.at(-1).body.push(block)
  open.push(block)
}

function addBranch(block, test) {
  block.body = []
  block.branches.push({ test, body: block.body })
}

function render(nodes, scope, parsed) {
  return nodes
    .map((node) => {
      if (typeof node === 'string') return fillValues(node, scope)
      if (node.type === 'for') return renderLoop(node, scope, parsed)
      const branch = node.branches.find(({ test }) =>
        passes(test, scope, parsed),
      )
      return branch ? render(branch.body, scope, parsed) : ''
    })
    .join('')
}

function renderLoop({ item, list, body }, scope, parsed) {
  const rows = readPath(list, scope)
  if (!Array.isArray(rows)) return ''
  return rows
    .map((row, _index) => {
      // desk writes _index on the row itself; a copy keeps it out of the record
      const value = row && typeof row === 'object' ? { ...row, _index } : row
      const locals = { ...scope.locals, [item]: value }
      return render(body, { ...scope, locals }, parsed)
    })
    .join('')
}

function passes(test, scope, parsed) {
  try {
    return Boolean(test(scope))
  } catch (error) {
    warnOnce(parsed, error)
    return false
  }
}

function compileCondition(condition) {
  if (!condition) throw new Error('A condition is missing')
  const code = condition.replace(/^not\b/, '!')
  const names = getNames(code)
  const run = compileExpression(code, names)
  return (scope) => run(...names.map((name) => readName(name, scope)))
}

// `out` is compileExpression's own variable: a field of that name needs `doc.out`
const NOT_NAMES = new Set(
  (
    'true false null this new typeof instanceof in void delete out NaN Infinity ' +
    'Math Date Number String Boolean Array Object JSON'
  ).split(' '),
)

/** The bare names a condition reads. An unset field has to read as undefined, not throw. */
function getNames(code) {
  const withoutStrings = code.replace(/(['"`])(?:\\.|(?!\1)[^\\])*\1/g, "''")
  const words = withoutStrings.matchAll(/(\.\s*)?([a-zA-Z_$][\w$]*)(\s*\()?/g)
  const names = new Set()
  for (const [, dot, name, call] of words) {
    if (!dot && !call && !NOT_NAMES.has(name)) names.add(name)
  }
  return [...names]
}

function fillValues(text, scope) {
  return text.replace(VALUE, (_, path) => readPath(path, scope) ?? '')
}

function readPath(path, scope) {
  const [name, ...keys] = path.split('.')
  return keys.reduce((value, key) => value?.[key], readName(name, scope))
}

function readName(name, { doc, locals }) {
  if (Object.hasOwn(locals, name)) return locals[name]
  return name === 'doc' ? doc : doc?.[name]
}

function warnOnce(parsed, error) {
  if (parsed.warned) return
  parsed.warned = true
  console.warn(`HTML field template: ${error.message}\n${parsed.template}`)
}
