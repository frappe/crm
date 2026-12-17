import { byLayerOrder } from '@/data/scriptOrder'
import { isPageScriptSource } from '@/pageScripts/core/source'

/**
 * The user's own layout of a record page as the Arrange page reads and
 * writes it: JSON with the layout keys of a page script (data/userLayout.js),
 * and the team layout under it, read from the site's page scripts.
 */
const LISTS = ['tabs', 'panelSections', 'quickActions']

/**
 * What the site's page scripts set together, as `readLayout` reads one
 * script: `rows` are the enabled CRM Form Script rows of the page, `{ script,
 * priority, creation }`; the one that runs later wins a key. A list one script
 * sets in code is in code here too. A script that does not parse is left out:
 * the page skips it, so it sets nothing.
 */
export function readTeamLayout(rows, readLayout) {
  const reads = rows
    .filter((row) => isPageScriptSource(row.script))
    .sort(byLayerOrder)
    .map((row) => readLayout(row.script))
    .filter((read) => !read.hasSyntaxError)
  return Object.fromEntries(
    LISTS.map((list) => [list, mergeLists(reads.map((read) => read[list]))]),
  )
}

/** Whether a page has an enabled row in the old format, a class or setupForm script. */
export function hasOldRow(rows) {
  return rows.some((row) => row.script && !isPageScriptSource(row.script))
}

/**
 * The user's own layout as the list a LayoutList edits, with the team's
 * `team` list's code marks: what the team sets in code, the user cannot
 * change either.
 */
export function readOwnList(layout, list, team) {
  return {
    order: layout?.order?.[list] || null,
    items: layout?.[list] || {},
    isOrderCode: team.isOrderCode,
    isItemsCode: team.isItemsCode,
    codeItems: team.codeItems,
    definedItems: [],
  }
}

/** The user's own layout without the tabs' and quick actions' names and icons: the page as the team names it. */
export function withoutOwnNames(layout) {
  const kept = JSON.parse(JSON.stringify(layout || {}))
  for (const list of ['tabs', 'quickActions']) {
    for (const [name, item] of Object.entries(kept[list] || {})) {
      delete item.label
      delete item.icon
      if (!Object.keys(item).length) delete kept[list][name]
    }
  }
  return kept
}

/** Whether the user's own layout renames a tab or quick action, or changes its icon. */
export function hasOwnNames(layout) {
  return ['tabs', 'quickActions'].some((list) =>
    Object.values(layout?.[list] || {}).some(
      (item) => item?.label != null || item?.icon != null,
    ),
  )
}

/**
 * The user's own layout with each list's changes, as `patchLayout` takes
 * them: `{ <list>: { order, set: [{ name, key, value }] } }`, a null value
 * dropping the key. Empty items and lists are left out.
 */
export function patchOwnLayout(layout, changes) {
  const next = JSON.parse(JSON.stringify(layout || {}))
  for (const list of LISTS) {
    const { order, set = [] } = changes[list] || {}
    if (order) (next.order ||= {})[list] = order
    for (const { name, key, value } of set) {
      const items = (next[list] ||= {})
      if (value == null) delete items[name]?.[key]
      else (items[name] ||= {})[key] = value
      if (items[name] && !Object.keys(items[name]).length) delete items[name]
    }
    if (next[list] && !Object.keys(next[list]).length) delete next[list]
  }
  return next
}

function mergeLists(lists) {
  const merged = {
    order: null,
    isOrderCode: false,
    items: {},
    isItemsCode: false,
    codeItems: [],
  }
  for (const list of lists) {
    merged.order = list.order || merged.order
    merged.isOrderCode ||= list.isOrderCode
    merged.isItemsCode ||= list.isItemsCode
    merged.codeItems = [...new Set([...merged.codeItems, ...list.codeItems])]
    for (const [name, values] of Object.entries(list.items))
      merged.items[name] = { ...merged.items[name], ...values }
  }
  return merged
}
