import { isBugError, runHandler } from './core/controller'

/** The action properties every layer's own function runs for, in layer order. */
export const HOOKS = ['defaults', 'beforeRun', 'afterRun']

/**
 * An action from its layers, `{ item, page, report, path }` in order (CRM's
 * file, then site scripts by priority): `hooks` holds each layer's
 * `defaults`, `beforeRun` and `afterRun` with that layer's page; any other
 * property is the last layer's that sets it, and `page`, `report` and `path`
 * are those of the layer that set `run`.
 */
export function mergeAction(layers) {
  const action = { hooks: { defaults: [], beforeRun: [], afterRun: [] } }
  for (const layer of layers) {
    for (const [key, value] of Object.entries(layer.item || {})) {
      if (value === undefined) continue
      if (HOOKS.includes(key)) action.hooks[key].push({ ...layer, fn: value })
      else action[key] = value
    }
    if (layer.item?.run !== undefined || !action.page) {
      action.page = layer.page
      action.report = layer.report
      action.path = layer.path
    }
  }
  return action
}

/** Whether a layer list has an action to run: a later layer may only set hooks. */
export function hasRun(layers) {
  return layers.some((layer) => layer.item?.run !== undefined)
}

/**
 * The form's starting values: `values` (where the action was opened, such as
 * a kanban column's `{ status }`), then what each layer's `defaults` adds.
 * A default whose field the layout lacks is still sent. `args` go to each
 * hook between `page` and the values, as to `run`: a row action's row.
 */
export function getDefaults(action, values = {}, args = []) {
  let defaults = { ...values }
  for (const hook of action.hooks.defaults) {
    let added
    try {
      added = hook.fn(hook.page, ...args, { ...defaults })
    } catch (error) {
      reportHook(hook, 'defaults', error)
      continue
    }
    if (added && typeof added === 'object') defaults = { ...defaults, ...added }
  }
  return defaults
}

/**
 * Run every layer's `beforeRun`, then `run`, and return what `run` returned.
 * A `beforeRun` throws to stop: the error goes to the caller, which shows it
 * (a `page.fields.setError` error marks its field). A throw that is a bug,
 * as a TypeError, is reported and does not stop, as in `beforeSave`.
 * `fields` is the open dialog's `page.fields`; `target` says what the action
 * runs on (see `toAction` in items.js).
 */
export async function submitAction(action, values, { fields, target = {} }) {
  for (const hook of action.hooks.beforeRun) {
    try {
      await hook.fn(
        withFields(hook.page, fields),
        ...(target.args || []),
        values,
      )
    } catch (error) {
      if (isBugError(error)) {
        reportHook(hook, 'beforeRun', error)
        continue
      }
      const stop = error instanceof Error ? error : new Error(String(error))
      stops.add(stop)
      throw stop
    }
  }
  return runAction(action, values, target)
}

// the errors a beforeRun threw to stop its action
const stops = new WeakSet()

/** Whether `error` is a `beforeRun`'s stop, not a failure of `run`. */
export function isStop(error) {
  return stops.has(error)
}

function runAction(action, values, { args = [], callArgs = {} }) {
  const { run, page } = action
  if (typeof run === 'function') return run(page, ...args, values)
  const params = action.args
    ? action.args(page, ...args, values)
    : { doctype: page.doctype, ...callArgs, ...values }
  return page.call(run, params)
}

/** Keep the user where they are: each `afterRun` gets its page with an `open` that does nothing. */
export function stayOnPage(action) {
  for (const hook of action.hooks.afterRun) {
    const page = hook.page
    hook.page = new Proxy(
      {},
      { get: (_, name) => (name === 'open' ? () => {} : page?.[name]) },
    )
  }
}

/** Run every layer's `afterRun` with `args` (a row action's row) and what `run` returned; a throw is reported. */
export async function runAfterRun(action, result, args = []) {
  for (const hook of action.hooks.afterRun) {
    await runHandler(
      hook.fn,
      `${hook.path}.afterRun`,
      [hook.page, ...args, result],
      hook.report,
    )
  }
}

/**
 * `form.existing` as `{ fieldname: section }`: the object form names the
 * layout section a "Choose existing" switch swaps for the Link field; the
 * list form swaps no section (null).
 */
export function normalizeExisting(existing) {
  if (!existing) return {}
  if (Array.isArray(existing))
    return Object.fromEntries(existing.map((name) => [name, null]))
  return existing
}

/**
 * The values `run` gets from a form with `existing`: a picked Link field
 * leaves out the fields of the section it swaps, an unpicked one leaves out
 * the Link field. `sections` maps a section to its fieldnames.
 */
export function getExistingValues(values, existing, picked, sections = {}) {
  const sent = { ...values }
  for (const [fieldname, section] of Object.entries(existing)) {
    if (!picked[fieldname]) {
      delete sent[fieldname]
      continue
    }
    for (const name of sections[section] || []) {
      if (name !== fieldname) delete sent[name]
    }
  }
  return sent
}

/**
 * What New does on a doctype whose list.js has no `create`: its Quick Entry
 * layout, `frappe.client.insert`, then `afterInsert(doc)`.
 */
export function getDefaultCreate(doctype, afterInsert) {
  return {
    form: { doctype, layout: 'Quick Entry' },
    run: 'frappe.client.insert',
    args: (page, values) => ({ doc: { doctype, ...values } }),
    afterRun: afterInsert ? (page, doc) => afterInsert(doc) : undefined,
  }
}

// a hook's `page.fields` is the open dialog's, on any view
function withFields(page, fields) {
  if (!fields || !page) return page
  return new Proxy(
    {},
    { get: (_, name) => (name === 'fields' ? fields : page[name]) },
  )
}

function reportHook(hook, name, error) {
  hook.report?.({
    path: `${hook.path}.${name}`,
    code: 'handler_failed',
    message: `failed: ${error?.message || error}`,
    error,
  })
}
