import { getDoctypeIcon } from '@/utils/navigation'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { scoreCommand } from '@/utils/commandPalette'
import { recordContains, recordKeywords, searchKey } from './paletteSearch'

// above every other group while typing
const GO_TO_RANK = 100000
const NOT_ALIASES = new Set(['doctype', 'name', 'title', 'corrected_query'])
// the open record's ties a search adds to the server's rows, at most
const RELATED_SHOWN = 5

/**
 * A record's values that may say why it matched, in the server's field order,
 * then its name (the ID): search_records rows hold the fields it searched.
 */
export function recordAliases(row) {
  const fields = Object.entries(row)
    .filter(([key, value]) => !NOT_ALIASES.has(key) && value)
    .map(([, value]) => String(value))
  return [...fields, row.name]
}

/**
 * A record row: opens the record; a link (`to`), so it can open in a new tab.
 * `group` is Recent, Records or Go to.
 */
export function recordCommand(row, group) {
  const found = group !== 'Recent'
  return {
    id: `record-${row.doctype}-${row.name}`,
    title: row.title,
    // The server matched these on fields the title may not contain.
    keywords: found ? recordKeywords(row) : undefined,
    aliases: found ? recordAliases(row) : undefined,
    translate: false,
    // a phone marks the typed text in a found record's name
    markTitle: found,
    subtitle: row.doctype.replace('CRM ', ''),
    group,
    icon: getDoctypeIcon(row.doctype) || 'file-text',
    to: getDoctypeRoute(row.doctype, row.name),
    // the search row: Recent keeps its doctype and name, the actions read the rest
    record: row,
  }
}

/** The row whose ID is the typed text, ignoring case, or null. */
export function getExactIdRow(rows, text) {
  const id = String(text || '')
    .trim()
    .toLocaleLowerCase()
  if (!id) return null
  return rows.find((row) => String(row.name).toLocaleLowerCase() === id) || null
}

/**
 * The record rows to list: the one whose ID is the text first, in "Go to",
 * then the rest under Records. `related` are the open record's ties
 * (get_related_records): those the text finds lead Records with `note`, such as
 * "This deal", even when the server's few rows left them out. With a
 * `correction`, the rows hold that text instead of the typed one: they rank and
 * mark as if it were typed.
 */
export function recordCommands(
  rows,
  text,
  { related = [], note = '', correction = null } = {},
) {
  const exact = correction ? null : getExactIdRow(rows, text)
  const found = correction ? rows : withRelated(rows, related, text)
  const records = found
    .filter((row) => row !== exact)
    .map((row) => recordCommand(row, 'Records'))
  return [
    ...(exact ? [{ ...recordCommand(exact, 'Go to'), rank: GO_TO_RANK }] : []),
    ...rankRecords(records, related, { note, correction, text }),
  ]
}

const recordId = (row) => `${row.doctype}\u0001${row.name}`

// the related rows the typed text finds that the server's answer left out, up
// to 5 related rows in all: an organization's twenty deals would bury the rest
function withRelated(rows, related, text) {
  const query = searchKey(text)
  const relatedIds = new Set(related.map(recordId))
  const listed = new Set(rows.map(recordId))
  const shown = rows.filter((row) => relatedIds.has(recordId(row))).length
  const missing = related.filter(
    (row) => !listed.has(recordId(row)) && recordContains(row, query),
  )
  return [...rows, ...missing.slice(0, Math.max(RELATED_SHOWN - shown, 0))]
}

// Related rows rank above the best record; a correction's rows rank by it, as
// the typed text does not match them. Untouched rows rank as any other row.
function rankRecords(commands, related, { note, correction, text }) {
  const relatedIds = new Set(related.map(recordId))
  const isRelated = (command) => relatedIds.has(recordId(command.record))
  if (!correction && !commands.some(isRelated)) return commands
  const matchText = correction || text
  const score = (command) => Math.max(scoreCommand(command, matchText), 0)
  const top = Math.max(0, ...commands.map(score))
  return commands.map((command) => {
    const marked = correction ? { ...command, markText: correction } : command
    if (isRelated(command))
      return { ...marked, note, rank: top + 1 + score(command) / 10000 }
    return correction ? { ...marked, rank: score(command) } : command
  })
}

/** The gray line above Records when they hold a close spelling of the typed text; not a row to pick. */
export function correctionNote(correction) {
  if (!correction) return null
  return {
    id: 'record-correction-note',
    title: __('Showing results for "{0}"', [correction]),
    translate: false,
    icon: 'info',
    quiet: true,
  }
}
