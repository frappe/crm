import { effectScope, shallowReactive, toRaw, watchEffect } from 'vue'
import { joinClicks, ownItems } from './items'

// per view: item lists merged by name, name lists, single values, field overrides
const VIEW_STORES = {
  Form: {
    lists: ['actions', 'quickActions', 'tabs', 'panelSections'],
    names: [
      'statuses',
      'activityTabs',
      'tabOrder',
      'panelSectionOrder',
      'quickActionOrder',
    ],
    values: ['timelineRows', 'body'],
    fields: true,
  },
  List: {
    lists: ['actions', 'rowActions', 'bulkActions', 'columns', 'switches'],
    names: ['fetch'],
    values: [
      'create',
      'emptyState',
      'rowTitle',
      'bulkEdit',
      'import',
      'pageFilterLabel',
      'autoReload',
    ],
  },
  Kanban: {
    lists: ['columns'],
    names: [],
    values: ['counts', 'cardActions'],
  },
  Cards: {
    lists: ['columns'],
    names: [],
    values: ['title', 'subtitle', 'body', 'bodyLines', 'footer'],
  },
}
// item lists whose merged items with `condition: false` the page never shows
const HIDDEN_DROPPED = ['actions']
// name lists where a later layer's names come first
const ORDER_STORES = ['tabOrder', 'panelSectionOrder', 'quickActionOrder']
const mergers = new WeakMap()

/**
 * Add a page script's stores (a computed, see `toStores`) to a page's
 * context for a view. One merger per page writes every page script's items
 * into the stores the page reads, after the items other scripts put there,
 * and puts them back when a class script replaces a store. A single value
 * (`create`, `timelineRows`, `body`) is the last page script's, until a class script sets
 * its own. An `isLast` layer, the user's own layout, stays after every
 * layer added later.
 */
export function addStoreLayer(
  context,
  stores,
  view = 'Form',
  name = null,
  { isLast = false } = {},
) {
  const raw = toRaw(context)
  if (!mergers.has(raw))
    mergers.set(raw, new StoreMerger(context, VIEW_STORES[view]))
  mergers.get(raw).add(stores, name, isLast)
}

/**
 * Put `stores` in place of the layer of the page script `name`, or add it
 * when the page has none of that name, as a script saved while the page is
 * open. Returns the layer it replaced.
 */
export function replaceStoreLayer(
  context,
  name,
  stores,
  view = 'Form',
  options = {},
) {
  const merger = mergers.get(toRaw(context))
  if (!merger) return addStoreLayer(context, stores, view, name, options)
  return merger.replace(name, stores, options.isLast)
}

class StoreMerger {
  constructor(context, storeNames) {
    this.context = context
    this.storeNames = storeNames
    this.layers = shallowReactive([])
    this.names = []
    this.hasLast = false
    this.lastNames = {}
    this.lastFields = {}
    this.lastValues = {}
    this.lastInputs = {}
    effectScope(true).run(() => watchEffect(() => this.merge()))
  }

  add(stores, name, isLast = false) {
    const at = this.hasLast ? this.layers.length - 1 : this.layers.length
    this.layers.splice(at, 0, stores)
    this.names.splice(at, 0, name)
    if (isLast) this.hasLast = true
  }

  replace(name, stores, isLast = false) {
    const index = this.names.indexOf(name)
    if (index === -1) return this.add(stores, name, isLast)
    const replaced = this.layers[index]
    this.layers[index] = stores
    return replaced
  }

  merge() {
    const stores = this.layers.map((layer) => layer.value)
    const { lists, names, values, fields } = this.storeNames
    for (const store of lists) this.mergeItems(store, stores)
    for (const store of names) this.mergeNames(store, stores)
    for (const store of values) this.mergeValue(store, stores)
    if (fields) this.mergeFields(stores)
  }

  mergeItems(store, stores) {
    const current = this.context[store] || []
    const others = current.filter((item) => !ownItems.has(toRaw(item)))
    let next = [
      ...others,
      ...mergeByName(
        stores.flatMap((s) => s[store]),
        store,
      ),
    ]
    if (HIDDEN_DROPPED.includes(store))
      next = next.filter((item) => item?.condition !== false)
    // a later layer's order wins: the site's scripts over the app's record.js
    const order = stores.toReversed().flatMap((s) => s.order?.[store] || [])
    if (order.length) next = moveToFront(next, order, store)
    if (!isSameList(current, next)) this.context[store] = next
  }

  mergeNames(store, stores) {
    const layers = ORDER_STORES.includes(store) ? stores.toReversed() : stores
    const ours = [...new Set(layers.flatMap((s) => s[store]))]
    const previous = this.lastNames[store] || []
    const current = this.context[store] || []
    const others = current.filter(
      (name) => !previous.includes(name) && !ours.includes(name),
    )
    this.lastNames[store] = ours
    const next = [...ours, ...others]
    if (!isSameList(current, next)) this.context[store] = next
  }

  mergeValue(store, stores) {
    const current = toRaw(this.context[store])
    // a class script set its own value after ours
    if (store in this.lastValues && current !== this.lastValues[store]) return
    const defined = stores.map((s) => s[store]).filter((v) => v !== undefined)
    if (!defined.length) return
    this.lastValues[store] = this.getValue(store, defined)
    if (current !== this.lastValues[store])
      this.context[store] = this.lastValues[store]
  }

  // the last layer's value; `create` joins its action layers (mergeCreate),
  // and stays the same object while its layers do
  getValue(store, defined) {
    const raw = defined.map((value) => toRaw(value))
    if (store !== 'create') return raw.at(-1)
    const last = this.lastInputs[store]
    if (last && isSameList(last.inputs, raw)) return last.value
    const value = mergeCreate(raw)
    this.lastInputs[store] = { inputs: raw, value }
    return value
  }

  // each property a page script set is its own; other scripts' properties stay
  mergeFields(stores) {
    const overrides = (this.context.fieldPropertyOverrides ||= {})
    const next = Object.assign({}, ...stores.map((s) => s.fields))
    for (const [field, properties] of Object.entries(this.lastFields)) {
      for (const property of Object.keys(properties)) {
        if (next[field]?.[property] === undefined && overrides[field])
          delete overrides[field][property]
      }
    }
    for (const [field, properties] of Object.entries(next)) {
      const target = (overrides[field] ||= {})
      for (const [property, value] of Object.entries(properties)) {
        if (value === undefined) delete target[property]
        else if (target[property] !== value) target[property] = value
      }
    }
    this.lastFields = next
  }
}

// a later page script's item of the same name patches an earlier one's; an
// action's click keeps both layers, so each one's hooks run
function mergeByName(items, store) {
  const byName = new Map()
  for (const item of items) {
    const name = keyOf(item, store)
    const earlier = byName.get(name)
    if (!earlier) {
      byName.set(name, item)
      continue
    }
    const merged = { ...earlier, ...item }
    if (earlier.onClick || item.onClick)
      merged.onClick = joinClicks(earlier.onClick, item.onClick)
    byName.set(name, ownCopy(merged))
  }
  return [...byName.values()]
}

/**
 * List `create` from every layer's: an action's layers join, so each one's
 * hooks run; a function or `{ component }` replaces what came before, and a
 * later layer's hooks run on a component's dialog values (`defaults`) only.
 * Hooks after a function do nothing: it replaces the whole action.
 */
export function mergeCreate(values) {
  let merged
  for (const value of values) {
    const layers = value?.actionLayers
    if (!layers || !merged || hasOwnRun(layers)) merged = value
    else if (typeof merged === 'object')
      merged = {
        ...merged,
        actionLayers: [...(merged.actionLayers || []), ...layers],
      }
  }
  return merged
}

function hasOwnRun(layers) {
  return layers.some(({ item }) => item.run !== undefined || item.form)
}

function moveToFront(items, order, store) {
  const first = order
    .map((name) => items.find((item) => keyOf(item, store) === name))
    .filter(Boolean)
  return [...new Set([...first, ...items])]
}

function keyOf(item, store) {
  if (store === 'quickActions') return item?.key
  return store === 'columns' ? item?.fieldname : item?.name
}

function ownCopy(item) {
  ownItems.add(item)
  return item
}

function isSameList(a, b) {
  return (
    a.length === b.length && a.every((item, i) => toRaw(item) === toRaw(b[i]))
  )
}
