// A copy of @framework/ui's ActionMenu/menuOptions until CRM's frappe ships it
// (frappe/frappe ActionContextMenu: Shift guard, nested menus, link menus, key hints).
import { KeyboardShortcut } from 'frappe-ui'
import { h } from 'vue'

/**
 * The groups ({ label?, items: [{ label, icon?, theme?, shortcut?, checked?, keepOpen?, items?, switch?, switchValue?, onClick }] })
 * as frappe-ui menu options. `checked` draws a check at the row's end, else
 * `shortcut` (a KeyboardShortcut combo, such as `E` or `Mod+Backspace`) its
 * key, else `suffix` its text; `keepOpen` keeps the menu open after the pick
 * (frappe#49238); `items` makes the row a submenu; `switch` draws a switch
 * set to `switchValue`, and `onClick` gets the new value.
 */
export function menuOptions(groups) {
  return groups
    .filter((group) => group.items.length)
    .map((group) => ({
      group: group.label ?? '',
      hideLabel: !group.label,
      options: group.items.map(menuOption),
    }))
}

function menuOption(item) {
  const option = {
    label: item.label,
    icon: item.icon,
    disabled: item.disabled,
    theme: item.theme,
  }
  if (item.items) return { ...option, submenu: item.items.map(menuOption) }
  if (item.switch) {
    const { switchValue, onClick } = item
    return { ...option, switch: true, switchValue, onClick }
  }
  return {
    ...option,
    onClick: (event) => {
      if (item.keepOpen) event?.preventDefault()
      item.onClick?.()
    },
    slots: suffixSlots(item),
  }
}

function suffixSlots(item) {
  if (item.checked) {
    return {
      suffix: () =>
        h('span', {
          class: 'lucide-check size-4 text-ink-gray-7',
          'aria-label': 'Selected',
        }),
    }
  }
  if (item.shortcut) {
    return { suffix: () => h(KeyboardShortcut, { combo: item.shortcut }) }
  }
  if (item.suffix) {
    return {
      suffix: () => h('span', { class: 'text-ink-gray-5' }, item.suffix),
    }
  }
  return undefined
}

/** A right-click that the browser's own menu serves better: with Shift, on an editable field, inside text selected before it, or on a link the menu does not own. */
export function wantsNativeMenu(event, hadSelection, ownsLinks = false) {
  if (event.shiftKey || hadSelection) return true
  const target = event.target instanceof Element ? event.target : null
  return !!target?.closest(
    ownsLinks ? EDITABLE_TARGETS : `a[href], ${EDITABLE_TARGETS}`,
  )
}

const EDITABLE_TARGETS =
  "input, textarea, select, [contenteditable]:not([contenteditable='false'])"

/** `area` holds the page's current text selection. */
export function hasSelectionIn(area) {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || !selection.anchorNode) return false
  return area.contains(selection.anchorNode)
}
