import {
  HOOKS,
  getDefaults,
  hasRun,
  isStop,
  mergeAction,
  runAfterRun,
  submitAction,
} from './actions'
import { runHandler } from './core/controller'
import { getActionShortcut } from './shortcutRules'
import { openActionForm } from '@/utils/actionForm'
import { toast } from 'frappe-ui'
import { h, markRaw } from 'vue'

// store items the page scripts made, so a merge keeps every other script's items
export const ownItems = new WeakSet()

/**
 * A page script's description as the stores the record pages read: `actions`
 * (header), `quickActions`, `tabs`, `panelSections`, `statuses`,
 * `activityTabs`, `timelineRows`, `body`, `tabOrder`, `panelSectionOrder`,
 * `quickActionOrder` (built-in actions too, by their page key), plus
 * `order` for header and quick actions and `fields` for the field property
 * overrides. The properties only CRM's own files set pass through as set. A
 * hidden quick action is kept as `condition: false`, so the page drops it and
 * the Arrange page still lists it. A hidden header action is kept as
 * `condition: false` too, so it hides an earlier script's action of its name;
 * the merge leaves it out.
 */
export function toStores(description, { schema, page, report, doctype }) {
  const action = (item, path) =>
    toAction(item, path, { page, report, doctype }, () => ({
      callArgs: { name: page.doc?.name },
    }))
  const builtins = (key) => schema.getBuiltinNames(key)
  const builtinKey = (key, name) =>
    builtins(key).includes(name) && schema.getBuiltinKey(key, name)
  return {
    actions: (description.header || []).map((item) =>
      own(toHeaderItem(item, action)),
    ),
    quickActions: (description.quickActions || []).map((item) =>
      own(toQuickAction(item, action, builtinKey('quickActions', item.name))),
    ),
    tabs: (description.tabs || []).map((item) => own(toTab(item, report))),
    panelSections: (description.panelSections || []).map((item) =>
      own(toSection(item, report)),
    ),
    statuses: description.statuses || [],
    activityTabs: description.activityTabs || [],
    timelineRows: description.timelineRows,
    body: description.body,
    tabOrder: description.order?.tabs || [],
    panelSectionOrder: description.order?.panelSections || [],
    quickActionOrder: (description.order?.quickActions || []).map(
      (name) => builtinKey('quickActions', name) || name,
    ),
    order: {
      actions: description.order?.header || [],
      quickActions: description.order?.quickActions || [],
    },
    fields: toFieldOverrides(description.fields || [], schema),
  }
}

// properties CRM's own files set, which the page reads as they are
const APP_PROPERTIES = {
  header: ['tooltip', 'primary', 'component', 'props', 'commands'],
  quickAction: ['shortLabel', 'component', 'props'],
  tab: ['component', 'props', 'action', 'menuItem'],
  section: [
    'title',
    'component',
    'props',
    'phone',
    'glance',
    'count',
    'action',
    'commands',
    'shown',
  ],
}

function pick(item, names) {
  return Object.fromEntries(
    names
      .filter((name) => item[name] !== undefined)
      .map((name) => [name, item[name]]),
  )
}

// what a patch of an earlier script's action passes to its click, besides its hooks
const CLICK_PATCHES = ['dialogSize']

// an item with no run or items patches an earlier script's action of its name
// (record.js's Convert), so it sets only what it has; its hooks and
// dialogSize join the action's (joinClicks)
export function toHeaderItem(item, action) {
  const base = withoutEmpty({
    name: item.name,
    label: item.label,
    icon: item.icon,
    disabled: item.disabled === undefined ? undefined : Boolean(item.disabled),
    condition: item.hidden === undefined ? undefined : isShown(item),
    shortcut: getActionShortcut(item.shortcut),
    ...pick(item, APP_PROPERTIES.header),
  })
  if (!item.items?.length && !item.run) {
    if (![...HOOKS, ...CLICK_PATCHES].some((key) => item[key])) return base
    return { ...base, onClick: action(item, `header.${item.name}.run`) }
  }
  if (!item.items?.length)
    return { ...base, onClick: action(item, `header.${item.name}.run`) }
  const items = item.items.filter(isShown).map((sub) => ({
    label: sub.label,
    icon: sub.icon,
    disabled: Boolean(sub.disabled),
    shortcut: getActionShortcut(sub.shortcut),
    onClick: action(sub, `header.${item.name}.items.${sub.name}.run`),
  }))
  return { ...base, group: item.label, buttonLabel: item.label, items }
}

function toQuickAction(item, action, builtinKey) {
  if (builtinKey) {
    return {
      key: builtinKey,
      patch: true,
      condition: item.hidden === undefined ? undefined : isShown(item),
      label: item.label,
      icon: item.icon,
    }
  }
  // an item may only hide or show an earlier script's action of its name
  return withoutEmpty({
    key: item.name,
    label: item.label,
    icon: item.icon,
    condition: item.hidden === undefined ? undefined : isShown(item),
    shortcut: getActionShortcut(item.shortcut),
    ...pick(item, APP_PROPERTIES.quickAction),
    run: item.run ? action(item, `quickActions.${item.name}.run`) : undefined,
  })
}

function toTab(item, report) {
  const tab = {
    name: item.name,
    value: item.name,
    label: item.label,
    icon: item.icon,
    ...pick(item, APP_PROPERTIES.tab),
  }
  // frappe-ui's Tabs calls a tab's condition, so it is a function
  if (item.hidden) tab.condition = () => false
  // shows a built-in tab that is off by default, as a desktop's Comments
  if (item.hidden === false) tab.show = true
  if (item.linkedList) tab.linkedList = item.linkedList
  if (item.render)
    tab.component = getRenderComponent(
      item.render,
      'tab',
      report,
      `tabs.${item.name}.render`,
    )
  return withoutEmpty(tab)
}

function toSection(item, report) {
  const section = {
    name: item.name,
    label: item.label,
    icon: item.icon,
    opened: item.opened,
    collapsed: item.collapsed,
    sticky: item.sticky,
    ...pick(item, APP_PROPERTIES.section),
  }
  if (item.hidden != null) section.condition = !item.hidden
  if (item.linkedList) section.linkedList = item.linkedList
  if (item.render)
    section.component = getRenderComponent(
      item.render,
      'section',
      report,
      `panelSections.${item.name}.render`,
    )
  return withoutEmpty(section)
}

const FIELD_PROPERTY_NAMES = { filters: 'link_filters' }

// a handler runs from the record's hooks; any other property, a function
// such as an app file's create too, is the field's
function toFieldOverrides(items, schema) {
  const overrides = {}
  for (const item of items) {
    const properties = {}
    for (const [property, value] of Object.entries(item)) {
      if (property === 'name' || schema.getProperty('field', property)?.handler)
        continue
      properties[FIELD_PROPERTY_NAMES[property] || property] = value
    }
    overrides[item.name] = properties
  }
  return overrides
}

/**
 * The click of an action: confirm, the starting values (`defaults`), the
 * form (`form`) or the input dialog, `beforeRun`, `run`, then `afterRun`.
 * `getTarget(...clickArgs)` says what the action runs on: `args` go to a
 * `run` function between `page` and the values (a list row), and
 * `callArgs` to a path with the doctype and the values (the record's
 * name). A path then reloads the page. A throw anywhere on the way is
 * reported. The click keeps its layers: a later script's item of the same
 * name joins them (joinClicks), so each layer's hooks run.
 */
export function toAction(item, path, context, getTarget) {
  const { page, report } = context
  const layer = { item, path: path.replace(/\.run$/, ''), page, report }
  return toLayeredClick([layer], getTarget)
}

function toLayeredClick(layers, getTarget) {
  const click = async (...clickArgs) => {
    const action = mergeAction(layers)
    if (action.disabled || !hasRun(layers)) return
    const run = () => runPageAction(action, { target: getTarget(...clickArgs) })
    await runHandler(run, `${action.path}.run`, [], action.report)
  }
  click.layers = layers
  click.getTarget = getTarget
  return click
}

/** One click from an earlier and a later layer's click of the same action. */
export function joinClicks(earlier, later) {
  if (!earlier?.layers || !later?.layers) return later || earlier
  return toLayeredClick([...earlier.layers, ...later.layers], later.getTarget)
}

/**
 * Run a merged action (see mergeAction). `values` are where it was opened,
 * such as a kanban column's `{ status }`; `reload: false` keeps the page as
 * it is after a path `run`, as a create that opens its record does. Resolves
 * `{ result }` once `run` ran, or nothing when the user closed or stopped it.
 */
export async function runPageAction(
  action,
  { values = {}, target = {}, reload = true } = {},
) {
  const { page } = action
  if (
    action.confirm &&
    !(await page.dialog.confirm({
      title: action.label,
      message: action.confirm,
    }))
  )
    return
  let defaults = getDefaults(action, values, target.args)
  let result
  if (action.form) {
    const done = await openActionForm({
      form: action.form,
      values: defaults,
      title: typeof action.label === 'string' ? action.label : '',
      size: action.dialogSize,
      submit: (formValues, fields) =>
        submitAction(action, formValues, { fields, target }).catch((error) => {
          // the form shows it; a run function's throw is reported too
          if (!isStop(error) && typeof action.run === 'function')
            reportFailure(action, error)
          throw error
        }),
    })
    if (!done) return
    result = done.result
  } else {
    if (action.input?.length) {
      defaults = await page.dialog.form({
        title: action.label,
        fields: action.input,
        defaults,
        size: action.dialogSize,
      })
      if (!defaults) return
    }
    try {
      result = await submitAction(action, defaults, { target })
    } catch (error) {
      reportStopped(action, error)
      return
    }
  }
  if (typeof action.run === 'string' && reload) await page.reload()
  await runAfterRun(action, result, target.args)
  return { result }
}

// a beforeRun's stop shows its message; a failed path shows and is reported;
// a run function's throw is reported, as any handler's
function reportStopped(action, error) {
  const message = error?.messages?.[0] || error?.message
  if (isStop(error)) return toast.error(message || String(error))
  if (typeof action.run === 'string')
    toast.error(
      message || __('Could not run {0}', [action.label || action.path]),
    )
  reportFailure(action, error)
}

function reportFailure(action, error) {
  action.report({
    path: `${action.path}.run`,
    code: 'handler_failed',
    message: `failed: ${error?.messages?.[0] || error?.message || error}`,
    error,
  })
}

// one component per render function, so a re-evaluation never remounts it
const renderComponents = new WeakMap()

export function getRenderComponent(render, key, report, path) {
  if (typeof render !== 'function') return undefined
  if (!renderComponents.has(render)) {
    renderComponents.set(
      render,
      markRaw({
        name: 'PageScriptRender',
        inheritAttrs: false,
        props: ['doctype', 'docname', 'doc', key],
        setup: (props) => () => {
          try {
            return render(h, props)
          } catch (error) {
            report({
              path,
              code: 'handler_failed',
              message: `failed: ${error?.message || error}`,
              error,
            })
            return null
          }
        },
      }),
    )
  }
  return renderComponents.get(render)
}

export function isShown(item) {
  return !item.hidden
}

export function own(item) {
  ownItems.add(item)
  return item
}

export function withoutEmpty(object) {
  return Object.fromEntries(
    Object.entries(object).filter(([, value]) => value !== undefined),
  )
}
