// How the generic pages apply what a doctype's scripts set: tab order, panel
// sections, cell overrides and row actions. Pure, so tests need no page.
import { markRaw, toRaw } from 'vue'

export const ROW_ACTIONS_FIELD = '_row_actions'

/** A component kept out of Vue's reactivity, as a script's settings are reactive. */
export function rawComponent(component) {
  return component ? markRaw(toRaw(component)) : component
}

/**
 * Move the tabs named in `order` (a tab's value or name, any case) to the
 * front, in that order; the rest keep theirs. Unknown names are skipped.
 */
export function orderTabs(tabs, order = []) {
  const keyOf = (tab) => [tab.value, tab.name].map(lower)
  const first = []
  for (const name of order) {
    const tab = tabs.find((t) => keyOf(t).includes(lower(name)))
    if (tab && !first.includes(tab)) first.push(tab)
  }
  return [...first, ...tabs.filter((tab) => !first.includes(tab))]
}

/**
 * A script tab with `linkedList: { doctype, fieldname }` as a tab that lists
 * the records of `doctype` whose `fieldname` links to this record.
 */
export function toLinkedListTab(tab, component, docname) {
  if (!tab?.linkedList) return tab
  const { doctype, fieldname } = tab.linkedList
  return {
    label: tab.name,
    icon: 'lucide-list',
    ...tab,
    component: rawComponent(component),
    props: { doctype, fieldname, value: docname, ...tab.props },
  }
}

/**
 * The Side Panel layout's sections with a script's `panelSections` applied: a
 * section named like a layout section replaces it in place, any other is added
 * after them. An item needs a `name` and a `component`.
 */
export function mergePanelSections(sections = [], panelSections = []) {
  const merged = [...sections]
  for (const item of panelSections) {
    if (!item?.name || !item.component) {
      console.warn('CRM Script: a panel section needs a name and a component')
      continue
    }
    const section = {
      opened: true,
      ...item,
      component: rawComponent(item.component),
    }
    const index = merged.findIndex((s) => s.name === item.name)
    if (index === -1) merged.push(section)
    else merged[index] = section
  }
  return merged
}

/** The shared List's columns, with the row actions column last when there are any. */
export function addRowActionsColumn(columns, rowActions = []) {
  if (!rowActions.length) return columns
  return [
    ...columns,
    { fieldname: ROW_ACTIONS_FIELD, label: '', width: '3rem', align: 'right' },
  ]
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

/** The script's override for a column's cells: `{ fieldname, format, component }`. */
export function getColumnOverride(columns = [], fieldname) {
  const column = columns.find((c) => c?.fieldname === fieldname)
  return column?.format || column?.component ? column : null
}

/** What an overridden cell shows as text; a format that throws shows the raw value. */
export function formatCell(column, row) {
  const value = row[column.fieldname]
  try {
    return column.format(value, row)
  } catch (error) {
    console.error(`CRM Script: format of "${column.fieldname}" failed`, error)
    return value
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
