// The Customize sidebar dialog's rows, modelled on desk v2's navigation editor.
// Pure: every edit returns the next list or a refusal string, and nothing throws.
// The draft is flat and keeps the order the sidebar draws: main list items first,
// then each section followed by its items. An item names its section in `parent_key`;
// the server's shape (a section, then its rows with `child: 1`) is read by `fromLayer`
// and written by `toPayload`.

import { isSafeUrl } from '@/utils/navigation'

const MARKERS = ['no_access', 'parent_key']
const INHERITED_FIELDS = ['label', 'icon', 'collapsible', 'keep_closed']
const NEW_KEY = 'new:'

/** A row this layer added; only these can be deleted, or point at another DocType. */
export function isOwn(row) {
  return Boolean(row?.added)
}

export function isSection(row) {
  return row?.type === 'Section Break' || row?.type === 'View Section'
}

/** A section a layer added; only these hold items. Public and Pinned Views fill themselves. */
export function isCustomSection(row) {
  return row?.type === 'Section Break'
}

/** A draft-only key for a row not saved yet (`added: 1`); the server gives the real one. */
export function newKey() {
  const bytes = crypto.getRandomValues(new Uint8Array(6))
  return (
    NEW_KEY + Array.from(bytes, (byte) => (byte % 36).toString(36)).join('')
  )
}

export function find(rows, key) {
  return rows.find((row) => row.key === key)
}

/** The server's flat list as a draft: each `child` row names the section above it. */
export function fromLayer(items) {
  let section = null
  const rows = items.map((item) => {
    if (isSection(item)) section = item
    const inSection = item.child && isCustomSection(section)
    return { ...item, parent_key: inSection ? section.key : null }
  })
  return ordered(rows)
}

/** The draft as the save sends it: markers dropped, `child` from the section, new rows keyless. */
export function toPayload(rows) {
  return ordered(rows).map((row) => {
    const payload = { ...unmarked(row), child: row.parent_key ? 1 : 0 }
    if (row.key.startsWith(NEW_KEY)) delete payload.key
    return payload
  })
}

/** Main list items first, then each section followed by its items. */
export function ordered(rows) {
  const sections = rows.filter(isSection)
  const main = rows.filter((row) => !isSection(row) && !row.parent_key)
  return [
    ...main,
    ...sections.flatMap((section) => [
      section,
      ...rows.filter((row) => row.parent_key === section.key),
    ]),
  ]
}

/** Whether the outline lists the row: hidden rows and the rows of a hidden section only with Show hidden. */
export function isListed(rows, row, showHidden) {
  if (showHidden) return true
  return !row.hidden && !find(rows, row.parent_key)?.hidden
}

/**
 * An inherited row takes only its label, icon and section flags. A cleared icon takes
 * the one below; a blank label stays blank, and the save keeps the label below.
 */
export function update(rows, key, fields, below = []) {
  const row = find(rows, key)
  if (!row) return __('This row no longer exists.')
  const own = isOwn(row)
  const allowed = own
    ? { ...fields }
    : Object.fromEntries(
        INHERITED_FIELDS.filter((field) => field in fields).map((field) => [
          field,
          fields[field],
        ]),
      )
  if (!own && 'icon' in allowed && !allowed.icon) {
    allowed.icon = find(below, key)?.icon ?? null
  }
  if ('collapsible' in allowed && !allowed.collapsible) allowed.keep_closed = 0
  return replace(rows, key, (current) => ({ ...current, ...allowed }))
}

/** Hide or show a row; Show also works on a row the site hid. */
export function toggleHidden(rows, key) {
  if (!find(rows, key)) return __('This row no longer exists.')
  return replace(rows, key, (row) => ({ ...row, hidden: row.hidden ? 0 : 1 }))
}

/** Put an item in a section a layer added, or in the main list with a blank parent. It lands last. */
export function nest(rows, key, parentKey) {
  const row = find(rows, key)
  if (!row) return __('This row no longer exists.')
  if (isSection(row)) return __('A section stays in the main list.')
  const refusal = parentRefusal(rows, parentKey)
  if (refusal) return refusal
  if ((row.parent_key || null) === (parentKey || null)) return rows
  const moved = { ...row, parent_key: parentKey || null }
  return ordered([...rows.filter((entry) => entry.key !== key), moved])
}

/** Swap a row with the next sibling the outline shows, in the same section and of the same kind. */
export function moveBy(rows, key, by, isShown = () => true) {
  const row = find(rows, key)
  if (!row) return rows
  const group = rows.filter((entry) => isSibling(entry, row))
  let to = group.indexOf(row) + by
  while (to >= 0 && to < group.length && !isShown(group[to])) to += by
  if (to < 0 || to >= group.length) return rows

  const rest = rows.filter((entry) => entry !== row)
  const at = rest.indexOf(group[to]) + (by > 0 ? 1 : 0)
  return ordered([...rest.slice(0, at), row, ...rest.slice(at)])
}

/**
 * A drop on an item puts the dragged item before it, in its section. A drop on a
 * section a layer added puts an item in it, last. A dragged section lands before
 * the section it is dropped on, or before the section of the item it is dropped on.
 */
export function drop(rows, key, onKey) {
  const dragged = find(rows, key)
  const target = find(rows, onKey)
  if (!dragged || !target || dragged === target) return rows

  if (isSection(dragged)) {
    const anchor = isSection(target) ? target : find(rows, target.parent_key)
    if (!anchor) return __('Sections sit below the main list.')
    if (anchor === dragged) return rows
    return placeBefore(rows, dragged, anchor)
  }
  if (isSection(target)) return nest(rows, key, target.key)
  return placeBefore(
    rows,
    { ...dragged, parent_key: target.parent_key },
    target,
  )
}

/** Add a row this layer owns: an item last in its section or the main list, a section before Public Views. */
export function add(rows, row, parentKey = null) {
  if (isSection(row)) {
    const at = rows.findIndex((entry) => entry.type === 'View Section')
    const index = at < 0 ? rows.length : at
    return [...rows.slice(0, index), row, ...rows.slice(index)]
  }
  const refusal = parentRefusal(rows, parentKey)
  if (refusal) return refusal
  return ordered([...rows, { ...row, parent_key: parentKey || null }])
}

/** Delete a row this layer added; a deleted section's items go back to the main list. */
export function remove(rows, key) {
  const row = find(rows, key)
  if (!row) return __('This row no longer exists.')
  if (!isOwn(row)) {
    return __('Only a row you added can be deleted. Hide it instead.')
  }
  return ordered(
    rows
      .filter((entry) => entry.key !== key)
      .map((entry) =>
        entry.parent_key === key ? { ...entry, parent_key: null } : entry,
      ),
  )
}

/** Why a section cannot take `label`: blank, or another section has it (Frappe would merge the two). */
export function sectionLabelRefusal(rows, label, exceptKey) {
  const name = (label || '').trim().toLowerCase()
  if (!name) return __('Give the section a label.')
  const present = rows.find(
    (row) =>
      row.key !== exceptKey &&
      row.type === 'Section Break' &&
      (row.label || '').trim().toLowerCase() === name,
  )
  if (present) {
    return __('A section called {0} is already in the sidebar.', [
      present.label,
    ])
  }
}

/** Why the draft cannot be saved: a section it added has a blank or taken label, or a link it added cannot open. */
export function saveRefusal(rows) {
  for (const row of rows) {
    if (!isOwn(row)) continue
    let refusal = null
    if (row.type === 'Section Break') {
      refusal = sectionLabelRefusal(rows, row.label, row.key)
    } else if (isUrl(row)) {
      refusal = urlRefusal(rows, row.url, row.key)
    }
    if (refusal) return refusal
  }
}

/** Why a DocType cannot be added, or given to row `exceptKey`: a built-in page or another row opens it. */
export function doctypeRefusal(rows, doctype, builtInDoctypes, exceptKey) {
  if (builtInDoctypes[doctype]) {
    return __('{0} already opens {1}.', [__(builtInDoctypes[doctype]), doctype])
  }
  const present = rows.find(
    (row) =>
      row.key !== exceptKey &&
      row.link_type === 'DocType' &&
      row.link_to === doctype,
  )
  if (present) {
    return __('{0} is already in the sidebar, as {1}.', [
      doctype,
      present.label || doctype,
    ])
  }
  return null
}

/** The saved views a layer can add: Everyone takes public views, Just me also the user's own. */
export function addableViews(views, layer, user) {
  return (views || []).filter(
    (view) =>
      !view.is_standard &&
      (view.public || (layer === 'user' && view.user === user)),
  )
}

/** A row opening a saved view: Frappe's View item type over CRM View Settings. */
export function isView(row) {
  return row?.type === 'View'
}

/** Why a saved view cannot be added: a row already opens it. */
export function viewRefusal(rows, view) {
  const present = rows.find(
    (row) => isView(row) && row.link_to === String(view.name),
  )
  if (!present) return null
  if (!present.label || present.label === view.label) {
    return __('{0} is already in the sidebar.', [view.label])
  }
  return __('{0} is already in the sidebar, as {1}.', [
    view.label,
    present.label,
  ])
}

/** A row opening a web address or a path on this site: Frappe's URL item type. */
export function isUrl(row) {
  return row?.link_type === 'URL'
}

/** Why a link cannot open `url`, or be given to row `exceptKey`: blank, unsafe, or another row opens it. */
export function urlRefusal(rows, url, exceptKey) {
  if (!url?.trim()) return __('Enter the address the link opens.')
  if (!isSafeUrl(url)) {
    return __(
      'A link opens a web address (https://…) or a path on this site (/…).',
    )
  }
  const present = rows.find(
    (row) => row.key !== exceptKey && isUrl(row) && row.url === url,
  )
  if (present) {
    return __('{0} is already in the sidebar, as {1}.', [
      url,
      present.label || url,
    ])
  }
  return null
}

/** Whether rows differ from the opened copy; markers and key order do not count. */
export function isChanged(opened, rows) {
  return canonical(opened) !== canonical(rows)
}

function unmarked(row) {
  const copy = { ...row }
  for (const marker of MARKERS) delete copy[marker]
  return copy
}

function canonical(rows) {
  return JSON.stringify(
    rows.map((row) => {
      const plain = { ...row }
      delete plain.no_access
      return Object.keys(plain)
        .filter((field) => plain[field] !== undefined && plain[field] !== null)
        .sort()
        .map((field) => [field, plain[field]])
    }),
  )
}

function parentRefusal(rows, parentKey) {
  if (!parentKey) return null
  const parent = find(rows, parentKey)
  if (!parent) return __('That section no longer exists.')
  if (!isCustomSection(parent)) {
    return __(
      '{0} fills itself from saved views. Nothing can be added to it.',
      [__(parent.label)],
    )
  }
  return null
}

function isSibling(entry, row) {
  return (
    (entry.parent_key || null) === (row.parent_key || null) &&
    isSection(entry) === isSection(row)
  )
}

function placeBefore(rows, row, before) {
  const rest = rows.filter((entry) => entry.key !== row.key)
  const at = rest.findIndex((entry) => entry.key === before.key)
  if (at < 0) return rows
  return ordered([...rest.slice(0, at), row, ...rest.slice(at)])
}

function replace(rows, key, change) {
  return rows.map((row) => (row.key === key ? change(row) : row))
}
