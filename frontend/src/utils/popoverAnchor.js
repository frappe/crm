// frappe-ui's Popover opens below its trigger with this gap, right edges lined
// up when it aligns to the end
const POPOVER_OFFSET = 4
// the gap a menu leaves between itself and a submenu
const SUBMENU_GAP = 4
const TRIGGER_HEIGHT = 28

/**
 * Where to place a fixed, invisible popover trigger so its end-aligned popover
 * opens beside a menu row, as a submenu would: just above the row's top, its
 * right edge a gap left of the menu.
 */
export function getBesideRowAnchor(rowRect, menuRect, viewportWidth) {
  return {
    top: `${rowRect.top - TRIGGER_HEIGHT - POPOVER_OFFSET}px`,
    right: `${viewportWidth - menuRect.left + SUBMENU_GAP}px`,
    height: `${TRIGGER_HEIGHT}px`,
  }
}

/** Where to place that trigger so the popover opens under a button, as its own would. */
export function getUnderButtonAnchor(buttonRect, viewportWidth) {
  return {
    top: `${buttonRect.top}px`,
    right: `${viewportWidth - buttonRect.right}px`,
    height: `${buttonRect.height}px`,
  }
}
