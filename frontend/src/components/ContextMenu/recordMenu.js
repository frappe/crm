// The record page's right-click menus: one rule for every surface (the menu of
// the thing under the pointer, as its ⋯, gear or hover buttons offer it), built
// from the same items those buttons draw, so a menu and its button never drift.
import { singleKeysOn } from '@/composables/singleKeys'
import { inject, shallowRef, triggerRef } from 'vue'
import { getShortcutCombo, isSingleKeyCombo } from '@/utils/shortcuts'

/**
 * What the record page shares with its menus: `arrangeItem()` (Arrange page,
 * on a computer), `editItem(label, part, selection)` (opens the Customize
 * dialog on `part` with a field or section selected; managers on a computer),
 * and `isOn()` (off while the page is arranged).
 */
export const RECORD_MENU = Symbol('recordMenu')

/**
 * What the right-click lands on, for a menu whose items follow it:
 * `getAim(target)`'s result in `aimed`. The right button's pointerdown (or a
 * Mac's Control-click) takes the aim, so the menu has drawn its items before
 * its contextmenu event reads them; a keyboard's menu key, with no
 * pointerdown, aims on contextmenu. Bind both as capture listeners.
 */
export function useMenuAim(getAim) {
  const aimed = shallowRef(null)
  // a new right-click on the same thing rebuilds its menu too, so items that
  // depend on the time (such as snooze choices) are fresh
  const aimAt = (event) => {
    aimed.value = getAim(event.target)
    triggerRef(aimed)
  }
  return {
    aimed,
    onPointerdown: (event) => {
      if (event.button === 2 || event.ctrlKey) aimAt(event)
    },
    onContextmenu: aimAt,
  }
}

/** A shortcut (SHORTCUTS's or a combo) as a menu row's key hint; none while single keys are off. */
export function menuShortcut(shortcut) {
  if (!shortcut) return undefined
  const combo =
    typeof shortcut === 'string' ? shortcut : getShortcutCombo(shortcut)
  if (!singleKeysOn.value && isSingleKeyCombo(combo)) return undefined
  return combo
}

/** A page action (`{ label, icon, theme, disabled, shortcut }`) as a menu item that runs `onClick`. */
export function actionItem(action, onClick) {
  return {
    label: __(action.label),
    icon: action.icon,
    theme: action.theme,
    disabled: Boolean(action.disabled),
    shortcut: menuShortcut(action.shortcut),
    onClick,
  }
}

/** Groups with their empty ones left out, so a menu with nothing in it gives the browser's. */
export function groupsOf(...groups) {
  return groups
    .filter(Boolean)
    .map((group) => (Array.isArray(group) ? { items: group } : group))
    .map((group) => ({ ...group, items: group.items.filter(Boolean) }))
    .filter((group) => group.items.length)
}

/**
 * frappe-ui menu options (`{ group, hideLabel, options }` groups, as ⋯ draws
 * them) as menu groups: the header's right-click is the ⋯ menu.
 */
export function fromMenuOptions(options) {
  return groupsOf(
    ...options.map((group) => ({
      label: group.hideLabel ? undefined : group.group,
      items: (group.options || []).filter(Boolean).map(fromMenuOption),
    })),
  )
}

function fromMenuOption(option) {
  const item = {
    label: option.label,
    icon: option.icon,
    theme: option.theme,
    disabled: option.disabled,
    shortcut: menuShortcut(option.shortcut),
  }
  if (option.submenu)
    return { ...item, items: option.submenu.map(fromMenuOption) }
  if (option.switch) {
    const { switchValue, onClick } = option
    return { ...item, switch: true, switchValue, onClick }
  }
  return { ...item, onClick: () => option.onClick?.() }
}

/**
 * A tab header's menu: Details has Edit details; a timeline tab or Attachments
 * its action (Activity its New items); a linkedList tab New and Add existing;
 * then Arrange page.
 */
export function getTabGroups(tab, { runAction, linkedListItems = [], menu }) {
  if (tab.value === 'details') return getDetailsGroups(menu)
  return groupsOf(
    tab.linkedList ? linkedListItems : getTabActionItems(tab, runAction),
    [menu.arrangeItem()],
  )
}

/** A tab's own actions, as its button or `+ New` menu offers them: what its body's empty space shows. */
export function getTabActionItems(tab, runAction) {
  const action = tab.action
  if (!action) return []
  if (action.items) {
    return action.items
      .filter(Boolean)
      .map((item) =>
        actionItem({ ...item, label: item.fullLabel || item.label }, () =>
          runAction(item),
        ),
      )
  }
  return action.label ? [actionItem(action, () => runAction(action))] : []
}

/** The Details tab's menu: Edit details (managers), Arrange page. */
export function getDetailsGroups(menu) {
  return groupsOf([
    menu.editItem(__('Edit details'), 'Details'),
    menu.arrangeItem(),
  ])
}

/** Edit fields in this section…: the Customize dialog on `part` with the section selected. */
export function editSectionItem(menu, part, section) {
  return menu.editItem(__('Edit fields in this section…'), part, { section })
}

/** Edit field…: the Customize dialog on `part` with the field selected. */
export function editFieldItem(menu, part, fieldname) {
  return menu.editItem(__('Edit field…'), part, { fieldname })
}

/**
 * A field's menu: Open its record (a Link with a page to open), Copy its shown
 * value (only with a value), Edit field… (managers).
 */
export function getFieldGroups({ label, shown, open, copy, editItem }) {
  return groupsOf(
    [
      open && {
        label: __('Open {0}', [shown]),
        icon: 'lucide-arrow-up-right',
        onClick: open,
      },
    ],
    [
      shown && {
        label: __('Copy {0}', [inSentence(label)]),
        icon: 'lucide-copy',
        onClick: copy,
      },
    ],
    [editItem],
  )
}

/** A label inside a sentence: "Annual Revenue" reads "annual revenue"; "GSTIN" stays. */
export function inSentence(label) {
  return label.replace(/\b([A-Z])(?=[a-z])/g, (letter) => letter.toLowerCase())
}

/**
 * A section title's menu: Collapse / Expand (where it folds), Edit fields in
 * this section… (managers), Arrange page (where Arrange page lists it).
 */
export function getSectionGroups({ isOpen, toggle, editItem, arrangeItem }) {
  return groupsOf(
    [
      toggle && {
        label: isOpen ? __('Collapse section') : __('Expand section'),
        icon: isOpen ? 'lucide-chevrons-down-up' : 'lucide-chevrons-up-down',
        onClick: toggle,
      },
    ],
    [editItem, arrangeItem],
  )
}

const NO_RECORD_MENU = {
  arrangeItem: () => null,
  editItem: () => null,
  isOn: () => true,
}

/** The record page's menu pieces; outside a record page, none. */
export function useRecordMenu() {
  return inject(RECORD_MENU, NO_RECORD_MENU)
}

/** A Map from a Table field's name to its gear's menu groups, for its header row's right-click (FieldsContextMenu). */
export const GRID_MENUS = Symbol('gridMenus')
