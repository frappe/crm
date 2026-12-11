import { frappeRequest } from 'frappe-ui'
import {
  mergeRecent,
  readRecent,
  recentNamesByDoctype,
  recordTitleKey,
  writeRecent,
} from '@/utils/recentRecords'
import { stripMarks } from '@/utils/markedText'
import { createSearchChannel } from './searchChannel'
import {
  matchDoctypes,
  refreshSearchableDoctypes,
  searchableDoctypes,
} from './searchableDoctypes'

const RECORD_MIN_LENGTH = 2
// rows of the one doctype a scoped search asks for
export const SCOPE_LIMIT = 20
// never typed, so a scoped key cannot be mistaken for typed text
const SCOPE_SEPARATOR = '\u0001'
// the server finds no activity under 3 characters
const ACTIVITY_MIN_LENGTH = 3
// activity is slower and less wanted than records: wait for typing to pause
const ACTIVITY_DELAY = 250

export function searchKey(text) {
  return String(text || '')
    .trim()
    .toLocaleLowerCase()
}

/** The records channel's key: the text, after its scope's doctype when there is one. */
export function recordKey(text, scope = null) {
  return scope
    ? `${scope}${SCOPE_SEPARATOR}${searchKey(text)}`
    : searchKey(text)
}

function parseRecordKey(key) {
  const at = key.indexOf(SCOPE_SEPARATOR)
  return at < 0
    ? { scope: null, query: key }
    : { scope: key.slice(0, at), query: key.slice(at + 1) }
}

/**
 * The palette's server search. Records (and, for no text, recent and upcoming) and
 * activity each send one request at a time and keep their answers while the palette is
 * open; doctypes are matched here. Every getter takes the current text, and the record
 * getters the scope: a doctype that narrows the records to its own, up to 20, with no
 * activity searched.
 */
export function createPaletteSearch(user) {
  const records = createSearchChannel({
    fetch: (key) => fetchRecords(parseRecordKey(key), user),
    accepts: (key) => acceptsRecordKey(parseRecordKey(key)),
    onError: (error) =>
      console.error('Command palette record search failed', error),
  })
  const activity = createSearchChannel({
    fetch: fetchActivity,
    accepts: (query) => query.length >= ACTIVITY_MIN_LENGTH,
    delay: ACTIVITY_DELAY,
    // the records still show; only the activity group is missing
    onError: (error) =>
      console.error('Command palette activity search failed', error),
  })

  return {
    // recent and upcoming draw from the last answer while a fresh one loads
    open() {
      refreshSearchableDoctypes()
      records.revalidate('')
    },
    close() {
      records.clear('')
      activity.clear()
    },
    search(text, scope = null) {
      records.search(recordKey(text, scope))
      // a scoped search lists records only
      activity.search(scope ? null : searchKey(text))
    },
    records: (text, scope = null) => recordRows(records, text, scope),
    // the close spelling the text's own answer holds instead of it, else null
    correction: (text, scope = null) => {
      const key = recordKey(text, scope)
      const found = searchKey(text) ? records.best(key) : null
      return found?.query === key ? found.answer.corrected || null : null
    },
    activity: (text) =>
      rowsFor(activity, searchKey(text), (answer) => answer, hitContains),
    // null before the first answer for no text; then this browser's list, which
    // holds the server's, with the titles of the last answer
    recent: (scope = null) => {
      const answer = records.best('')?.answer
      if (!answer) return null
      const items = readRecent(user).filter(
        (item) => !scope || item.doctype === scope,
      )
      return { items, titles: answer.titles, asked: answer.asked }
    },
    upcoming: () => records.best('')?.answer.upcoming || [],
    doctypes: (text) => matchDoctypes(searchableDoctypes.value, text),
    isSearchingRecords: (text, scope = null) =>
      Boolean(searchKey(text)) && records.isPending(recordKey(text, scope)),
    // no answer for no text yet: the first open on a page
    isLoadingRecent: () => records.isPending(''),
    isSearchingActivity: (text) => activity.isPending(searchKey(text)),
    hasRecordError: (text, scope = null) =>
      records.hasFailed(recordKey(text, scope)),
  }
}

function acceptsRecordKey({ scope, query }) {
  if (!query) return !scope
  return query.length >= RECORD_MIN_LENGTH
}

// another scope's answer never stands in for this one's, nor another text's correction
function recordRows(channel, text, scope) {
  const query = searchKey(text)
  if (!query) return []
  const found = channel.best(recordKey(text, scope))
  if (found?.answer.corrected && found.query !== recordKey(text, scope))
    return []
  const rows = rowsFor(
    channel,
    recordKey(text, scope),
    (answer) => answer.matches,
    (row) => recordContains(row, query),
  )
  return rows.filter((row) => (scope ? row.doctype === scope : true))
}

// Another text's answer shows only the rows that also contain this text.
function rowsFor(channel, key, rowsOf, contains) {
  const found = key ? channel.best(key) : null
  if (!found) return []
  const rows = rowsOf(found.answer)
  return found.query === key ? rows : rows.filter((row) => contains(row, key))
}

// search_records rows: doctype, name, title, then the fields the server searched,
// and for a close spelling the text it found
const NOT_KEYWORDS = new Set(['doctype', 'title', 'corrected_query'])

/** The row's other matched values, so a title match can rank above them. */
export function recordKeywords(row) {
  return Object.entries(row)
    .filter(([key, value]) => !NOT_KEYWORDS.has(key) && value)
    .map(([, value]) => value)
    .join(' ')
}

export function recordContains(row, query) {
  return searchKey(`${row.title} ${recordKeywords(row)}`).includes(query)
}

export function hitContains(hit, query) {
  const text = `${hit.parent_title} ${hit.title} ${hit.snippet}`
  return searchKey(stripMarks(text)).includes(query)
}

// typed text: search_records (a scope's list of doctypes goes by POST), which searches
// a close spelling when the text finds no record; no text: search for recent and
// upcoming, whose recent items join this browser's list
async function fetchRecords({ scope, query }, user) {
  if (query) {
    const rows = await frappeRequest(
      scope
        ? {
            url: 'crm.api.command_palette.search_records',
            method: 'POST',
            params: {
              query,
              doctypes: [scope],
              limit: SCOPE_LIMIT,
              suggest: true,
            },
          }
        : {
            url: 'crm.api.command_palette.search_records',
            method: 'GET',
            params: { query, suggest: true },
          },
    )
    const matches = (rows || []).slice(0, scope ? SCOPE_LIMIT : undefined)
    return {
      matches,
      upcoming: [],
      corrected: matches[0]?.corrected_query || null,
    }
  }
  const recent = readRecent(user)
  const data = await frappeRequest({
    url: 'crm.api.command_palette.search',
    method: 'GET',
    params: {
      query,
      include_activity: false,
      include_doctypes: false,
      recent_names: JSON.stringify(recentNamesByDoctype(recent)),
    },
  })
  const saved = data.recent_items || []
  writeRecent(user, mergeRecent(readRecent(user), saved))
  const records = [...recent, ...saved].filter((item) => !item.command)
  return {
    matches: [],
    titles: new Map(
      (data.recent || []).map((row) => [recordTitleKey(row), row.title]),
    ),
    asked: new Set(records.map(recordTitleKey)),
    upcoming: data.upcoming || [],
  }
}

async function fetchActivity(query) {
  const hits = await frappeRequest({
    url: 'crm.api.command_palette.search_activity',
    method: 'GET',
    params: { query },
  })
  return hits || []
}
