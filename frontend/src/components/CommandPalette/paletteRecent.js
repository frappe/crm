import { frappeRequest } from 'frappe-ui'
import {
  mergeRecent,
  readRecent,
  recordTitleKey,
  rememberRecent,
  writeRecent,
} from '@/utils/recentRecords'
import { recordCommand } from './recordRows'

const SAVE_URL = 'crm.api.command_palette.save_recent_items'

// rows that run the same thing again from anywhere; page actions, scoped search,
// typed text, Ask Flow and the rows of other levels are tied to where they ran
const RECORDED_TYPES = new Set([
  'navigation',
  'doctype',
  'create',
  'settings',
  'account',
  'app',
])
const NOT_RECORDED = new Set(['user-menu-log-out'])

/**
 * What running `command` (tracked as `type`) adds to Recent, or null: a record row
 * its record, with the title it showed; a command that runs the same from any page
 * its id. A row that opens a level records nothing; its rows record themselves.
 */
export function getRecentItem(command, type) {
  if (type === 'record' && command.record)
    return {
      doctype: command.record.doctype,
      name: command.record.name,
      title: command.title,
    }
  const id = command.recentId || command.id
  if (!RECORDED_TYPES.has(type) || command.children || NOT_RECORDED.has(id))
    return null
  return { command: id }
}

/**
 * Remembers `item` here at once, then sends the list to the server, which merges it
 * with what other devices sent. One request, never retried, never awaited by the
 * command; a failure leaves the list in this browser.
 */
export function recordRecent(user, item) {
  const items = rememberRecent(user, item)
    .filter((entry) => entry.used_at)
    .map(({ command, doctype, name, used_at }) =>
      command ? { command, used_at } : { doctype, name, used_at },
    )
  frappeRequest({ url: SAVE_URL, method: 'POST', params: { items } })
    .then((saved) => writeRecent(user, mergeRecent(readRecent(user), saved)))
    .catch((error) => console.warn('Could not save recent items', error))
}

/**
 * Recent's rows, newest first. A record shows with the title the server last gave
 * it; one the server was asked about and did not return (deleted, no access) is
 * left out; one opened since shows with the title it was opened with, else the one
 * `titleOf(item)` reads from the page that loaded it. A command shows as the live
 * row with that id; one that no longer exists here is left out. `commands` are the
 * rows the palette lists now, `titles` maps recordTitleKey to a title, `asked` holds
 * the keys the server was asked about.
 */
export function recentRows(
  items,
  { commands, titles, asked, titleOf = () => null },
) {
  const byId = new Map(commands.map((command) => [command.id, command]))
  return items
    .map((item) =>
      item.command
        ? commandRow(byId.get(item.command) || byId.get(`${item.command}-flat`))
        : recordRow(item, titles, asked, titleOf),
    )
    .filter(Boolean)
}

function recordRow(item, titles, asked, titleOf) {
  const key = recordTitleKey(item)
  const title = asked.has(key) ? titles.get(key) : item.title || titleOf(item)
  if (!title) return null
  return recordCommand({ ...item, title }, 'Recent')
}

// what a recent command is: a view, a page it opens, a setting, else a command
function recentLabel(command) {
  if (command.savedView) return __('View')
  if (command.group === 'Navigate') return __('Page')
  if (command.group === 'Settings') return __('Settings')
  return __('Command')
}

// the command's own row under Recent: same icon, title and run; the type label
// says what it is
function commandRow(command) {
  if (!command) return null
  return {
    ...command,
    id: `recent-${command.id}`,
    group: 'Recent',
    subtitle: recentLabel(command),
    value: undefined,
    hideWhenEmpty: false,
    weight: undefined,
    rank: undefined,
  }
}
