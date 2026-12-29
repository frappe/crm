import { effectScope, shallowReactive, toRaw, watchEffect } from 'vue'
import { ownItems } from './items'

const LIST_STORES = ['actions', 'quickActions', 'tabs', 'panelSections']
const NAME_STORES = ['statuses', 'tabOrder', 'panelSectionOrder']
const mergers = new WeakMap()

/**
 * Add a page script's stores (a computed, see `toStores`) to a record's
 * context. One merger per record writes every page script's items into the
 * stores the pages read, after the items other scripts put there, and puts
 * them back when a class script replaces a store.
 */
export function addStoreLayer(context, stores) {
  const raw = toRaw(context)
  if (!mergers.has(raw)) mergers.set(raw, new StoreMerger(context))
  mergers.get(raw).add(stores)
}

class StoreMerger {
  constructor(context) {
    this.context = context
    this.layers = shallowReactive([])
    this.lastNames = {}
    this.lastFields = {}
    effectScope(true).run(() => watchEffect(() => this.merge()))
  }

  add(stores) {
    this.layers.push(stores)
  }

  merge() {
    const stores = this.layers.map((layer) => layer.value)
    for (const store of LIST_STORES) this.mergeItems(store, stores)
    for (const store of NAME_STORES) this.mergeNames(store, stores)
    this.mergeFields(stores)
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
    const order = stores.flatMap((s) => s.order?.[store] || [])
    if (order.length) next = moveToFront(next, order, store)
    if (!isSameList(current, next)) this.context[store] = next
  }

  mergeNames(store, stores) {
    const ours = [...new Set(stores.flatMap((s) => s[store]))]
    const previous = this.lastNames[store] || []
    const current = this.context[store] || []
    const others = current.filter(
      (name) => !previous.includes(name) && !ours.includes(name),
    )
    this.lastNames[store] = ours
    const next = [...ours, ...others]
    if (!isSameList(current, next)) this.context[store] = next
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

// a later page script's item of the same name patches an earlier one's
function mergeByName(items, store) {
  const byName = new Map()
  for (const item of items) {
    const name = keyOf(item, store)
    byName.set(
      name,
      byName.has(name) ? ownCopy({ ...byName.get(name), ...item }) : item,
    )
  }
  return [...byName.values()]
}

function moveToFront(items, order, store) {
  const first = order
    .map((name) => items.find((item) => keyOf(item, store) === name))
    .filter(Boolean)
  return [...new Set([...first, ...items])]
}

function keyOf(item, store) {
  return store === 'quickActions' ? item?.key : item?.name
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
