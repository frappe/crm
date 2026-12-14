import { isPlainObject } from './validate'

// errors a script makes by mistake; in beforeSave and onChange they are reported and the save or change goes on
const BUG_ERRORS = [TypeError, ReferenceError, SyntaxError, RangeError]

/**
 * Controller-like objects for a page script's handlers, shaped as the class
 * runtime's controllers, so the record's existing hooks drive them: `onLoad`
 * runs `onOpen`, `onValidate` and `onBeforeCreate` run `beforeSave`, `onSave`
 * runs `afterSave`, a method per field runs its `onChange` or `onClick`, and
 * a child controller per table runs column changes and row adds and removes.
 * `childClasses` maps a Table fieldname to its child doctype's class name.
 * A handler that throws is reported; only a deliberate throw in `beforeSave`
 * (not a bug error) throws on, to stop the save. A field's or a column's
 * `onChange` stops its change by returning false, or by a deliberate throw,
 * which `onStopped` shows. Each controller carries `scriptName`.
 */
export function buildControllers(definition, options) {
  const { className, childClasses = {}, report, scriptName } = options
  const run = (handler, path, args) => runHandler(handler, path, args, report)
  const newOwnController = (name, isChild) =>
    Object.assign(newController(name, isChild), { _scriptName: scriptName })
  const parent = newOwnController(className, false)
  parent.onLoad = () => run(definition.onOpen, 'onOpen', [options.page])
  parent.onValidate = () => runBeforeSave(definition.beforeSave, options)
  parent.onBeforeCreate = parent.onValidate
  parent.onSave = (changed = []) =>
    run(definition.afterSave, 'afterSave', [options.page, changed])

  const children = {}
  const fields = isPlainObject(definition.fields) ? definition.fields : {}
  for (const [name, item] of Object.entries(fields)) {
    if (!isPlainObject(item)) continue
    const [table, column] = name.split('.')
    if (column) {
      addColumnHandler(getChild(children, table), table, column, item, options)
    } else {
      addFieldHandlers(parent, name, item, options, run)
      if (item.onRowAdd || item.onRowRemove) {
        addRowHandlers(getChild(children, table), table, item, options, run)
      }
    }
  }
  return [parent, ...Object.values(children)]

  function getChild(all, table) {
    const childClass = childClasses[table]
    if (!childClass) {
      report({
        path: `fields.${table}`,
        code: 'unknown_field',
        message: `'${table}' is not a table of this doctype`,
      })
      return null
    }
    all[childClass] ||= newOwnController(childClass, true)
    return all[childClass]
  }
}

function addFieldHandlers(parent, name, item, options, run) {
  const { onChange, onClick } = item
  if (!onChange && !onClick) return
  parent[name] = async function () {
    const { page } = options
    if (onClick) await run(onClick, `fields.${name}.onClick`, [page])
    if (!onChange) return
    const { value, oldValue } = this
    await runOnChange(onChange, `fields.${name}`, [page, value, oldValue], {
      ...options,
      undo: () => (page.doc[name] = oldValue),
    })
  }
}

// a stopped change puts the old value back, so the record is not saved with it
async function runOnChange(onChange, path, args, { report, onStopped, undo }) {
  try {
    if ((await onChange(...args)) !== false) return
  } catch (error) {
    if (isBugError(error)) {
      reportFailure(report, `${path}.onChange`, error)
      return
    }
    onStopped?.(error)
  }
  undo()
}

function addColumnHandler(child, table, column, item, options) {
  if (!child || !item.onChange) return
  child[column] = async function () {
    const { page } = options
    const row = (page.doc?.[table] || []).find(
      (r) => r.idx === this.currentRowIdx,
    )
    const { value, oldValue } = this
    const args = [page, row, value, oldValue]
    await runOnChange(item.onChange, `fields.${table}.${column}`, args, {
      ...options,
      undo: () => row && (row[column] = oldValue),
    })
  }
}

function addRowHandlers(child, table, item, { page }, run) {
  if (!child) return
  if (item.onRowAdd) {
    child[`${table}_add`] = async function () {
      await run(item.onRowAdd, `fields.${table}.onRowAdd`, [page, this.value])
    }
  }
  if (item.onRowRemove) {
    child[`${table}_remove`] = async function () {
      for (const row of this.removedRows || []) {
        await run(item.onRowRemove, `fields.${table}.onRowRemove`, [page, row])
      }
    }
  }
}

async function runBeforeSave(beforeSave, { page, report, onStopped }) {
  if (typeof beforeSave !== 'function') return
  try {
    await beforeSave(page)
  } catch (error) {
    if (isBugError(error)) {
      reportFailure(report, 'beforeSave', error)
      return
    }
    onStopped?.(error)
    throw error
  }
}

/** Run a handler; a throw or a rejection is reported, not passed on. */
export async function runHandler(handler, path, args, report) {
  if (typeof handler !== 'function') return undefined
  try {
    return await handler(...args)
  } catch (error) {
    reportFailure(report, path, error)
    return undefined
  }
}

export function isBugError(error) {
  return BUG_ERRORS.some((type) => error instanceof type)
}

function reportFailure(report, path, error) {
  report({
    path,
    code: 'handler_failed',
    message: `failed: ${error?.message || error}`,
    error,
  })
}

function newController(className, isChild) {
  return {
    _className: className,
    _isChildDoctype: isChild,
    _isPageScript: true,
  }
}
