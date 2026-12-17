import {
  createLinkedRecord,
  getUnlinkLabel,
  showLinkExisting,
  unlinkRecord,
} from '@/components/GenericRecord/linkedListActions'
import { commandPaletteQuery } from '@/composables/useCommandPalette'
import { getContactName } from '@/utils/contactList'
import { canAddExisting, getLinkedListAction } from '@/utils/pageExtensions'
import { nextTick } from 'vue'

// the palette's words for a built-in action's key, where its label is short
export const ACTION_TITLES = {
  email: 'Send email',
  comment: 'Add comment',
  task: 'New task',
  note: 'New note',
  attach: 'Attach a file',
  logCall: 'Log a call',
  details: 'Open details',
}

function id(context, suffix) {
  return `${context.group.toLowerCase()}-${suffix}`
}

/**
 * A script's `commands(ctx)` items as palette rows: `{ label, icon, run }`,
 * or `{ label, items }` for a second step (an array, or a function that
 * returns one). `note` shows at the row's end; `disabled` greys it, with the
 * note as the reason; `checked` ticks it; `alwaysShown` keeps it whatever is
 * typed. `run` gets the typed text. One that throws adds nothing.
 */
export function getScriptCommands(context, source, key) {
  let items
  try {
    items = source.commands(context.scriptContext) || []
  } catch (error) {
    console.error(`CRM Script: commands of "${key}" failed`, error)
    return []
  }
  return items
    .filter((item) => item?.label)
    .map((item, index) => ({
      ...toCommand(item, `${id(context, key)}-${index}`),
      icon: item.icon || 'zap',
      group: context.group,
    }))
}

function toCommand(item, commandId) {
  return {
    id: commandId,
    title: item.label,
    translate: false,
    icon: item.icon,
    keywords: item.keywords,
    subtitle: item.note || undefined,
    checked: item.checked,
    disabled: Boolean(item.disabled),
    // a rank matches any query, so the row stays, after the matches
    rank: item.alwaysShown ? 0 : undefined,
    perform: item.run && (() => item.run(commandPaletteQuery.value.trim())),
    children: item.items && (() => getChildren(item.items, commandId)),
  }
}

async function getChildren(items, parentId) {
  const children = typeof items === 'function' ? await items() : items
  return (children || [])
    .filter((child) => child?.label)
    .map((child, index) => toCommand(child, `${parentId}-${index}`))
}

/**
 * A panel section's rows: its `commands`, then its `action` (a phone tab's
 * +), which a command of the same title replaces, then a linkedList's own.
 */
export function sectionCommands(context, section) {
  const key = `section-${section.name}`
  return [
    ...(section.commands ? getScriptCommands(context, section, key) : []),
    ...(section.action?.label
      ? [actionCommand(context, section.action, `${key}-action`)]
      : []),
    ...(section.linkedList
      ? linkedListCommands(context, section, key, { canRemove: true })
      : []),
  ]
}

function actionCommand(context, action, key) {
  return {
    id: id(context, key),
    title: ACTION_TITLES[action.key] || action.label,
    group: context.group,
    icon: action.icon || 'plus',
    perform: action.run,
  }
}

/**
 * A linkedList tab's or panel section's New and Add existing, as its + offers
 * them, and a panel section's Remove from <record> for linked contacts.
 */
export function linkedListCommands(context, item, key, { canRemove } = {}) {
  const { linkedList } = item
  const list = context.getLinkedList(linkedList)
  const permissions = list.resource.data?.permissions
  const action = getLinkedListAction(permissions, canAddExisting(linkedList))
  const label = __(linkedList.label || linkedList.doctype)
  const removeLabel = canRemove
    ? getUnlinkLabel(linkedList, permissions, context.doctype)
    : ''
  return [
    ['menu', 'new'].includes(action) && {
      id: id(context, `${key}-new`),
      title: __('New {0}', [label]),
      icon: 'plus',
      perform: () => createLinkedRecord(linkedList.doctype, list),
    },
    ['menu', 'link'].includes(action) && {
      id: id(context, `${key}-link`),
      title: __('Add existing {0}', [label]),
      icon: 'link',
      perform: () =>
        showLinkExisting({
          ...linkedList,
          label,
          value: context.docname,
          onLinked: context.onLinked,
        }),
    },
    removeLabel && {
      id: id(context, `${key}-remove`),
      title: removeLabel,
      icon: 'user-minus',
      children: async () => removeChildren(list, linkedList, key),
    },
  ]
    .filter(Boolean)
    .map((command) => ({ ...command, translate: false, group: context.group }))
}

function removeChildren(list, linkedList, key) {
  return (list.resource.data?.records || []).map((record) => ({
    id: `${key}-remove-${record.name}`,
    title: getContactName(record),
    translate: false,
    perform: () => unlinkRecord(list, linkedList, record.name),
  }))
}

/**
 * The tabs' actions: a linkedList tab's New and Add existing, an action with
 * `items` as a second step, else the action and its `menuItem`. Activity's
 * New menu repeats the others, so it adds none. A script's action runs on
 * its open tab, which may draw what it opens.
 */
export function tabActionCommands(context) {
  return (context.tabs.value || [])
    .filter((tab) => tab.value !== 'activity')
    .flatMap((tab) => {
      const key = `tab-${tab.name}`
      if (tab.linkedList) return linkedListCommands(context, tab, key)
      const { action } = tab
      if (!action?.label) return []
      if (action.items) return [tabMenuCommand(context, tab, key)]
      return [action, action.menuItem]
        .filter((item) => item?.label)
        .map((item, index) => ({
          id: id(context, `${key}-${index}`),
          title: ACTION_TITLES[item.key] || item.label,
          subtitle: tab.label,
          keywords: tab.label,
          group: context.group,
          icon: item.icon || 'plus',
          shortcut: context.keys ? item.shortcut : undefined,
          perform: () => runOnTab(context, tab, item),
        }))
    })
}

function tabMenuCommand(context, tab, key) {
  return {
    id: id(context, key),
    title: tab.action.label,
    subtitle: tab.label,
    group: context.group,
    icon: tab.action.icon || 'plus',
    children: async () =>
      tab.action.items.filter(Boolean).map((item, index) => ({
        id: id(context, `${key}-${index}`),
        title: item.label,
        icon: item.icon,
        perform: () => runOnTab(context, tab, item),
      })),
  }
}

async function runOnTab(context, tab, action) {
  if (typeof action.run === 'function') {
    context.changeTabTo(tab.value)
    await nextTick()
  }
  context.runTabAction(action)
}
