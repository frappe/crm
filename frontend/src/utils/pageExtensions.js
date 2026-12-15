// How the generic pages apply what a doctype's scripts set: tab order, panel
// sections, cell overrides, row actions and header action groups. No page
// state, so tests need no page.
import { isMet } from '@/utils/formTabs'
import { spriteIcon } from '@/utils/spriteIcon'
import { markRaw, toRaw } from 'vue'

export const ROW_ACTIONS_FIELD = '_row_actions'
export const FILLER_FIELD = '_filler'

/** A component kept out of Vue's reactivity, as a script's settings are reactive. */
export function rawComponent(component) {
  return component ? markRaw(toRaw(component)) : component
}

/**
 * Move the tabs, panel sections or quick actions named in `order` (an item's
 * value, name or key, any case) to the front, in that order; the rest keep theirs. Unknown names
 * are skipped. As desk v2's `order(names)`.
 */
export function orderByName(items, order = []) {
  const keyOf = (item) => [item.value, item.name, item.key].map(lower)
  const first = []
  for (const name of order) {
    const item = items.find((i) => keyOf(i).includes(lower(name)))
    if (item && !first.includes(item)) first.push(item)
  }
  return [...first, ...items.filter((item) => !first.includes(item))]
}

/**
 * What the page header offers while a linkedList tab is open, from the linked
 * doctype's list permissions: 'menu' (New and Add existing), 'new', 'link'
 * (Add existing only), or null. Add existing needs the tab's `addExisting`.
 */
export function getLinkedListAction(permissions = {}, addExisting = false) {
  const canCreate = Boolean(permissions?.create)
  const canLink = Boolean(addExisting && permissions?.write)
  if (canCreate && canLink) return 'menu'
  if (canCreate) return 'new'
  return canLink ? 'link' : null
}

/**
 * Whether a linkedList offers Add existing: it sets `addExisting`, and links
 * by a Link field, not through a child table, where there is no one field to set.
 */
export function canAddExisting(linkedList) {
  return Boolean(linkedList?.addExisting && !linkedList.childDoctype)
}

/**
 * A script tab with `linkedList: { doctype, fieldname, childDoctype }` as a
 * tab that lists the records of `doctype` whose `fieldname` (of a row of
 * `childDoctype`, when set) links to this record.
 */
export function toLinkedListTab(tab, component, docname) {
  if (!tab?.linkedList) return tab
  const { doctype, fieldname, label } = tab.linkedList
  const icon = tab.icon || 'lucide-list'
  return {
    label: tab.name,
    ...tab,
    icon,
    component: rawComponent(component),
    props: {
      doctype,
      fieldname,
      label,
      value: docname,
      addExisting: canAddExisting(tab.linkedList),
      icon,
      tabLabel: tab.label || tab.name,
      ...tab.props,
    },
  }
}

/**
 * The Side Panel layout's sections with a script's `panelSections` applied: a
 * section named like a layout section replaces it in place, any other is added
 * after them. An item needs a `name` and a `component`, or a `linkedList`
 * (as a tab's), drawn by `linkedListComponent` for record `docname`, unless
 * a layout section has its name: then the layout draws it. An item whose
 * `condition` is not met, or whose `shown` (CRM's own files) is false, drops
 * the section of its name.
 *
 * On a phone a section with a `component` is a tab, unless it sets
 * `phone: 'glance'`: then it is a row under the record's card, drawn by its
 * `glance` component (with the same props; a button in it stops the click),
 * and a tap opens `component` in a sheet headed `title` (else `label`).
 *
 * An item's `collapsed` sets whether the section starts closed, over the
 * layout's `opened`. `withHidden` keeps a section a script hides, with
 * `isShown: false`, as the Arrange page lists them.
 */
export function mergePanelSections(
  sections = [],
  panelSections = [],
  { linkedListComponent = null, docname = '', withHidden = false } = {},
) {
  let merged = [...sections]
  const put = (section) => {
    const index = merged.findIndex((s) => s.name === section.name)
    if (index === -1) merged.push(section)
    else merged[index] = section
  }
  for (const item of panelSections) {
    if (!item?.name) {
      console.warn('CRM Script: a panel section needs a name')
      continue
    }
    const section = toPanelSection(item, linkedListComponent, docname)
    if (!isPanelSectionOn([item], item.name)) {
      const base = section || merged.find((s) => s.name === item.name)
      if (withHidden && base) put({ ...base, isShown: false })
      else merged = merged.filter((s) => s.name !== item.name)
      continue
    }
    const base = merged.find((s) => s.name === item.name)
    if (!section && base) {
      put(withLayoutKeys(base, item))
      continue
    }
    if (!section) {
      console.warn(
        'CRM Script: a panel section needs a component or a linkedList',
      )
      continue
    }
    put(section)
  }
  return merged
}

// a script item's `collapsed` and `sticky`, if set, on a section it does not draw
function withLayoutKeys(base, { collapsed, sticky }) {
  const section = { ...base }
  if (collapsed != null) section.opened = !collapsed
  if (sticky != null) section.sticky = sticky
  return section
}

/**
 * The desktop panel's sections split in two, each in order: `top`, those
 * kept at the top (`sticky`), and `rest`, which scroll under them.
 */
export function splitStickySections(sections = []) {
  return {
    top: sections.filter((section) => section.sticky),
    rest: sections.filter((section) => !section.sticky),
  }
}

/** Whether a side panel section draws the Side Panel layout's fields. */
export function isFieldSection(section) {
  return Boolean(section.columns) && !section.component
}

/** `order` with `name` first unless it names it, so an item keeps its first place. */
export function withNameFirst(order = [], name) {
  return order.includes(name) ? order : [name, ...order]
}

/** The doctypes a script lists in a `linkedList` tab or panel section it shows. */
export function getLinkedListDoctypes(tabs = [], panelSections = []) {
  const items = [...(tabs || []), ...(panelSections || [])].filter(
    (item) => item?.linkedList && isConditionMet(item),
  )
  return [...new Set(items.map((item) => item.linkedList.doctype))]
}

/**
 * A phone has no side panel, so a script's `linkedList` panel sections become
 * linked tabs, named by their label; one whose list a script tab already
 * shows is left out.
 */
export function getPanelLinkedListTabs(panelSections = [], tabs = []) {
  const shown = new Set((tabs || []).map((tab) => getListKey(tab?.linkedList)))
  return (panelSections || [])
    .filter((item) => item?.linkedList && !item.component)
    .filter((item) => isPanelSectionOn([item], item.name))
    .filter((item) => !shown.has(getListKey(item.linkedList)))
    .map(({ name, label, icon, linkedList }) => ({
      name: label || name,
      icon,
      linkedList,
    }))
}

function getListKey(linkedList) {
  if (!linkedList) return null
  const { doctype, childDoctype, fieldname } = linkedList
  return `${doctype}:${childDoctype || ''}:${fieldname}`
}

/** False when a script's `panelSections` item of this name has a `condition` that is not met, or `shown: false`. */
export function isPanelSectionOn(panelSections = [], name) {
  const item = panelSections.find((s) => s?.name === name)
  if (item?.shown === false) return false
  if (item?.condition == null) return true
  try {
    return isMet(item.condition)
  } catch (error) {
    console.error(`CRM Script: panel section "${name}" condition failed`, error)
    return false
  }
}

function toPanelSection(item, linkedListComponent, docname) {
  const component = item.component || (item.linkedList && linkedListComponent)
  if (!component) return null
  const section = { opened: true, ...item, component: rawComponent(component) }
  if (item.collapsed != null) section.opened = !item.collapsed
  if (!item.component && item.linkedList) {
    const { doctype, fieldname, childDoctype, label } = item.linkedList
    section.props = {
      doctype,
      fieldname,
      childDoctype,
      label,
      addExisting: canAddExisting(item.linkedList),
      value: docname,
      ...item.props,
    }
  }
  return section
}

/**
 * The record's quick actions with a script's `quickActions` (`{ key, label,
 * shortLabel, icon, condition, run }`) after Email, before Comment. An action shows while
 * its `condition` (a value, or a function) holds; one that throws is hidden.
 * An item with `patch` changes the built-in action of its key instead.
 * `withHidden` keeps those that do not show too, each with `isShown`, as the
 * Arrange page lists them.
 */
export function addScriptQuickActions(
  actions,
  scriptActions = [],
  { withHidden = false } = {},
) {
  const all = (scriptActions || []).filter((action) => action?.key)
  const patches = all.filter((action) => action.patch)
  const builtIn = actions.map((action) => patchQuickAction(action, patches))
  const added = all
    .filter((action) => !action.patch)
    .map((action) => ({
      ...withSpriteIcon(action),
      isShown: isConditionMet(action),
    }))
  const comment = builtIn.findIndex((action) => action.key === 'comment')
  const at = comment === -1 ? builtIn.length : comment
  const merged = [...builtIn.slice(0, at), ...added, ...builtIn.slice(at)]
  if (withHidden) return merged
  return merged.filter((action) => action.isShown).map(withoutIsShown)
}

function withoutIsShown(action) {
  const copy = { ...action }
  delete copy.isShown
  return copy
}

// a page script's `patch` item changes the built-in action of its key: hides
// or shows it, or sets its label or icon; a `defaultHidden` one, as Email,
// shows only when a patch shows it
function patchQuickAction(action, patches) {
  const patch = patches.find((item) => item.key === action.key)
  const isShown =
    patch?.condition == null ? !action.defaultHidden : isConditionMet(patch)
  if (!patch) return { ...action, isShown }
  const { label = action.label } = patch
  if (typeof patch.icon !== 'string')
    return { ...action, label, icon: patch.icon ?? action.icon, isShown }
  const { icon, iconName } = withSpriteIcon(patch)
  return { ...action, label, icon, iconName, isShown }
}

// an icon name known only at runtime, a script's or one picked on the
// Arrange page, draws from the sprite: Tailwind has no class for it
function withSpriteIcon(action) {
  if (typeof action.icon !== 'string') return action
  return { ...action, icon: spriteIcon(action.icon), iconName: action.icon }
}

/** Run the script quick action of `key`; false when no script action has it. */
export function runScriptQuickAction(scriptActions = [], key) {
  const action = (scriptActions || []).find((item) => item?.key === key)
  if (typeof action?.run !== 'function') return false
  action.run()
  return true
}

// a script item's `condition`: none, a value or a function; one that throws is off
export function isConditionMet(item) {
  if (item.condition == null) return true
  try {
    return isMet(item.condition)
  } catch (error) {
    console.error(
      `CRM Script: condition of "${item.key || item.name}" failed`,
      error,
    )
    return false
  }
}

/**
 * A script's header items as `components`, the items with a `component` the
 * header draws; `primary`, the buttons with `primary: true`, the record's main
 * action, drawn solid after Save; and `buttons`, the buttons and menus
 * CustomActions takes.
 */
export function splitHeaderItems(items = []) {
  const components = []
  const primary = []
  const buttons = []
  // a script may leave `false` or `null` in its lists, as `cond && action`
  for (const item of items.filter(Boolean)) {
    if (item.component) {
      components.push({ ...item, component: rawComponent(item.component) })
    } else if (item.primary) primary.push(item)
    else buttons.push(item)
  }
  return { components, primary, buttons }
}

// the ⋯ button and the gap before it
export const ROW_ACTIONS_COLUMN = {
  fieldname: ROW_ACTIONS_FIELD,
  label: '',
  width: '2.5rem',
  align: 'right',
  sortable: false,
  resizable: false,
  // no header menu (frappe#49238)
  menu: false,
}

// a blank column that takes the row's free width, so ⋯ ends on the right lane;
// the List's own filler would come after ⋯
export const FILLER_COLUMN = {
  fieldname: FILLER_FIELD,
  label: '',
  width: 'minmax(0, 1fr)',
  sortable: false,
  resizable: false,
  menu: false,
}

/**
 * The shared List's columns, with the row actions column last when there are
 * any, after a filler when no column takes the free width (the List gives a
 * column with no width an fr track).
 */
export function addRowActionsColumn(columns, rowActions = []) {
  if (!rowActions.length) return columns
  const takesFreeWidth = columns.some(
    (c) => !c.width || String(c.width).includes('fr'),
  )
  if (takesFreeWidth) return [...columns, ROW_ACTIONS_COLUMN]
  return [...columns, FILLER_COLUMN, ROW_ACTIONS_COLUMN]
}

/** A row's actions as Dropdown options; an action whose condition throws is hidden. */
export function getRowActionOptions(rowActions = [], row) {
  return rowActions
    .filter((action) => isShown(action, row))
    .map((action) => ({
      label: action.label,
      icon: action.icon,
      onClick: () => action.onClick?.(row),
    }))
}

/** The script's override for a column's cells: `{ fieldname, format, badge, icon, component }`. */
export function getColumnOverride(columns = [], fieldname) {
  const column = columns.find((c) => c?.fieldname === fieldname)
  return column?.format || column?.component || column?.badge || column?.icon
    ? column
    : null
}

/**
 * The Phone or Email `field` whose call or email button a scripted cell keeps
 * before its text, or null. A column's `fieldActions` (a value, or
 * `(value, row) => …`) that is false hides the button on that row.
 */
export function getCellActionField(column, row, field) {
  if (!field || !row[column.fieldname]) return null
  if (!('fieldActions' in column)) return field
  return getCellProperty(column, 'fieldActions', row) ? field : null
}

/** What an overridden cell shows as text; a format that throws, or none, shows the raw value. */
export function formatCell(column, row) {
  const value = row[column.fieldname]
  if (typeof column.format !== 'function') return value
  try {
    return column.format(value, row)
  } catch (error) {
    console.error(`CRM Script: format of "${column.fieldname}" failed`, error)
    return value
  }
}

/**
 * A cell's `badge` colour (frappe-ui's Badge theme), `icon` class or `tooltip`
 * text: a map by value, a string, or a function of `(value, row)`; null when
 * there is none or it throws.
 */
export function getCellProperty(column, property, row) {
  const setting = column[property]
  const value = row[column.fieldname]
  try {
    if (typeof setting === 'function') return setting(value, row) || null
    if (setting && typeof setting === 'object') return setting[value] || null
    return setting || null
  } catch (error) {
    console.error(
      `CRM Script: ${property} of "${column.fieldname}" failed`,
      error,
    )
    return null
  }
}

function isShown(action, row) {
  if (action.condition == null) return true
  try {
    return Boolean(action.condition(row))
  } catch (error) {
    console.error(`CRM Script: row action "${action.label}" failed`, error)
    return false
  }
}

function lower(value) {
  return typeof value === 'string' ? value.toLowerCase() : value
}

/**
 * Header actions (as CustomActions takes them) as option groups for a phone
 * sheet, grouped as the desktop header groups them: plain actions first,
 * unheaded; then each entry with a `buttonLabel` or `group`, or a menu
 * (`items`) with neither, under that heading (or its own label). Entries with
 * one heading share a group; a menu adds its items.
 */
export function getHeaderActionGroups(actions = [], close = () => {}) {
  const plain = { group: 'Actions', hideLabel: true, options: [] }
  const headed = new Map()
  // a script may leave `false` or `null` in its lists, as `cond && action`
  for (const action of actions.filter(Boolean)) {
    const items = (action.items || action.options)?.filter(Boolean)
    const heading = getActionHeading(action, items)
    if (!heading) {
      plain.options.push(toActionOption(action, close))
      continue
    }
    if (!headed.has(heading)) {
      headed.set(heading, {
        group: heading,
        hideLabel: Boolean(action.hideLabel),
        options: [],
      })
    }
    headed
      .get(heading)
      .options.push(
        ...(items || [action]).map((item) => toActionOption(item, close)),
      )
  }
  return [plain, ...headed.values()].filter((group) => group.options.length)
}

function getActionHeading(action, items) {
  if (action.buttonLabel) return action.buttonLabel
  if (typeof action.group === 'string' && action.group) return action.group
  return (action.group || items) && action.label
}

/**
 * The `⋯` menu groups for CustomActions' plain buttons past the first
 * `visible`, the ones that do not fit in the header. A phone shows no buttons,
 * so it passes 0 and every button is in the menu.
 */
export function getMovedActionGroups(actions, visible, close) {
  return getHeaderActionGroups(actions.slice(visible), close)
}

// a header action's onClick gets a close callback, as the desktop's does
function toActionOption({ label, icon, theme, disabled, onClick }, close) {
  return {
    label,
    icon: spriteIcon(icon),
    theme,
    disabled,
    onClick: () => onClick?.(close),
  }
}
