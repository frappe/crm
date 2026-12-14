const UNKNOWN = Symbol('unknown')
const MAX_DEPTH = 20

/**
 * A stand-in for a script's default export, built from its syntax tree without
 * running it: objects, arrays and literals as they are, a function as a stub,
 * and any other expression as an "unknown" stub that passes every check.
 * `functions` holds each stub's syntax node, `lines` the line of each path,
 * `methods` the method paths of `run` properties, with the argument names a
 * click sends when they can be read, and `dynamicMethods` the `run` values
 * built from parts, whose method name it cannot read.
 */
export class Definition {
  constructor(program) {
    this.functions = new Map()
    this.lines = new Map()
    this.methods = []
    this.dynamicMethods = []
    this.declarations = getTopLevelDeclarations(program)
  }

  static isUnknown(value) {
    return typeof value === 'function' && value[UNKNOWN] === true
  }

  build(node, path = '', depth = 0) {
    if (path && !this.lines.has(path)) this.lines.set(path, node.loc.start.line)
    if (depth > MAX_DEPTH) return unknown()
    switch (node.type) {
      case 'ObjectExpression':
        return this.buildObject(node, path, depth)
      case 'ArrayExpression':
        return node.elements.map((element, index) =>
          element && element.type !== 'SpreadElement'
            ? this.build(element, `${path}.${index}`, depth + 1)
            : unknown(),
        )
      case 'Literal':
        return node.regex ? unknown() : node.value
      case 'TemplateLiteral':
        return node.expressions.length ? unknown() : node.quasis[0].value.cooked
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
      case 'FunctionDeclaration':
        return this.stub(node)
      case 'Identifier':
        return this.buildIdentifier(node, path, depth)
      case 'CallExpression':
        return translatedText(node) ?? unknown()
      default:
        return unknown()
    }
  }

  buildObject(node, path, depth) {
    const object = {}
    let run = null
    for (const property of node.properties) {
      const name = getKeyName(property)
      if (name == null || property.kind !== 'init') continue
      const propertyPath = path ? `${path}.${name}` : name
      object[name] = this.build(property.value, propertyPath, depth + 1)
      if (name === 'run') run = property
    }
    if (run && typeof object.run === 'string') {
      const method = {
        method: object.run,
        path: path ? `${path}.run` : 'run',
        line: run.loc.start.line,
      }
      // `args` or a form's layout give arguments the checker cannot read
      const isUnread = object.args !== undefined || object.form !== undefined
      const args = isUnread ? null : getRunArguments(object.input)
      this.methods.push({ ...method, arguments: args })
    }
    if (run && this.isBuiltString(run.value)) {
      const runPath = path ? `${path}.run` : 'run'
      this.dynamicMethods.push(getDynamicMethodProblem(runPath, run))
    }
    return object
  }

  // a name declared at the top of the script, such as a shared onChange function
  buildIdentifier(node, path, depth) {
    if (node.name === 'undefined') return undefined
    const declaration = this.declarations.get(node.name)
    return declaration ? this.build(declaration, path, depth + 1) : unknown()
  }

  // a template literal with expressions or a `+`, itself or through a top-level const;
  // any other unknown `run` may be a function
  isBuiltString(node) {
    const value =
      node.type === 'Identifier' ? this.declarations.get(node.name) : node
    if (value?.type === 'TemplateLiteral') return value.expressions.length > 0
    return value?.type === 'BinaryExpression' && value.operator === '+'
  }

  stub(node) {
    const stub = () => {}
    this.functions.set(stub, node)
    return stub
  }

  /** The line of a path, or of its nearest parent path. */
  getLine(path) {
    for (
      let current = path;
      current;
      current = current.replace(/\.?[^.]*$/, '')
    ) {
      if (this.lines.has(current)) return this.lines.get(current)
    }
    return undefined
  }
}

/** The stand-in as JSON: a function is "<fn>", an unknown value "<?>". */
export function toOutline(value) {
  if (Definition.isUnknown(value)) return '<?>'
  if (typeof value === 'function') return '<fn>'
  if (Array.isArray(value)) return value.map(toOutline)
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, toOutline(item)]),
    )
  }
  return value === undefined ? null : value
}

function getTopLevelDeclarations(program) {
  const declarations = new Map()
  for (const statement of program.body) {
    if (statement.type === 'FunctionDeclaration' && statement.id) {
      declarations.set(statement.id.name, statement)
    }
    if (statement.type !== 'VariableDeclaration' || statement.kind !== 'const')
      continue
    for (const declarator of statement.declarations) {
      if (declarator.id.type === 'Identifier' && declarator.init) {
        declarations.set(declarator.id.name, declarator.init)
      }
    }
  }
  return declarations
}

/** The keys of an object literal; not complete with a spread or a computed key. */
export function getObjectKeys(node) {
  const names = []
  let complete = true
  for (const property of node.properties) {
    const name = getKeyName(property)
    if (name == null) complete = false
    else names.push(name)
  }
  return { names, complete }
}

// a record's `run` path gets { doctype, name, ...input values } (toAction in
// ../items.js); a list key's `runSends` replaces engine (check.js)
function getRunArguments(input) {
  const engine = ['doctype', 'name']
  if (input === undefined) return { names: [], complete: true, engine }
  const fields = Array.isArray(input) ? input : []
  const isReadable = (field) =>
    field &&
    typeof field === 'object' &&
    ['string', 'undefined'].includes(typeof field.fieldname)
  const names = fields
    .filter(isReadable)
    .flatMap((field) => field.fieldname ?? [])
  return {
    names,
    complete: Array.isArray(input) && fields.every(isReadable),
    engine,
  }
}

export function getKeyName(property) {
  if (property.type !== 'Property') return null
  if (!property.computed && property.key.type === 'Identifier')
    return property.key.name
  if (property.key.type === 'Literal') return String(property.key.value)
  return null
}

// __('Label') is the label's text
function translatedText(node) {
  const [first] = node.arguments
  const isTranslation =
    node.callee.type === 'Identifier' && node.callee.name === '__'
  return isTranslation &&
    first?.type === 'Literal' &&
    typeof first.value === 'string'
    ? first.value
    : null
}

/** A warning for a method name built at run time, which the checker cannot look up. */
export function getDynamicMethodProblem(path, node) {
  const message = `The method name of ${path} is built at run time, so it cannot be checked: use a string literal`
  return {
    path,
    code: 'dynamic_method',
    message,
    line: node.loc.start.line,
  }
}

function unknown() {
  const stub = () => {}
  stub[UNKNOWN] = true
  return stub
}
