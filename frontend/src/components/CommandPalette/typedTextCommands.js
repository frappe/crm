import {
  getDoctypeLabel,
  getDoctypeNoun,
  getDoctypeRoute,
} from '@/utils/doctypeRoutes'
import { openChildren } from '@/composables/useCommandPalette'
import { getDoctypeRow } from './paletteScope'
import { getExactIdRow } from './recordRows'

const MIN_LENGTH = 2
const FALLBACK_DOCTYPE = 'CRM Lead'
// the Create row shows while the typed text finds this many records or fewer
export const CREATE_MAX_ROWS = 2
// after the records and activity, above Ask Flow
const CREATE_RANK = 0.5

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

export function getCreateValues(doctype, text) {
  return CREATE_VALUES[doctype](text.trim())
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
    title: __('Find "{0}" in {1}', [query, getDoctypeLabel(doctype)]),
    translate: false,
    icon: 'list',
    pinned: true,
    keys: ['Shift', '↵'],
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
  return (
    Object.hasOwn(CREATE_VALUES, doctype) &&
    Boolean(getDoctypeRow(rows, doctype)?.can_create)
  )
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
  const others = Object.keys(CREATE_VALUES).filter(
    (other) => other !== doctype && canCreateFromText(other, rows),
  )
  return {
    ...createRow(query, doctype, create),
    group: 'Create',
    rank: CREATE_RANK,
    keys: others.length ? ['Tab'] : undefined,
    tab: others.length
      ? {
          label: __('Other types'),
          drill: true,
          run: () =>
            openChildren({
              title: __('New "{0}"', [query]),
              children: async () =>
                others.map((other) => createRow(query, other, create)),
            }),
        }
      : undefined,
  }
}

function createRow(text, doctype, create) {
  return {
    id: `create-text-${doctype}`,
    title: __('New {0} "{1}"', [
      getDoctypeNoun(doctype).toLocaleLowerCase(),
      text,
    ]),
    translate: false,
    icon: 'plus',
    aliases: [doctype],
    perform: () => create(doctype, getCreateValues(doctype, text)),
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
