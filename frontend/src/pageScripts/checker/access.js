import {
  getDynamicMethodProblem,
  getKeyName,
  getObjectKeys,
} from './definition'

const SKIPPED_KEYS = new Set(['parent', 'loc', 'start', 'end', 'type'])
const TABLE_COMMANDS = new Set(['rows', 'addRow', 'removeRow'])
const FIELD_COMMANDS = new Set(['setError', 'focus'])
// set in a scope inside a function that gives a property its value: that property's path
const VALUE_PATH = Symbol('value path')
// set in a scope inside a column's function: the column's fieldname, which its rows load
const COLUMN = Symbol('column')

/**
 * Checks what handlers and properties do with `page`: unknown commands,
 * assignments to `page`, fieldnames read or written on `page.doc` that the
 * doctype lacks, the method paths of literal `page.call('a.b')` with the keys
 * of a literal argument object (a warning when the path is not a literal), literal tab names of `page.tabs.activate`,
 * and promises in a function that gives a property its value. A function's
 * parameters are as `functionParams` names them (`page` first unless the
 * schema says otherwise, such as `(value, row)` for a column's format), and
 * any parameter named `page` is `page`; `const doc = page.doc` and
 * `({ doc }) =>` follow. On a list, `page` names of another view are refused,
 * and with `rowFields` (what every row loads, plus `fetch`), a `row.<field>`
 * read of another field is refused: the row does not have it. `commands` are
 * the installed apps' declarations by app: `page.<app>.<command>` must be one,
 * on a view it works on, with one object of the named arguments its `args`
 * lists. An app in `otherApps` is on the bench but not installed.
 */
export class AccessChecker {
  constructor({
    schema,
    doctype,
    docFields,
    tables,
    tabs,
    functionParams,
    valueFunctions,
    rowFields,
    listFields,
    commands = {},
    otherApps = [],
    report,
  }) {
    this.schema = schema
    this.page = schema.pageSpec
    this.doctype = doctype
    this.docFields = new Set(docFields)
    this.tables = new Set(tables)
    this.tabs = tabs
    this.functionParams = functionParams
    this.valueFunctions = valueFunctions
    this.rowFields = rowFields && new Set(rowFields)
    this.listFields = new Set(listFields)
    this.commands = commands
    this.otherApps = otherApps
    this.report = report
    this.promiseCommands = new Set(
      Object.entries(this.page.signatures)
        .filter(([, signature]) => signature.includes('promise'))
        .map(([name]) => name),
    )
    this.methods = []
    this.topNames = new Set([
      ...this.page.reads,
      ...Object.keys(this.page.groups),
      ...this.page.commands,
      ...Object.keys(commands),
    ])
  }

  check(program) {
    this.walk(program, null, new Map())
    return this.methods
  }

  walk(node, parent, scope) {
    node.parent = parent
    if (isFunction(node)) return this.walkFunction(node, scope)
    if (node.type === 'VariableDeclarator')
      return this.walkDeclarator(node, scope)
    if (scope.has(VALUE_PATH)) this.checkPromise(node, scope)
    if (node.type === 'MemberExpression' && node.object.type === 'Identifier') {
      this.checkMember(node, scope.get(node.object.name), scope)
    }
    this.walkChildren(node, scope)
  }

  walkChildren(node, scope) {
    for (const [key, value] of Object.entries(node)) {
      if (SKIPPED_KEYS.has(key) || !value || typeof value !== 'object') continue
      for (const child of [].concat(value)) {
        if (child && typeof child.type === 'string')
          this.walk(child, node, scope)
      }
    }
  }

  walkFunction(node, outer) {
    const scope = new Map(outer)
    const { args = [], column } = this.functionParams.get(node) || {}
    node.params.forEach((param, index) => {
      const role = getName(param) === 'page' ? 'page' : args[index]
      this.bindParam(role, param, scope)
    })
    if (node.id) scope.set(node.id.name, 'other')
    if (column) scope.set(COLUMN, column)
    const path = this.valueFunctions.get(node)
    const value = path && { path, hasPage: args.includes('page') }
    if (value && node.async) {
      this.problem(
        path,
        'promise_in_value',
        getPromiseMessage(value, 'an async function returns'),
        node,
      )
    } else if (value) {
      scope.set(VALUE_PATH, value)
    }
    this.walk(node.body, node, scope)
  }

  bindParam(role, param, scope) {
    if (role === 'page') return this.bindPage(param, scope)
    if (role === 'row' && this.rowFields) return this.bindRow(param, scope)
    if (role === 'props' && this.rowFields) return this.bindProps(param, scope)
    bindOther(param, scope)
  }

  // `row`, or `{ status }` taken from it
  bindRow(param, scope) {
    const target = param.type === 'AssignmentPattern' ? param.left : param
    if (target.type === 'Identifier') return scope.set(target.name, 'row')
    if (target.type === 'ObjectPattern') {
      for (const property of target.properties)
        this.checkRowField(getKeyName(property), property, 'error', scope)
    }
    bindOther(target, scope)
  }

  // a render's `{ row, value }`, or `props` for `props.row`
  bindProps(param, scope) {
    if (param.type === 'Identifier') return scope.set(param.name, 'props')
    if (param.type !== 'ObjectPattern') return bindOther(param, scope)
    for (const property of param.properties) {
      if (getKeyName(property) === 'row' && property.value)
        this.bindRow(property.value, scope)
      else bindOther(property.value || property, scope)
    }
  }

  // a value function runs on every redraw and must return its value, never a promise
  checkPromise(node, scope) {
    const value = scope.get(VALUE_PATH)
    if (node.type === 'AwaitExpression') {
      return this.problem(
        value.path,
        'promise_in_value',
        getPromiseMessage(value, 'await waits on'),
        node,
      )
    }
    if (node.type !== 'CallExpression') return
    const command = this.getPageCommand(node.callee, scope)
    if (this.promiseCommands.has(command)) {
      this.problem(
        value.path,
        'promise_in_value',
        getPromiseMessage(value, `page.${command} returns`),
        node,
      )
    }
  }

  // `call` for page.call, `dialog.form` for page.dialog.form
  getPageCommand(callee, scope) {
    if (callee.type !== 'MemberExpression') return null
    const { object } = callee
    if (object.type === 'Identifier' && scope.get(object.name) === 'page')
      return getMemberName(callee)
    if (
      object.type !== 'MemberExpression' ||
      object.object.type !== 'Identifier'
    )
      return null
    if (scope.get(object.object.name) !== 'page') return null
    return `${getMemberName(object)}.${getMemberName(callee)}`
  }

  walkDeclarator(node, scope) {
    if (node.init) this.walk(node.init, node, scope)
    const source = this.getKind(node.init, scope)
    if (source === 'page') return this.bindPage(node.id, scope)
    if (source === 'row') return this.bindRow(node.id, scope)
    if (source === 'doc' && node.id.type === 'ObjectPattern') {
      for (const property of node.id.properties)
        this.checkField(getKeyName(property), property, 'error')
    }
    if (source === 'doc' && node.id.type === 'Identifier')
      return scope.set(node.id.name, 'doc')
    bindOther(node.id, scope)
  }

  // `page`, or `{ doc, call }` taken from it
  bindPage(param, scope) {
    const target = param.type === 'AssignmentPattern' ? param.left : param
    if (target.type === 'Identifier') return scope.set(target.name, 'page')
    if (target.type !== 'ObjectPattern') return bindOther(target, scope)
    for (const property of target.properties) {
      const name = getKeyName(property)
      const isKnown = name != null && this.checkPageName(name, property)
      const value =
        property.value?.type === 'AssignmentPattern'
          ? property.value.left
          : property.value
      if (name === 'doc' && isKnown && value?.type === 'Identifier')
        scope.set(value.name, 'doc')
      else if (value) bindOther(value, scope)
    }
  }

  getKind(node, scope) {
    if (node?.type === 'Identifier') return scope.get(node.name)
    const isPageDoc =
      node?.type === 'MemberExpression' && getMemberName(node) === 'doc'
    return isPageDoc && this.getKind(node.object, scope) === 'page'
      ? 'doc'
      : undefined
  }

  checkMember(node, kind, scope) {
    if (kind === 'doc')
      return this.checkField(getMemberName(node), node, accessLevel(node))
    if (kind === 'row')
      return this.checkRowField(
        getMemberName(node),
        node,
        accessLevel(node),
        scope,
      )
    if (kind === 'props') return this.checkPropsRow(node, scope)
    if (kind !== 'page') return
    const name = getMemberName(node)
    if (name == null) return
    const { parent } = node
    if (parent.type === 'AssignmentExpression' && parent.left === node) {
      const message = `'page.${name}' cannot be set; keep data in page.state`
      return this.problem(`page.${name}`, 'unknown_command', message, node)
    }
    const next =
      parent.type === 'MemberExpression' && parent.object === node
        ? parent
        : null
    if (!this.checkPageName(name, node, next)) return
    if (name === 'doc' && next)
      return this.checkField(getMemberName(next), next, accessLevel(next))
    if (this.page.groups[name] && next)
      return this.checkGroupCommand(name, next)
    if (Object.hasOwn(this.commands, name) && next)
      return this.checkAppCommand(name, next)
    if (parent.type === 'CallExpression' && parent.callee === node)
      this.checkCall(name, parent)
  }

  checkPageName(name, node, next = null) {
    if (this.topNames.has(name)) return true
    const known = [...this.page.reads, ...this.page.commands]
    if (this.schema.getOtherViewName(name)) {
      // `page.tabs.activate`, as the runtime reports it
      const command =
        this.schema.json.page.groups[name] && next && getMemberName(next)
      const path = command ? `page.${name}.${command}` : `page.${name}`
      const message = `'${path}' is not on a ${this.schema.view} page`
      this.problem(path, 'not_on_page', message, node, known, 'error')
      return false
    }
    const message = this.otherApps.includes(name)
      ? `page.${name}: the ${name} app is not installed on this site`
      : `Unknown page command '${name}'`
    this.problem(`page.${name}`, 'unknown_command', message, node, [
      ...known,
      ...Object.keys(this.commands),
    ])
    return false
  }

  // `page.<app>.<command>(args)`: a command of the app, on this view, with its named arguments
  checkAppCommand(app, node) {
    const name = getMemberName(node)
    if (name == null) return
    const commands = this.commands[app]
    const path = `page.${app}.${name}`
    if (!Object.hasOwn(commands, name)) {
      const names = Object.keys(commands)
      const message = `${path} does not exist; page.${app} has ${names.join(', ') || 'no commands'}`
      const known = names.map((command) => `${app}.${command}`)
      return this.problem(path, 'unknown_command', message, node, known)
    }
    const command = commands[name]
    if (command.views && !command.views.includes(this.schema.view)) {
      const message = `${path} works on ${command.views.join(', ')} pages only`
      return this.problem(
        path,
        'not_on_page',
        message,
        node,
        undefined,
        'error',
      )
    }
    const call = node.parent
    if (call.type === 'CallExpression' && call.callee === node)
      this.checkCommandArguments(path, command.args, call)
  }

  checkCommandArguments(path, args, call) {
    const allowed = getArgumentNames(args)
    const [first, ...rest] = call.arguments
    const isObject = first?.type === 'ObjectExpression'
    if (rest.length || (first && !isObject && isCertainValue(first))) {
      const message = `${path} takes one object of named arguments: ${args}`
      return this.problem(path, 'method_arguments', message, call)
    }
    if (!isObject || !allowed) return
    for (const property of first.properties) {
      const key = getKeyName(property)
      if (key == null || allowed.includes(key)) continue
      const message = `${path}() has no argument '${key}'; it takes ${args}`
      this.problem(path, 'method_arguments', message, property, allowed)
    }
  }

  checkGroupCommand(group, node) {
    const name = getMemberName(node)
    const names = this.page.groups[group]
    if (name == null) return
    if (!names.includes(name)) {
      const known = names.map((command) => `${group}.${command}`)
      const message = `Unknown page command '${group}.${name}'`
      return this.problem(
        `page.${group}.${name}`,
        'unknown_command',
        message,
        node,
        known,
      )
    }
    const call = node.parent
    if (call.type !== 'CallExpression' || call.callee !== node) return
    if (group === 'fields' && FIELD_COMMANDS.has(name) && !isInFormHook(call))
      this.checkField(getLiteral(call.arguments[0]), call, 'error')
    if (group === 'tabs' && name === 'activate')
      this.checkTab(getLiteral(call.arguments[0]), call)
  }

  checkTab(name, call) {
    const { desktop, phoneOnly } = this.tabs
    if (name == null || desktop.includes(name)) return
    const isPhoneTab = phoneOnly.includes(name)
    if (isPhoneTab && isUnderPhoneTest(call)) return
    const tabs = `Tabs: ${desktop.join(', ')}; the context's doc says which tab shows a field.`
    const message = isPhoneTab
      ? `'${name}' is a tab on a phone only; a desktop has no '${name}' tab. ${tabs}`
      : `No tab '${name}' on the ${this.doctype} page. ${tabs}`
    this.problem('page.tabs.activate', 'unknown_tab', message, call, desktop)
  }

  checkCall(name, call) {
    const first = getLiteral(call.arguments[0])
    if (name === 'call' && first == null && call.arguments[0])
      this.report(getDynamicMethodProblem('page.call', call))
    if (name === 'call' && first) {
      const method = {
        method: first,
        path: 'page.call',
        line: call.loc.start.line,
      }
      this.methods.push({
        ...method,
        arguments: getCallArguments(call.arguments[1]),
      })
    }
    if (TABLE_COMMANDS.has(name) && first && !this.tables.has(first)) {
      const message = `'${first}' is not a table of this doctype`
      this.problem(
        `page.${name}`,
        'unknown_field',
        message,
        call,
        [...this.tables],
        'error',
      )
    }
  }

  // `props.row.<field>` in a render
  checkPropsRow(node, scope) {
    const { parent } = node
    const isRowRead =
      getMemberName(node) === 'row' &&
      parent.type === 'MemberExpression' &&
      parent.object === node
    if (isRowRead)
      this.checkRowField(
        getMemberName(parent),
        parent,
        accessLevel(parent),
        scope,
      )
  }

  // a row holds the fields every row loads, `fetch`, and a column's own field
  checkRowField(name, node, level, scope) {
    if (name == null || name.startsWith('__') || this.rowFields.has(name))
      return
    if (scope.get(COLUMN) === name) return
    if (!this.listFields.has(name)) {
      const message = `${this.doctype} has no field '${name}'`
      return this.problem(
        `row.${name}`,
        'unknown_field',
        message,
        node,
        undefined,
        level,
      )
    }
    const where =
      this.schema.view === 'Kanban'
        ? `to fetch in the ${this.doctype} List page script; the board loads the List script's fetch`
        : `to fetch: fetch: ['${name}']`
    const message = `row.${name} is undefined: a row loads only the list's default fields and fetch. Add '${name}' ${where}.`
    this.problem(`row.${name}`, 'not_fetched', message, node, undefined, level)
  }

  checkField(name, node, level) {
    if (name == null || this.docFields.has(name) || name.startsWith('__'))
      return
    const message = `${this.doctype} has no field '${name}'`
    this.problem(
      `page.doc.${name}`,
      'unknown_field',
      message,
      node,
      undefined,
      level,
    )
  }

  problem(path, code, message, node, known, level) {
    this.report({
      path,
      code,
      message,
      known,
      level,
      line: node.loc.start.line,
    })
  }
}

// `({number, medium?})` gives ['number', 'medium'], `()` none; null when it cannot be read
function getArgumentNames(args) {
  const match =
    typeof args === 'string' && args.match(/^\(\s*(?:\{([^}]*)\})?\s*\)$/)
  if (!match) return null
  return (match[1] || '')
    .split(',')
    .map((name) => name.trim().split(/[?=:\s]/)[0])
    .filter(Boolean)
}

// a value that is not an object, whatever the script does: a literal, a template, an array
function isCertainValue(node) {
  return ['Literal', 'TemplateLiteral', 'ArrayExpression'].includes(node.type)
}

// the names `page.call(path, args)` sends, when args is absent or an object literal
function getCallArguments(node) {
  if (!node) return { names: [], complete: true }
  return node.type === 'ObjectExpression' ? getObjectKeys(node) : undefined
}

function getPromiseMessage({ path, hasPage }, what) {
  const property = path.split('.').pop()
  const instead = hasPage
    ? `Load the data in onOpen (and in onChange of a field it depends on), keep it in page.state, ` +
      `and read page.state here, such as hidden: (page) => !page.state.allowed.`
    : `Read the row instead, and add the fields it needs to fetch.`
  return (
    `'${property}' must return its value at once, but ${what} a promise, and a promise is always truthy. ` +
    instead
  )
}

// inside an action's hook when the action has a form: page.fields are the
// form's, of form.doctype, not the page's. A patch of an earlier action (no
// run of its own, as a site script's on CRM's Create Lead) may have its form
// there, so its hooks are not checked against the page's fields either.
function isInFormHook(node) {
  for (let child = node; child.parent; child = child.parent) {
    const item = child.parent
    if (child.type !== 'Property' || item.type !== 'ObjectExpression') continue
    const has = (name) => item.properties.some((p) => p.key?.name === name)
    const mayHaveForm = has('form') || !has('run')
    if (mayHaveForm && ['beforeRun', 'defaults'].includes(child.key?.name))
      return true
  }
  return false
}

// inside `if (page.isPhone)`, `page.isPhone ? … : …` or `page.isPhone && …`
function isUnderPhoneTest(node) {
  for (
    let child = node;
    child.parent && !isFunction(child);
    child = child.parent
  ) {
    const parent = child.parent
    const test = parent.type === 'LogicalExpression' ? parent.left : parent.test
    if (test && test !== child && mentions(test, 'isPhone')) return true
  }
  return false
}

function mentions(node, name) {
  if (node.type === 'Identifier') return node.name === name
  if (node.type === 'MemberExpression' && getMemberName(node) === name)
    return true
  return Object.entries(node).some(
    ([key, value]) =>
      !SKIPPED_KEYS.has(key) &&
      []
        .concat(value)
        .some(
          (child) =>
            child && typeof child.type === 'string' && mentions(child, name),
        ),
  )
}

function bindOther(pattern, scope) {
  for (const name of getPatternNames(pattern)) scope.set(name, 'other')
}

function getPatternNames(pattern) {
  if (!pattern) return []
  switch (pattern.type) {
    case 'Identifier':
      return [pattern.name]
    case 'AssignmentPattern':
      return getPatternNames(pattern.left)
    case 'RestElement':
      return getPatternNames(pattern.argument)
    case 'ArrayPattern':
      return pattern.elements.flatMap(getPatternNames)
    case 'ObjectPattern':
      return pattern.properties.flatMap((p) =>
        getPatternNames(p.type === 'RestElement' ? p : p.value),
      )
    default:
      return []
  }
}

function getName(param) {
  const target = param.type === 'AssignmentPattern' ? param.left : param
  return target.type === 'Identifier' ? target.name : null
}

function getMemberName(node) {
  if (!node.computed) return node.property.name
  return getLiteral(node.property)
}

// a string literal, or a template literal with no expressions
function getLiteral(node) {
  if (node?.type === 'TemplateLiteral' && !node.expressions.length)
    return node.quasis[0].value.cooked
  return node?.type === 'Literal' && typeof node.value === 'string'
    ? node.value
    : null
}

// `page.doc.x` is certain; `page.doc['x']` may be a name built on purpose
function accessLevel(node) {
  return node.computed ? 'warning' : 'error'
}

function isFunction(node) {
  return [
    'FunctionDeclaration',
    'FunctionExpression',
    'ArrowFunctionExpression',
  ].includes(node.type)
}
