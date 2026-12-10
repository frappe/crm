import { parse } from 'acorn'
import {
  LAYOUT_LISTS,
  readLayout,
  resetLayout,
} from '@/pageScripts/layoutSource'

const SKILL = 'crm/page-scripts'

/** What Arrange page sends Flow: the page, the script as Save would write it now, the request. */
export function getArrangeMessage({ doctype, scriptName, script, request }) {
  const page = `the ${doctype} page (doctype "${doctype}")`
  const which = scriptName
    ? `The site's script (row name "${scriptName}") as Save would write it now:`
    : 'The page has no site script yet. As Save would write it now:'
  return [
    `From CRM's Arrange page: I am arranging ${page} for everyone. Follow the ${SKILL} skill (load it once per chat), its "From Arrange page" part.`,
    which,
    '```js',
    (script || 'export default {}').trimEnd(),
    '```',
    request.trim(),
  ].join('\n\n')
}

/**
 * What Flow's draft changes on the page, from the script the page sent:
 * `{ status, changes }`. `status` is "changed", "same" (nothing to apply),
 * "not_layout" (the draft changes more than the layout keys, or is not a
 * plain object) or "unknown" (it names an item the page does not have, or
 * one the page cannot change). Each change is `{ list, name, key, before,
 * after }`: `key` is "order" (`name` null, the full orders), "hidden" or
 * "collapsed". `lists` are the edit mode's LayoutLists by list.
 */
export function readDraft(lists, sent, draft) {
  const before = sent || 'export default {}\n'
  if (!hasSameRest(before, draft)) return { status: 'not_layout', changes: [] }
  const read = { sent: readLayout(before), draft: readLayout(draft) }
  if (read.draft.isCode) return { status: 'not_layout', changes: [] }
  const changes = []
  for (const name of LAYOUT_LISTS) {
    const listChanges = getListChanges(
      lists[name],
      name,
      read.sent[name],
      read.draft[name],
    )
    if (!listChanges) return { status: 'unknown', changes: [] }
    changes.push(...listChanges)
  }
  return { status: changes.length ? 'changed' : 'same', changes }
}

// whether the two scripts are the same once their layout keys are gone
function hasSameRest(sent, draft) {
  try {
    return getShape(resetLayout(sent)) === getShape(resetLayout(draft))
  } catch (error) {
    if (error instanceof SyntaxError || error?.name === 'LayoutCodeError')
      return false
    throw error
  }
}

// the script's syntax tree without positions or quoting, so formatting does not count
function getShape(source) {
  const program = parse(source, { ecmaVersion: 'latest', sourceType: 'module' })
  const skip = new Set(['start', 'end', 'raw', 'loc', 'range'])
  return JSON.stringify(program, (key, value) =>
    skip.has(key) ? undefined : value,
  )
}

// a list's changes, or null when the draft names an item it cannot change
function getListChanges(list, listName, sent, draft) {
  if (!list) return []
  const changes = []
  const order = getOrderChange(list, sent.order, draft.order)
  if (order === null) return null
  if (order) changes.push({ list: listName, name: null, ...order })
  const names = new Set([
    ...Object.keys(sent.items),
    ...Object.keys(draft.items),
  ])
  for (const name of names) {
    for (const key of ['hidden', 'collapsed']) {
      const was = sent.items[name]?.[key]
      const will = draft.items[name]?.[key]
      if (was === will) continue
      const change = getItemChange(list, name, key, will)
      if (change === null) return null
      if (change) changes.push({ list: listName, name, key, ...change })
    }
  }
  return changes
}

// a script's order puts its names first; the others follow in the page's order
function getOrderChange(list, sent, draft) {
  if (isSameList(sent || [], draft || []) || !draft) return undefined
  if (list.isOrderCode || draft.some((name) => !list.items[name])) return null
  const after = [
    ...draft,
    ...list.order.filter((name) => !draft.includes(name)),
  ]
  if (isSameList(after, list.order)) return undefined
  return { key: 'order', before: [...list.order], after }
}

function getItemChange(list, name, key, value) {
  const item = list.items[name]
  if (!item || !list.canChange(name)) return null
  if (key === 'collapsed' && !(name in list.collapsed)) return null
  const before =
    key === 'hidden' ? list.hidden.includes(name) : list.collapsed[name]
  const after =
    value ??
    (key === 'hidden'
      ? Boolean(item.defaultHidden)
      : Boolean(item.startsCollapsed))
  return before === after ? undefined : { before, after }
}

/**
 * Puts each change's `after` (or `before`, to undo it) on the lists, as a
 * drag or a menu would, but past the lock Flow holds while it works.
 */
export function applyChanges(lists, changes, side = 'after') {
  for (const change of changes) {
    const list = lists[change.list]
    const value = change[side]
    if (change.key === 'order') list.order = [...value]
    else if (change.key === 'collapsed')
      list.collapsed = { ...list.collapsed, [change.name]: value }
    else
      list.hidden = value
        ? [...new Set([...list.hidden, change.name])]
        : list.hidden.filter((name) => name !== change.name)
  }
}

/**
 * One line per change, as the box lists them: `{ id, list, name, icon,
 * parts }`, `parts` the line's text as `{ text, isName }`, an item's label
 * an `isName` part. A new order gives a line for each item
 * that moved: "Moved Notes after Activity".
 */
export function getChangeLines(lists, changes) {
  const lines = []
  for (const change of changes) {
    const list = lists[change.list]
    if (change.key === 'order') lines.push(...getMoveLines(list, change))
    else lines.push(getItemLine(list, change))
  }
  return lines
}

function getMoveLines(list, change) {
  const hidden = new Set(list.hidden)
  const shown = change.after.filter((name) => !hidden.has(name))
  const before = change.before.filter((name) => !hidden.has(name))
  const kept = getKeptInPlace(shown.map((name) => before.indexOf(name)))
  return shown
    .filter((name, index) => !kept.has(index))
    .map((name) => {
      const previous = shown[shown.indexOf(name) - 1]
      return {
        id: `${change.list}:${name}:order`,
        list: change.list,
        name,
        icon: 'lucide-move',
        parts: previous
          ? getParts(__('Moved {0} after {1}'), list, [name, previous])
          : getParts(__('Moved {0} to the start'), list, [name]),
      }
    })
}

// the positions in the new order that stay in their old relative order (the longest run)
function getKeptInPlace(oldIndexes) {
  const lengths = oldIndexes.map(() => 1)
  const from = oldIndexes.map(() => -1)
  for (let i = 0; i < oldIndexes.length; i++)
    for (let j = 0; j < i; j++)
      if (oldIndexes[j] < oldIndexes[i] && lengths[j] + 1 > lengths[i]) {
        lengths[i] = lengths[j] + 1
        from[i] = j
      }
  const kept = new Set()
  let index = lengths.indexOf(Math.max(0, ...lengths))
  while (index >= 0) {
    kept.add(index)
    index = from[index]
  }
  return kept
}

const HIDE_TEXT = {
  tabs: [() => __('Hid the {0} tab'), () => __('Showed the {0} tab')],
  panelSections: [
    () => __('Hid the {0} section'),
    () => __('Showed the {0} section'),
  ],
  quickActions: [
    () => __('Hid the {0} quick action'),
    () => __('Showed the {0} quick action'),
  ],
}

function getItemLine(list, change) {
  const names = [change.name]
  const line = {
    id: `${change.list}:${change.name}:${change.key}`,
    list: change.list,
    name: change.name,
  }
  if (change.key === 'collapsed')
    return {
      ...line,
      icon: change.after ? 'lucide-fold-vertical' : 'lucide-unfold-vertical',
      parts: getParts(
        change.after ? __('{0} starts collapsed') : __('{0} starts open'),
        list,
        names,
      ),
    }
  const [hid, showed] = HIDE_TEXT[change.list]
  return {
    ...line,
    icon: change.after ? 'lucide-eye-off' : 'lucide-eye',
    parts: getParts((change.after ? hid : showed)(), list, names),
  }
}

// "Moved {0} after {1}" as text parts, each {n} the label of names[n]
function getParts(template, list, names) {
  return template
    .split(/(\{\d\})/)
    .filter(Boolean)
    .map((text) => {
      const index = text.match(/^\{(\d)\}$/)?.[1]
      if (index == null) return { text, isName: false }
      const name = names[index]
      return { text: list.items[name]?.label || name, isName: true }
    })
}

/**
 * Three asks the box offers at rest, from the page's own items: move the
 * last tab after the first, hide a tab, collapse a section.
 */
export function getIdeas(lists) {
  const tabs = lists.tabs?.placed.filter((tab) => tab.isShown) || []
  const ideas = []
  if (tabs.length > 2)
    ideas.push(__('Put {0} after {1}', [tabs.at(-1).label, tabs[0].label]))
  const hideable = tabs
    .slice(1, -1)
    .findLast((tab) => lists.tabs.canChange(tab.name))
  if (hideable) ideas.push(__('Hide {0}', [hideable.label]))
  const sections = lists.panelSections
  const open = sections?.placed.find(
    (item) => item.name in sections.collapsed && !sections.collapsed[item.name],
  )
  if (open) ideas.push(__('Collapse {0}', [open.label]))
  return ideas
}

function isSameList(a, b) {
  return a.length === b.length && a.every((item, index) => item === b[index])
}
