import { isPlainObject } from './validate'

// errors a script makes by mistake; in beforeSave they are reported and the save goes on
const BUG_ERRORS = [TypeError, ReferenceError, SyntaxError, RangeError]

/**
 * Controller-like objects for a page script's handlers, shaped as the class
 * runtime's controllers, so the record's existing hooks drive them: `onLoad`
 * runs `onOpen`, `onValidate` and `onBeforeCreate` run `beforeSave`, `onSave`
 * runs `afterSave`, a method per field runs its `onChange` or `onClick`, and
 * a child controller per table runs column changes and row adds and removes.
 * `childClasses` maps a Table fieldname to its child doctype's class name.
 * A handler that throws is reported; only a deliberate throw in `beforeSave`
 * (not a bug error) throws on, to stop the save.
 */
export function buildControllers(definition, options) {
  const { className, childClasses = {}, report } = options
  const run = (handler, path, args) => runHandler(handler, path, args, report)
  const parent = newController(className, false)
  parent.onLoad = () => run(definition.onOpen, 'onOpen', [options.page])
  parent.onValidate = () => runBeforeSave(definition.beforeSave, options)
  parent.onBeforeCreate = parent.onValidate
  parent.onSave = () => run(definition.afterSave, 'afterSave', [options.page])

  const children = {}
  const fields = isPlainObject(definition.fields) ? definition.fields : {}
  for (const [name, item] of Object.entries(fields)) {
    if (!isPlainObject(item)) continue
    const [table, column] = name.split('.')
    if (column) {
      addColumnHandler(
        getChild(children, table),
        table,
        column,
        item,
        options,
        run,
      )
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
    all[childClass] ||= newController(childClass, true)
    return all[childClass]
  }
}

function addFieldHandlers(parent, name, item, { page }, run) {
  const { onChange, onClick } = item
  if (!onChange && !onClick) return
  parent[name] = async function () {
    if (onClick) await run(onClick, `fields.${name}.onClick`, [page])
    if (onChange)
      await run(onChange, `fields.${name}.onChange`, [
        page,
        this.value,
        this.oldValue,
      ])
  }
}

function addColumnHandler(child, table, column, item, { page }, run) {
  if (!child || !item.onChange) return
  child[column] = async function () {
    const row = (page.doc?.[table] || []).find(
      (r) => r.idx === this.currentRowIdx,
    )
    await run(item.onChange, `fields.${table}.${column}.onChange`, [
      page,
      row,
      this.value,
      this.oldValue,
    ])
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

async function runBeforeSave(beforeSave, { page, report, onSaveStopped }) {
  if (typeof beforeSave !== 'function') return
  try {
    await beforeSave(page)
  } catch (error) {
    if (BUG_ERRORS.some((type) => error instanceof type)) {
      report({
        path: 'beforeSave',
        code: 'handler_failed',
        message: `failed: ${error.message}`,
        error,
      })
      return
    }
    onSaveStopped?.(error)
    throw error
  }
}

/** Run a handler; a throw or a rejection is reported, not passed on. */
export async function runHandler(handler, path, args, report) {
  if (typeof handler !== 'function') return undefined
  try {
    return await handler(...args)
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

function newController(className, isChild) {
  return {
    _className: className,
    _isChildDoctype: isChild,
    _isPageScript: true,
  }
}
