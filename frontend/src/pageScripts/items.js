import { runHandler } from './core/controller'
import { call, toast } from 'frappe-ui'
import { h, markRaw } from 'vue'

// store items the page scripts made, so a merge keeps every other script's items
export const ownItems = new WeakSet()

/**
 * A page script's description as the stores the record pages read: `actions`
 * (header), `quickActions`, `tabs`, `panelSections`, `statuses`, `tabOrder`,
 * `panelSectionOrder`, plus `order` for header and quick actions and `fields`
 * for the field property overrides. Hidden items are left out, except a hidden
 * built-in, which is kept as `condition: false` so the page drops it.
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
    actions: (description.header || [])
      .filter(isShown)
      .map((item) => own(toHeaderItem(item, action))),
    quickActions: (description.quickActions || [])
      .filter(
        (item) => isShown(item) || builtins('quickActions').includes(item.name),
      )
      .map((item) =>
        own(toQuickAction(item, action, builtinKey('quickActions', item.name))),
      ),
    tabs: (description.tabs || []).map((item) => own(toTab(item, report))),
    panelSections: (description.panelSections || []).map((item) =>
      own(toSection(item, report)),
    ),
    statuses: description.statuses || [],
    tabOrder: description.order?.tabs || [],
    panelSectionOrder: description.order?.panelSections || [],
    order: {
      actions: description.order?.header || [],
      quickActions: description.order?.quickActions || [],
    },
    fields: toFieldOverrides(description.fields || []),
  }
}

export function toHeaderItem(item, action) {
  const base = {
    name: item.name,
    label: item.label,
    icon: item.icon,
    disabled: Boolean(item.disabled),
  }
  if (!item.items?.length)
    return { ...base, onClick: action(item, `header.${item.name}.run`) }
  const items = item.items.filter(isShown).map((sub) => ({
    label: sub.label,
    icon: sub.icon,
    disabled: Boolean(sub.disabled),
    onClick: action(sub, `header.${item.name}.items.${sub.name}.run`),
  }))
  return { ...base, group: item.label, buttonLabel: item.label, items }
}

function toQuickAction(item, action, builtinKey) {
  if (builtinKey) {
    return {
      key: builtinKey,
      patch: true,
      condition: isShown(item),
      label: item.label,
      icon: item.icon,
    }
  }
  return {
    key: item.name,
    label: item.label,
    icon: item.icon,
    run: action(item, `quickActions.${item.name}.run`),
  }
}

function toTab(item, report) {
  const tab = {
    name: item.name,
    value: item.name,
    label: item.label,
    icon: item.icon,
  }
  // frappe-ui's Tabs calls a tab's condition, so it is a function
  if (item.hidden) tab.condition = () => false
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

function toFieldOverrides(items) {
  const overrides = {}
  for (const item of items) {
    const properties = {}
    for (const [property, value] of Object.entries(item)) {
      if (property === 'name' || typeof value === 'function') continue
      properties[FIELD_PROPERTY_NAMES[property] || property] = value
    }
    overrides[item.name] = properties
  }
  return overrides
}

/**
 * The click of an action: confirm, then the input dialog, then `run`.
 * `getTarget(...clickArgs)` says what the action runs on: `args` go to a
 * `run` function between `page` and the input values (a list row), and
 * `callArgs` to a path with the doctype and the input values (the record's
 * name). A path then reloads the page. A throw anywhere on the way is reported.
 */
export function toAction(item, path, context, getTarget) {
  return async (...clickArgs) => {
    if (item.disabled) return
    const target = getTarget(...clickArgs)
    const click = () => runAction(item, path, context, target)
    await runHandler(click, path, [], context.report)
  }
}

async function runAction(
  item,
  path,
  { page, report, doctype },
  { args = [], callArgs = {} },
) {
  if (
    item.confirm &&
    !(await page.dialog.confirm({ title: item.label, message: item.confirm }))
  )
    return
  let values = {}
  if (item.input?.length) {
    values = await page.dialog.form({ title: item.label, fields: item.input })
    if (!values) return
  }
  if (typeof item.run !== 'string')
    return runHandler(item.run, path, [page, ...args, values], report)
  try {
    await call(item.run, { doctype, ...callArgs, ...values })
  } catch (error) {
    toast.error(
      error?.messages?.[0] ||
        __('Could not run {0}', [item.label || item.name]),
    )
    report({
      path,
      code: 'handler_failed',
      message: `failed: ${error?.messages?.[0] || error}`,
      error,
    })
    return
  }
  await page.reload()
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
