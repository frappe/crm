// The settings a class controller sets, per CRM Form Script view. Each name maps
// to the key on the page's context where the page reads it. New names follow
// desk v2; an old name keeps working and warns once per script. Documented in
// SCRIPTING.md.

const emptyList = () => []
const isList = (value) => Array.isArray(value)
const isObject = (value) =>
  Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/** The activity counts a kanban.js `counts` can name. */
export const KANBAN_COUNTS = ['emails', 'comments', 'notes', 'tasks']

const header = { store: 'actions', initial: emptyList, check: isList }
// v16 scripts assign their own list to `this.actions`; a store of its own keeps
// them from replacing the bundled header (a lead's Convert to deal)
const deprecatedActions = {
  store: 'legacyActions',
  initial: emptyList,
  check: isList,
  renamedTo: 'header',
}

const SETTINGS = {
  Form: {
    header,
    actions: deprecatedActions,
    statuses: { store: 'statuses', initial: emptyList, check: isList },
    tabs: { store: 'tabs', initial: emptyList, check: isList },
    tabOrder: { store: 'tabOrder', initial: emptyList, check: isList },
    panelSections: {
      store: 'panelSections',
      initial: emptyList,
      check: isList,
    },
    quickActions: { store: 'quickActions', initial: emptyList, check: isList },
    panelSectionOrder: {
      store: 'panelSectionOrder',
      initial: emptyList,
      check: isList,
    },
    timelineRows: {
      store: 'timelineRows',
      initial: () => ({}),
      check: isObject,
    },
    activityTabs: { store: 'activityTabs', initial: emptyList, check: isList },
  },
  List: {
    header,
    actions: deprecatedActions,
    columns: { store: 'columns', initial: emptyList, check: isList },
    rowActions: { store: 'rowActions', initial: emptyList, check: isList },
    bulkActions: { store: 'bulkActions', initial: emptyList, check: isList },
    create: { store: 'create', initial: () => null, check: isCreateFlow },
    // filters the user turns on or off from the list's ⋯ menu (utils/listSwitches)
    switches: { store: 'switches', initial: emptyList, check: isList },
    // (row) => a phone row's title, in place of the title field's value
    rowTitle: {
      store: 'rowTitle',
      initial: () => null,
      check: (value) => value == null || typeof value === 'function',
    },
    // the empty list's title, description and docs link
    emptyState: {
      store: 'emptyState',
      initial: () => null,
      check: (value) => value == null || isObject(value),
    },
    // false turns off the selection bar's Edit and Assign To, and Import
    bulkEdit: listSwitch('bulkEdit'),
    import: listSwitch('import'),
    // (filters) => the chip's text for the filters a link brought
    pageFilterLabel: {
      store: 'pageFilterLabel',
      initial: () => null,
      check: (value) => value == null || typeof value === 'function',
    },
    // { seconds, when(row) }: reload while a shown row passes `when`
    autoReload: {
      store: 'autoReload',
      initial: () => null,
      check: (value) => value == null || isObject(value),
    },
  },
  Kanban: {
    columns: { store: 'columns', initial: emptyList, check: isList },
    // the activity counts a card shows, in order; null shows the default ones
    counts: {
      store: 'counts',
      initial: () => null,
      check: isList,
      known: KANBAN_COUNTS,
    },
    // the record page's tabs the timeline holds; a card counts and adds to them
    activityTabs: { store: 'activityTabs', initial: emptyList, check: isList },
  },
  // cards.js: what a card of the Cards view shows (utils/cards.js)
  Cards: {
    columns: { store: 'columns', initial: emptyList, check: isList },
    title: cardValue('title'),
    subtitle: cardValue('subtitle'),
    body: cardValue('body'),
    bodyLines: cardValue('bodyLines'),
    footer: { store: 'footer', initial: () => null, check: isList },
  },
}

function listSwitch(store) {
  return {
    store,
    initial: () => null,
    check: (value) => value == null || typeof value === 'boolean',
  }
}

function cardValue(store) {
  return { store, initial: () => null, check: () => true }
}

// scripts already warned about an old name, per controller class
const warned = new WeakMap()

/** The header items of a page context: `header`, then the old `actions`. */
export function getHeaderItems(context) {
  return [...(context?.actions || []), ...(context?.legacyActions || [])]
}

/** A function, or a `{ component, props }` dialog the page mounts. */
export function isCreateFlow(value) {
  return (
    value == null || typeof value === 'function' || Boolean(value?.component)
  )
}

/** The context keys a view's settings store into, each with its initial value. */
export function getSettingStores(view) {
  const stores = {}
  for (const { store, initial } of Object.values(SETTINGS[view] || {})) {
    stores[store] = initial
  }
  return stores
}

/** Bind each setting of `view` on the class, unless the class defines it itself. */
export function defineSettings(FormClass, view) {
  for (const [name, setting] of Object.entries(SETTINGS[view] || {})) {
    if (Object.hasOwn(FormClass.prototype, name)) continue
    Object.defineProperty(FormClass.prototype, name, {
      configurable: true,
      enumerable: true,
      get() {
        return (
          this._originalDocumentContext?.[setting.store] ?? setting.initial()
        )
      },
      set(value) {
        setSetting(this, name, setting, value)
      },
    })
  }
}

function setSetting(instance, name, setting, value) {
  const context = instance._originalDocumentContext
  if (!context) {
    console.warn(`CRM Script: "${name}" set before the page context exists.`)
    return
  }
  if (setting.renamedTo) warnRenamed(instance.constructor, name, setting)
  if (!setting.check(value)) {
    console.warn(
      `CRM Script: "${name}" has the wrong type; it was reset.`,
      value,
    )
    context[setting.store] = setting.initial()
    return
  }
  context[setting.store] = setting.known
    ? dropUnknown(name, setting, value)
    : value
}

function dropUnknown(name, setting, value) {
  const unknown = value.filter((item) => !setting.known.includes(item))
  if (unknown.length) {
    console.warn(
      `CRM Script: "${name}" has unknown names; they were dropped.`,
      unknown,
    )
  }
  return value.filter((item) => setting.known.includes(item))
}

function warnRenamed(FormClass, name, setting) {
  const names = warned.get(FormClass) || new Set()
  if (names.has(name)) return
  names.add(name)
  warned.set(FormClass, names)
  console.warn(
    `CRM Script: "${name}" is deprecated in ${FormClass.name}, use "${setting.renamedTo}".`,
  )
}
