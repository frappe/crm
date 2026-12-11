import { SHORTCUT_LIST } from './shortcutsList'
import { isSameShortcut, matchesShortcut } from '@/utils/shortcuts'

// what one app may add to the palette; the rest of its commands are left out
export const MAX_APP_COMMANDS = 10
const MAX_TITLE = 80
const MAX_TEXT = 200
const ICON_NAME = /^[a-z0-9-]+$/
const SHORTCUT_KEYS = new Set(['key', 'mod', 'shift', 'alt'])

/**
 * The palette rows of the installed apps' commands (`{ <app>: { <name>:
 * command } }`, as `getCommands` gives them): each command whose
 * declaration has `palette`, on every page. A row runs the command's
 * `run(null, palette.args)`. A wrong `palette` leaves its command out and
 * is reported; an app's rows past MAX_APP_COMMANDS too.
 */
export function getAppPaletteCommands(
  commands,
  { report = console.error } = {},
) {
  const taken = SHORTCUT_LIST.map((row) => row.shortcut).filter(Boolean)
  return Object.entries(commands || {}).flatMap(([app, declared]) => {
    const rows = []
    for (const [name, command] of Object.entries(declared || {})) {
      if (!command?.palette) continue
      if (rows.length === MAX_APP_COMMANDS) {
        report(
          `CRM: the ${app} app adds more than ${MAX_APP_COMMANDS} palette commands; the rest are left out`,
        )
        break
      }
      const problem = getPaletteProblem(command, taken)
      if (problem) {
        report(`CRM: ${app}.${name} is left out of the palette: ${problem}`)
        continue
      }
      if (command.palette.shortcut) taken.push(command.palette.shortcut)
      rows.push(toRow(app, name, command))
    }
    return rows
  })
}

function toRow(app, name, { palette, run }) {
  return {
    id: `app-${app}-${name}`,
    title: palette.title,
    group: palette.group || 'Commands',
    icon: palette.icon || 'zap',
    keywords: palette.keywords,
    shortcut: palette.shortcut,
    perform: () => run(null, { ...palette.args }),
  }
}

/** Why a command's `palette` cannot be a row, or null. `taken`: shortcuts already in use. */
export function getPaletteProblem(command, taken = []) {
  const { palette } = command
  if (!isPlainObject(palette)) return 'palette must be an object'
  if (typeof command.run !== 'function') return 'run must be a function'
  if (!isText(palette.title, MAX_TITLE))
    return `palette.title must be text of 1 to ${MAX_TITLE} characters`
  if (palette.group != null && !isText(palette.group, MAX_TITLE))
    return 'palette.group must be text'
  if (palette.keywords != null && !isText(palette.keywords, MAX_TEXT))
    return 'palette.keywords must be text'
  if (palette.icon != null && !ICON_NAME.test(String(palette.icon)))
    return 'palette.icon must be a lucide icon name, such as "phone"'
  if (palette.args != null && !isPlainObject(palette.args))
    return 'palette.args must be an object'
  if (palette.shortcut != null)
    return getShortcutProblem(palette.shortcut, taken)
  return null
}

function getShortcutProblem(shortcut, taken) {
  if (!isPlainObject(shortcut) || typeof shortcut.key !== 'string')
    return 'palette.shortcut must be { key, mod, shift, alt }'
  if (Object.keys(shortcut).some((key) => !SHORTCUT_KEYS.has(key)))
    return 'palette.shortcut takes only key, mod, shift and alt'
  if (!shortcut.mod || !(shortcut.shift || shortcut.alt))
    return 'palette.shortcut needs mod and shift or alt, so it never takes a key the user types or edits with'
  if (taken.some((other) => isSameShortcut(shortcut, other)))
    return 'palette.shortcut is already in use'
  return null
}

/** The app row whose shortcut `event` is, or null. */
export function findShortcutRow(event, rows) {
  if (event.defaultPrevented) return null
  return (
    rows.find(
      (command) => command.shortcut && matchesShortcut(event, command.shortcut),
    ) || null
  )
}

function isText(value, max) {
  return (
    typeof value === 'string' && value.trim().length > 0 && value.length <= max
  )
}

function isPlainObject(value) {
  return Boolean(value) && Object.getPrototypeOf(value) === Object.prototype
}
