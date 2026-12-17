// The Cards view's card: what a doctype's cards.js says it shows, with the
// defaults, as GenericCardsView draws it.
import { standardPageItem } from '@/pageFiles/standardPage'
import {
  BODY_LINES,
  MAX_FOOTER_FIELDS,
  isBodyLines,
} from '@/pageScripts/cardRules'
import { getLinkTitle, getPlainLines, getTitleKey } from '@/utils/genericList'
import { formatCell, getColumnOverride } from '@/utils/pageExtensions'

/** The page sizes a Cards view offers: a card's body is a long field. */
export const CARDS_PAGE_SIZES = [20, 50, 100]
const HTML_TYPES = ['Text Editor', 'HTML Editor']

/**
 * A cards.js's keys (its page context) with their defaults: `title` the
 * doctype's title field, else the name; `bodyLines` 3; at most 2 `footer`
 * fields. `subtitle` and `body` stay null when cards.js leaves them out.
 */
export function getCardLayout(script = {}, meta = null) {
  return {
    title: script.title || getTitleKey(meta),
    subtitle: script.subtitle || null,
    body: script.body || null,
    bodyLines: isBodyLines(script.bodyLines)
      ? script.bodyLines
      : BODY_LINES.default,
    footer: (script.footer || []).slice(0, MAX_FOOTER_FIELDS),
  }
}

/** The fields a card's row loads: the layout's, and a Dynamic Link subtitle's doctype field. */
export function getCardFields(layout, meta = null) {
  const subtitle = getField(meta, layout.subtitle)
  const doctypeField =
    subtitle?.fieldtype === 'Dynamic Link' ? subtitle.options : null
  const names = [
    layout.title,
    layout.subtitle,
    doctypeField,
    layout.body,
    ...layout.footer,
  ]
  return [...new Set(names.filter((name) => name && name !== 'name'))]
}

/** A card's title: the title field as cards.js formats it, else the record's name. */
export function getCardTitle(row, layout, scriptColumns = []) {
  const text = getFormattedText(row, layout.title, scriptColumns)
  return String(text ?? row[layout.title] ?? '') || row.name
}

/**
 * The line under the title, or null when its field is empty. A Link or
 * Dynamic Link is `{ label, doctype, name }`: the linked record's title (from
 * the list's `linkTitles`), its doctype and name; another field is `{ label }`.
 */
export function getCardSubtitle(row, layout, options = {}) {
  const { meta = null, linkTitles = {}, scriptColumns = [] } = options
  const fieldname = layout.subtitle
  const value = fieldname ? row[fieldname] : null
  if (value == null || value === '') return null
  const formatted = getFormattedText(row, fieldname, scriptColumns)
  const doctype = getLinkDoctype(getField(meta, fieldname), row)
  if (!doctype) return { label: String(formatted ?? value) }
  return {
    label: String(formatted ?? getLinkTitle(doctype, value, linkTitles)),
    doctype,
    name: value,
  }
}

/** A card's body as plain lines; '' when empty. */
export function getCardBody(row, layout, meta = null) {
  const value = layout.body ? row[layout.body] : null
  if (!value) return ''
  const field = getField(meta, layout.body)
  return HTML_TYPES.includes(field?.fieldtype)
    ? getPlainLines(value)
    : String(value).trim()
}

/**
 * A card's ⋯ and right-click menu: Open, Open full page (a record that opens
 * in a dialog), Open standard page (where an app's page replaces the record
 * page) and Copy link, then the list script's row actions, then Delete.
 */
export function getCardMenu({
  open,
  openFullPage = null,
  openStandard = null,
  copyLink,
  rowOptions = [],
  remove = null,
}) {
  const option = (label, icon, onClick) => ({ label: __(label), icon, onClick })
  const groups = [
    [
      option('Open', 'lucide-arrow-up-right', open),
      openFullPage &&
        option('Open full page', 'lucide-maximize-2', openFullPage),
      standardPageItem(openStandard),
      option('Copy link', 'lucide-link', copyLink),
    ],
    rowOptions,
    [remove && { ...option('Delete', 'lucide-trash-2', remove), theme: 'red' }],
  ]
  return groups
    .map((options) => ({
      group: '',
      hideLabel: true,
      options: options.filter(Boolean),
    }))
    .filter((group) => group.options.length)
}

function getFormattedText(row, fieldname, scriptColumns) {
  const column = getColumnOverride(scriptColumns, fieldname)
  return column?.format ? formatCell(column, row) : undefined
}

function getField(meta, fieldname) {
  return (
    (fieldname && meta?.fields?.find((f) => f.fieldname === fieldname)) || null
  )
}

// the doctype a Link or Dynamic Link value points to
function getLinkDoctype(field, row) {
  if (field?.fieldtype === 'Link') return field.options || null
  if (field?.fieldtype === 'Dynamic Link') return row[field.options] || null
  return null
}
