import { isTypingTarget } from '@/utils/genericListKeys'

// controls that move through their own options with the arrows
const OWN_KEYS_SELECTOR = [
  '[role="combobox"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[role="radiogroup"]',
  '[role="slider"]',
  '[role="tree"]',
  '[role="grid"]',
].join(', ')

/**
 * The row `step` rows from `current` in a split rail, or null at either end.
 * From nothing open, only a step down opens a row: the first one.
 */
export function getAdjacentRow(names, current, step) {
  if (!current) return step > 0 ? (names[0] ?? null) : null
  const index = names.indexOf(current)
  if (index < 0) return null
  return names[index + step] ?? null
}

/**
 * What a keydown asks of a split view: 'next', 'previous', 'fullPage' or null.
 * Nothing while typing, in a control with its own arrow keys, or under an
 * overlay.
 */
export function getSplitKeyAction(event, { isMac = false, overlayOpen } = {}) {
  if (event.defaultPrevented || overlayOpen) return null
  if (isTypingTarget(event.target)) return null
  if (event.target?.closest?.(OWN_KEYS_SELECTOR)) return null
  return actionOf(event, isMac)
}

function actionOf(event, isMac) {
  const { key, metaKey, ctrlKey, altKey, shiftKey } = event
  if (key === 'Enter') {
    const mod = isMac ? metaKey && !ctrlKey : ctrlKey && !metaKey
    return mod && !altKey && !shiftKey ? 'fullPage' : null
  }
  if (metaKey || ctrlKey || altKey || shiftKey) return null
  if (key === 'ArrowDown') return 'next'
  if (key === 'ArrowUp') return 'previous'
  return null
}
