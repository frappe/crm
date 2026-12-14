import { FIELDS_BLOCK } from '@/utils/fieldsBlock'
import { isFieldSection } from '@/utils/pageExtensions'
import { spriteIcon } from '@/utils/spriteIcon'
import { reorderSubset } from './layoutList'

/**
 * The Arrange page's items, `{ name, label, icon, isShown, reason, canHide }`
 * and more per list, from the record page's full tab, side panel and quick
 * action lists (those it does not show too). `reason` says when an item that
 * shows only sometimes shows; `name` is the one a page script uses.
 */
// built-in tabs that show only sometimes, and when (getRecordTabs)
const TAB_REASONS = {
  emails: () => __('Shows when the record takes email'),
  comments: () => __('Off by default on a desktop'),
  calls: () => __('Shows when the record has calls'),
  tasks: () => __('Shows when the record has tasks'),
  notes: () => __('Shows when the record has notes'),
  connections: () =>
    __('Shows when records link here and Connections is not in the side panel'),
}

/**
 * The tabs in page order. Only a tab a page script may name can be hidden:
 * a built-in one (`builtinNames`) or one a script adds (`scriptNames`). A
 * desktop's Comments tab is `defaultHidden`.
 */
export function getTabItems(tabs, { builtinNames = [], scriptNames = [] }) {
  const named = new Set([...builtinNames, ...scriptNames])
  return tabs.map((tab) => ({
    name: tab.value,
    label: __(tab.label || tab.name),
    icon: tab.iconName || tab.iconLeft,
    isShown: tab.isShown !== false,
    defaultHidden: Boolean(tab.defaultHidden),
    reason: TAB_REASONS[tab.value]?.() || __('Not shown on this record'),
    canHide: named.has(tab.value),
  }))
}

/**
 * The side panel sections in page order. The field sections are one item,
 * the Fields block (FIELDS_BLOCK), in the place of the first: its `lines`
 * are its sections, `{ name, label, count }`, in the Side Panel layout's
 * order. A linked list's section has a chevron, so it can start collapsed;
 * `opened: false` says it does now. Any section can be kept at the top;
 * `isSticky` says whether it is now.
 */
export function getSectionItems(sections) {
  const items = []
  for (const section of sections) {
    if (!isFieldSection(section)) {
      items.push(getSectionItem(section))
      continue
    }
    let block = items.find((item) => item.name === FIELDS_BLOCK)
    if (!block) items.push((block = getFieldsBlockItem(section)))
    block.lines.push({
      name: section.name,
      label: getSectionLabel(section),
      count: getFieldCount(section),
    })
    block.isShown ||= section.isShown !== false
  }
  return items
}

function getSectionItem(section) {
  return {
    name: section.name,
    label: getSectionLabel(section),
    isShown: section.isShown !== false,
    reason: getSectionReason(section),
    canHide: true,
    canCollapse: Boolean(section.linkedList),
    startsCollapsed: section.opened === false,
    isSticky: Boolean(section.sticky),
  }
}

function getFieldsBlockItem(section) {
  return {
    name: FIELDS_BLOCK,
    label: __('Fields'),
    lines: [],
    isShown: false,
    reason: __('Shows when one of its sections shows'),
    canHide: true,
    canCollapse: false,
    isSticky: Boolean(section.sticky),
  }
}

function getFieldCount(section) {
  return (section.columns || []).reduce(
    (count, column) => count + (column.fields?.length || 0),
    0,
  )
}

/**
 * The quick actions in page order, those that do not show too (`isShown`),
 * by the name a page script gives them: a built-in's (`builtinNames`, with
 * `getKey(name)` its key on the page, as `copy_link`'s `copyLink`), or one
 * a script adds (`scriptNames`). One no script can name, as New task, which
 * is always under ⋯, is left out.
 */
export function getQuickActionItems(
  actions,
  { builtinNames = [], getKey = (name) => name, scriptNames = [] },
) {
  const names = Object.fromEntries(
    builtinNames.map((name) => [getKey(name), name]),
  )
  const named = new Set([...builtinNames, ...scriptNames])
  return actions
    .map((action) => ({
      name: names[action.key] || action.key,
      key: action.key,
      label: __(action.label),
      icon: action.iconName || action.icon,
      isShown: action.isShown !== false,
      defaultHidden: Boolean(action.defaultHidden),
      reason: __('Not shown on this record'),
      canHide: true,
    }))
    .filter((item) => named.has(item.name))
}

function getSectionLabel(section) {
  if (section.name === 'people') return __('People')
  if (section.name === 'sla') return __('SLA')
  if (section.name === 'connections') return __('Connections')
  const label = [section.label, section.title].find(
    (text) => typeof text === 'string' && text,
  )
  return __(label || section.name)
}

function getSectionReason(section) {
  if (section.name === 'sla') return __('Shows when this record has an SLA')
  if (section.name === 'connections') return __('Shows when records link here')
  return __('Not shown on this record')
}

/** What a hidden item's row says on its right, in the "+ Add" menu and the quick actions list. */
export function getHiddenNote(list, name) {
  return {
    you: __('Hidden by you'),
    team: __('Hidden by team'),
    default: __('Off by default'),
  }[list.getHiddenBy(name)]
}

/**
 * The quick actions the page shows with the list's order and hiding as they
 * are now: the row behind the Arrange page's quick-action editor. `actions`
 * are the page's, those it does not show too; one the list does not hold,
 * as New task, keeps its place.
 */
export function getShownActions(actions, list) {
  const names = Object.fromEntries(
    list.order.map((name) => [list.items[name].key, name]),
  )
  const shown = actions.filter((action) => {
    const name = names[action.key]
    if (!name) return action.isShown !== false
    return !list.hidden.includes(name) && !list.isConditional(name)
  })
  const keys = shown.map((action) => action.key)
  const listed = list.order
    .map((name) => list.items[name].key)
    .filter((key) => keys.includes(key))
  return reorderSubset(keys, listed).map((key) => {
    const action = shown.find((action) => action.key === key)
    const name = names[key]
    if (!name) return action
    const icon = list.getIcon(name)
    return {
      ...action,
      label: list.getLabel(name),
      icon: icon === list.items[name].icon ? action.icon : spriteIcon(icon),
    }
  })
}
