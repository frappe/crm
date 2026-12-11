import { frappeRequest } from 'frappe-ui'
import {
  readRecent,
  recentNamesByDoctype,
  sortByRecency,
} from '@/utils/recentRecords'
import { stripMarks } from '@/utils/markedText'
import { createSearchChannel } from './searchChannel'
import {
  matchDoctypes,
  refreshSearchableDoctypes,
  searchableDoctypes,
} from './searchableDoctypes'

const RECORD_MIN_LENGTH = 2
// the server finds no activity under 3 characters
const ACTIVITY_MIN_LENGTH = 3
// activity is slower and less wanted than records: wait for typing to pause
const ACTIVITY_DELAY = 250

export function searchKey(text) {
  return String(text || '')
    .trim()
    .toLocaleLowerCase()
}

/**
 * The palette's server search. Records (and, for no text, recent and upcoming) and
 * activity each send one request at a time and keep their answers while the palette is
 * open; doctypes are matched here. Every getter takes the current text.
 */
export function createPaletteSearch(user) {
  const records = createSearchChannel({
    fetch: (query) => fetchRecords(query, user),
    accepts: (query) => !query || query.length >= RECORD_MIN_LENGTH,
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
    search(text) {
      records.search(searchKey(text))
      activity.search(searchKey(text))
    },
    records: (text) =>
      rowsFor(records, text, (answer) => answer.matches, recordContains),
    activity: (text) =>
      rowsFor(activity, text, (answer) => answer, hitContains),
    recent: () => records.best('')?.answer.recent || [],
    upcoming: () => records.best('')?.answer.upcoming || [],
    doctypes: (text) => matchDoctypes(searchableDoctypes.value, text),
    isSearchingRecords: (text) =>
      Boolean(searchKey(text)) && records.isPending(searchKey(text)),
    isSearchingActivity: (text) => activity.isPending(searchKey(text)),
    hasRecordError: (text) => records.hasFailed(searchKey(text)),
  }
}

// Another text's answer shows only the rows that also contain this text.
function rowsFor(channel, text, rowsOf, contains) {
  const query = searchKey(text)
  const found = query ? channel.best(query) : null
  if (!found) return []
  const rows = rowsOf(found.answer)
  return found.query === query
    ? rows
    : rows.filter((row) => contains(row, query))
}

// search_records rows: doctype, name, title, then the fields the server searched
const NOT_KEYWORDS = new Set(['doctype', 'title'])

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

// typed text: search_records; no text: search for recent and upcoming
async function fetchRecords(query, user) {
  if (query) {
    const rows = await frappeRequest({
      url: 'crm.api.command_palette.search_records',
      method: 'GET',
      params: { query },
    })
    return { matches: rows || [], recent: [], upcoming: [] }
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
  return {
    matches: [],
    recent: sortByRecency(data.recent || [], recent),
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
