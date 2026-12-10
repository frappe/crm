// A copy of @framework/ui's ActionMenu/menuOptions until CRM's frappe ships it.
import { h } from 'vue'

/**
 * The groups ({ label?, items: [{ label, icon?, theme?, checked?, keepOpen?, onClick }] })
 * as frappe-ui menu options. `checked` draws a check at the row's end; `keepOpen`
 * keeps the menu open after the pick (frappe#49238).
 */
export function menuOptions(groups) {
  return groups
    .filter((group) => group.items.length)
    .map((group) => ({
      group: group.label ?? '',
      hideLabel: !group.label,
      options: group.items.map((item) => ({
        label: item.label,
        icon: item.icon,
        disabled: item.disabled,
        theme: item.theme,
        onClick: (event) => {
          if (item.keepOpen) event?.preventDefault()
          item.onClick()
        },
        slots: item.checked ? { suffix: checkMark } : undefined,
      })),
    }))
}

function checkMark() {
  return h('span', {
    class: 'lucide-check size-4 text-ink-gray-7',
    'aria-label': 'Selected',
  })
}

const NATIVE_MENU_TARGETS =
  "a[href], input, textarea, select, [contenteditable]:not([contenteditable='false'])"

/** A right-click that the browser's own menu serves better: on a link or an editable field, or inside text selected before it. */
export function wantsNativeMenu(event, hadSelection) {
  const target = event.target instanceof Element ? event.target : null
  return hadSelection || !!target?.closest(NATIVE_MENU_TARGETS)
}

/** `area` holds the page's current text selection. */
export function hasSelectionIn(area) {
  const selection = window.getSelection()
  if (!selection || selection.isCollapsed || !selection.anchorNode) return false
  return area.contains(selection.anchorNode)
}
