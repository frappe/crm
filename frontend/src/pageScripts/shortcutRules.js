// What a page script's `shortcut` on an action may be: the checker reports
// the rest, and the page runs only the keys these rules take (items.js).
import {
  getShortcutProblem,
  isSameShortcut,
  parseShortcut,
} from '../utils/shortcuts'

// the keys whose items are actions that run on their page
const ACTION_KEYS = ['header', 'quickActions']

/**
 * The key an action declares, as the page binds it, in the shortcuts list's
 * "This page" group (scope `page`); undefined when there is none or the
 * rules refuse it.
 */
export function getActionShortcut(text) {
  const shortcut = parseShortcut(text)
  if (!shortcut || getShortcutProblem(shortcut)) return undefined
  return { ...shortcut, scope: 'page' }
}

/**
 * Report a `shortcut` that is not Shift and one letter, that CRM already
 * uses (Shift+X selects a range), and a key two actions of the script share.
 */
export function checkShortcutKeys(value, report) {
  const taken = []
  for (const [path, text] of getDeclaredKeys(value)) {
    const shortcut = parseShortcut(text)
    const problem = getShortcutProblem(shortcut)
    if (problem) {
      const message = `shortcut ${problem}`
      report({ path, code: 'bad_shortcut', message })
      continue
    }
    const same = taken.find(([, key]) => isSameShortcut(key, shortcut))
    if (same) {
      const message = `${text} is also the key of ${same[0].replace(/\.shortcut$/, '')}: give each action its own key`
      report({ path, code: 'same_shortcut', message })
      continue
    }
    taken.push([path, shortcut])
  }
}

// every literal `shortcut` of an action and of a menu's items, with its path
function getDeclaredKeys(value) {
  const keys = []
  const walk = (items, path) => {
    if (!isObject(items)) return
    for (const [name, item] of Object.entries(items)) {
      if (!isObject(item)) continue
      if (typeof item.shortcut === 'string')
        keys.push([`${path}.${name}.shortcut`, item.shortcut])
      walk(item.items, `${path}.${name}.items`)
    }
  }
  ACTION_KEYS.forEach((key) => walk(value?.[key], key))
  return keys
}

function isObject(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}
