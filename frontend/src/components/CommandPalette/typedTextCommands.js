import {
  getDoctypeLabel,
  getDoctypeNoun,
  getDoctypeRoute,
} from '@/utils/doctypeRoutes'
import { openChildren } from '@/composables/useCommandPalette'
import { SHORTCUTS } from '@/utils/shortcuts'
import { getDoctypeRow } from './paletteScope'
import { getExactIdRow } from './recordRows'
import { matchDoctypes } from './searchableDoctypes'

const MIN_LENGTH = 2
const FALLBACK_DOCTYPE = 'CRM Lead'
// the Create row shows while the typed text finds this many records or fewer
export const CREATE_MAX_ROWS = 2
// after the records and activity, above Ask Flow
const CREATE_RANK = 0.5
// "Create Item" rows for "create item": below the typed text's own create
const CREATE_TYPE_RANK = 0.4
const CREATE_VERB = /^(?:create|new|add)\s+(.+)$/i
// "Other types" draws CRM's types and this many others; typing finds the rest
export const OTHER_TYPES_LIMIT = 30

/** The typed text's new record, as the create form's values, per doctype. */
const CREATE_VALUES = {
  'CRM Lead': splitName,
  'CRM Deal': (text) => ({ organization_name: text }),
  Contact: splitName,
  'CRM Organization': (text) => ({ organization_name: text }),
  'FCRM Note': (text) => ({ title: text }),
  'CRM Task': (text) => ({ title: text }),
}

/** "Acme Robotics" as `{ first_name: 'Acme', last_name: 'Robotics' }`; one word is a first name. */
export function splitName(text) {
  const [first, ...rest] = text.trim().split(/\s+/)
  return rest.length
    ? { first_name: first, last_name: rest.join(' ') }
    : { first_name: first }
}

/**
 * The create form's values for `text`: CRM's types split it as above; any other
 * fills its `create_text_field` (`get_searchable_doctypes`), else nothing.
 */
export function getCreateValues(doctype, text, rows = []) {
  const query = text.trim()
  if (Object.hasOwn(CREATE_VALUES, doctype))
    return CREATE_VALUES[doctype](query)
  const field = getDoctypeRow(rows, doctype)?.create_text_field
  return field ? { [field]: query } : {}
}

function isTyped(text) {
  return String(text || '').trim().length >= MIN_LENGTH
}

/** The doctype the typed text is for: the scope, else the page's, else Leads. */
export function getTextDoctype(scope, pageDoctype, isUsable) {
  if (scope) return isUsable(scope) ? scope : null
  if (pageDoctype && isUsable(pageDoctype)) return pageDoctype
  return isUsable(FALLBACK_DOCTYPE) ? FALLBACK_DOCTYPE : null
}

/**
 * The pinned `Find "sharma" in Leads` row: the doctype's list, its title field
 * filtered `like %text%` in the URL, as a standard view takes its filters.
 * Null under 2 characters or with no doctype.
 */
export function findCommand(text, doctype, rows) {
  const query = String(text || '').trim()
  if (!isTyped(query) || !doctype) return null
  const field = getDoctypeRow(rows, doctype)?.title_field || 'name'
  const route = getDoctypeRoute(doctype)
  if (!route) return null
  return {
    id: 'find-in-list',
    doctype,
    title: __('Find "{0}" in {1}', [query, getDoctypeLabel(doctype)]),
    translate: false,
    icon: 'list',
    pinned: true,
    shortcut: SHORTCUTS.findInList,
    to: {
      ...route,
      query: {
        ...route.query,
        [field]: JSON.stringify(['like', `%${query}%`]),
      },
    },
  }
}

export function canCreateFromText(doctype, rows) {
  return isTextCreatable(getDoctypeRow(rows, doctype))
}

// a `get_searchable_doctypes` row the user may create and whose form takes the text
function isTextCreatable(row) {
  return Boolean(
    row?.can_create &&
      (Object.hasOwn(CREATE_VALUES, row.doctype) || row.create_text_field),
  )
}

/** "HD Ticket" as "HD ticket", "Item Group" as "item group": a noun inside a sentence. */
export function getSentenceNoun(doctype) {
  return getDoctypeNoun(doctype)
    .split(' ')
    .map((word) =>
      /^\p{Lu}\p{Ll}*$/u.test(word) ? word.toLocaleLowerCase() : word,
    )
    .join(' ')
}

/**
 * The nouns, in lower case, of the types the user may create that share one
 * with another, as Territory and CRM Territory: their rows name the doctype too.
 */
export function getSharedNouns(rows) {
  const seen = new Set()
  const shared = new Set()
  for (const row of rows.filter((row) => row.can_create)) {
    const noun = getDoctypeNoun(row.doctype).toLocaleLowerCase()
    if (seen.has(noun)) shared.add(noun)
    seen.add(noun)
  }
  return shared
}

// the doctype's name under a row whose noun another type shares; CRM's own
// types are the ones the noun means, so they need none
function sharedNounSubtitle(doctype, shared) {
  if (Object.hasOwn(CREATE_VALUES, doctype)) return undefined
  return shared.has(getDoctypeNoun(doctype).toLocaleLowerCase())
    ? __(doctype)
    : undefined
}

/**
 * The types "Other types" offers besides `doctype`: CRM's own first, in their
 * order, then every other the text can fill, by name.
 */
export function getOtherTypes(doctype, rows) {
  const usable = rows.filter(
    (row) => row.doctype !== doctype && isTextCreatable(row),
  )
  const crm = Object.keys(CREATE_VALUES).filter((type) =>
    usable.some((row) => row.doctype === type),
  )
  const others = usable
    .map((row) => row.doctype)
    .filter((type) => !Object.hasOwn(CREATE_VALUES, type))
    .map((type) => ({ type, noun: getDoctypeNoun(type) }))
    .sort((a, b) => a.noun.localeCompare(b.noun))
    .map(({ type }) => type)
  return [...crm, ...others]
}

/**
 * The "Other types" rows to rank for `query`: those whose type name holds it,
 * CRM's types and the first OTHER_TYPES_LIMIT others, then a hint row when
 * more are left out.
 */
export function matchOtherTypes(commands, query) {
  const needle = query.trim().toLocaleLowerCase()
  const named = commands.filter((command) =>
    command.typeNames.some((name) => name.includes(needle)),
  )
  const crm = named.filter((command) => command.isCRMType)
  const others = named.filter((command) => !command.isCRMType)
  const hidden = others.length - OTHER_TYPES_LIMIT
  return [
    ...crm,
    ...others.slice(0, OTHER_TYPES_LIMIT),
    ...(hidden > 0 ? [moreTypesCommand(hidden)] : []),
  ]
}

// last, whatever the text: a rank bypasses matching, and 0 is below any match
function moreTypesCommand(count) {
  return {
    id: 'other-types-more',
    title: __('Type to find {0} more types', [count]),
    translate: false,
    icon: 'search',
    rank: 0,
    disabled: true,
  }
}

/** Whether the Create row shows: typed text whose own answer found few records. */
export function shouldOfferCreate(text, recordCount, isSettled) {
  return isTyped(text) && isSettled && recordCount <= CREATE_MAX_ROWS
}

/**
 * One `New lead "Acme Robotics"` row for `doctype`; its Tab action
 * (`otherTypes`) lists the other creatable doctypes with the same text.
 * `create(doctype, values)` opens the doctype's create form.
 */
export function createTextCommand(text, doctype, rows, create) {
  const query = text.trim()
  const hasOthers = rows.some(
    (row) => row.doctype !== doctype && isTextCreatable(row),
  )
  const otherTypes = {
    title: __('New "{0}"', [query]),
    // a sheet on a phone while the list is short, else a level that typing filters
    children: async () => {
      const shared = getSharedNouns(rows)
      return getOtherTypes(doctype, rows).map((other) =>
        createRow(query, other, rows, create, shared),
      )
    },
    match: matchOtherTypes,
  }
  return {
    ...createRow(query, doctype, rows, create),
    group: 'Create',
    rank: CREATE_RANK,
    keys: hasOthers ? ['Tab'] : undefined,
    tab: hasOthers
      ? {
          label: __('Other types'),
          drill: true,
          command: otherTypes,
          run: () => openChildren(otherTypes),
        }
      : undefined,
  }
}

function createRow(text, doctype, rows, create, shared = new Set()) {
  const noun = getSentenceNoun(doctype)
  return {
    id: `create-text-${doctype}`,
    title: __('New {0} "{1}"', [noun, text]),
    subtitle: sharedNounSubtitle(doctype, shared),
    // a sheet of types names only the type
    shortTitle: getDoctypeNoun(doctype),
    translate: false,
    icon: 'plus',
    aliases: [doctype],
    isCRMType: Object.hasOwn(CREATE_VALUES, doctype),
    typeNames: [noun.toLocaleLowerCase(), doctype.toLocaleLowerCase()],
    perform: () => create(doctype, getCreateValues(doctype, text, rows)),
  }
}

/**
 * The Create row for the typed text, or null: `records` are the rows shown,
 * `isSettled` true once the text's own answer landed. An ID typed in full
 * opens its record, so it offers no create. The doctype is the scope, else
 * `pageDoctype`, else Leads, among those the user may create.
 */
export function getCreateTextCommand({
  text,
  records,
  isSettled,
  scope,
  pageDoctype,
  rows,
  create,
}) {
  if (getExactIdRow(records, text)) return null
  if (!shouldOfferCreate(text, records.length, isSettled)) return null
  const doctype = getTextDoctype(scope, pageDoctype, (type) =>
    canCreateFromText(type, rows),
  )
  return doctype ? createTextCommand(text, doctype, rows, create) : null
}

/**
 * "create item", "new item" or "add item": a `Create Item` row per type the
 * user may create whose name holds the words after the verb, as Navigate finds
 * doctypes (from 2 characters, at most 8). CRM's own types have their Create
 * rows already. Each row carries `doctype`; its `perform` is the caller's.
 */
export function createTypeCommands(query, rows) {
  const words = String(query || '')
    .trim()
    .match(CREATE_VERB)?.[1]
  if (!words) return []
  const creatable = rows.filter(
    (row) => row.can_create && !Object.hasOwn(CREATE_VALUES, row.doctype),
  )
  const found = matchDoctypes(creatable, words)
  const shared = found.length ? getSharedNouns(rows) : new Set()
  return found.map(({ doctype }, index) => ({
    id: `create-type-${doctype}`,
    title: __('Create {0}', [getDoctypeNoun(doctype)]),
    subtitle: sharedNounSubtitle(doctype, shared),
    translate: false,
    group: 'Create',
    icon: 'plus',
    aliases: [doctype],
    rank: CREATE_TYPE_RANK - index / 1000,
    doctype,
  }))
}
