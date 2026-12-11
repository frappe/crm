import { getDoctypeIcon } from '@/utils/navigation'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { recordKeywords } from './paletteSearch'

// above every other group while typing
const GO_TO_RANK = 100000
const NOT_ALIASES = new Set(['doctype', 'name', 'title'])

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
 * then the rest under Records.
 */
export function recordCommands(rows, text) {
  const exact = getExactIdRow(rows, text)
  return [
    ...(exact ? [{ ...recordCommand(exact, 'Go to'), rank: GO_TO_RANK }] : []),
    ...rows
      .filter((row) => row !== exact)
      .map((row) => recordCommand(row, 'Records')),
  ]
}
