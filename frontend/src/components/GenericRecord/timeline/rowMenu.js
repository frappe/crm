// A copy of @framework/ui's ActionMenu/menuOptions until CRM's frappe ships it.

/** The groups ({ label?, items: [{ label, icon?, theme?, onClick }] }) as frappe-ui menu options. */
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
        onClick: item.onClick,
      })),
    }))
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
