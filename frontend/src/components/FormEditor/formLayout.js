/*
 * A web form's layout: sections of columns of field keys, read from and
 * written to the flat `fields` rows `crm.api.settings` stores, where Section
 * Break and Column Break rows split the fields. A section is
 * { key, label, marker, columns: [{ marker, keys }] }: `marker` is the saved
 * break row, kept so its fieldname survives a save. The first column never has one.
 * The moves change the sections in place, as vuedraggable does.
 */

export const BREAK_TYPES = ['Section Break', 'Column Break']

let lastKey = 0

/* A break row; its fieldname must not be a field of the doctype. */
export function makeMarker(fieldtype) {
  const prefix =
    fieldtype === 'Section Break' ? 'section_break_' : 'column_break_'
  return {
    fieldname: prefix + Math.random().toString(36).slice(2, 8),
    label: '',
    fieldtype,
    options: '',
    reqd: 0,
  }
}

export function newSection(marker = null) {
  return {
    key: `section-${++lastKey}`,
    label: marker?.label || '',
    marker,
    columns: [{ marker: null, keys: [] }],
  }
}

/* Fields before the first Section Break go in an untitled first section. */
export function sectionsFromFields(
  fields = [],
  keyOf = (row) => row.fieldname,
) {
  const sections = []
  const current = () => sections.at(-1) ?? addTo(sections, newSection())
  for (const row of fields) {
    if (row.fieldtype === 'Section Break') {
      sections.push(newSection(row))
    } else if (row.fieldtype === 'Column Break') {
      current().columns.push({ marker: row, keys: [] })
    } else {
      current().columns.at(-1).keys.push(keyOf(row))
    }
  }
  if (!sections.length) sections.push(newSection())
  return sections
}

/*
 * The flat rows for save_form; `getRow(key)` gives a field's row. An untitled
 * first section with no saved break needs no Section Break row. Sections and
 * columns that need a break row and have none get a new marker here.
 */
export function fieldsFromSections(sections, getRow) {
  const rows = []
  sections.forEach((section, index) => {
    if (index > 0 || section.label || section.marker) {
      section.marker ??= makeMarker('Section Break')
      rows.push({ ...section.marker, label: section.label })
    }
    section.columns.forEach((column, columnIndex) => {
      if (columnIndex > 0) {
        column.marker ??= makeMarker('Column Break')
        rows.push(column.marker)
      }
      rows.push(...column.keys.map(getRow))
    })
  })
  return rows
}

/* Every key on the form, section by section, column by column. */
export function getKeys(sections) {
  return sections.flatMap((section) =>
    section.columns.flatMap((column) => column.keys),
  )
}

export function findField(sections, key) {
  for (const [sectionIndex, section] of sections.entries()) {
    for (const [columnIndex, column] of section.columns.entries()) {
      const index = column.keys.indexOf(key)
      if (index >= 0)
        return { section: sectionIndex, column: columnIndex, index }
    }
  }
  return null
}

/* Puts `key` at `index` of a column (its end when left out), from wherever it was. */
export function moveField(sections, key, { section, column = 0, index }) {
  const keys = sections[section]?.columns[column]?.keys
  if (!keys) return
  const from = findField(sections, key)
  if (from) {
    sections[from.section].columns[from.column].keys.splice(from.index, 1)
  }
  const at = index ?? keys.length
  keys.splice(Math.min(Math.max(at, 0), keys.length), 0, key)
}

export function removeField(sections, key) {
  const from = findField(sections, key)
  if (from)
    sections[from.section].columns[from.column].keys.splice(from.index, 1)
}

/* Going down moves the dropped columns' fields to the end of the last kept one. */
export function setColumns(section, count) {
  const { columns } = section
  while (columns.length < count) {
    columns.push({ marker: makeMarker('Column Break'), keys: [] })
  }
  if (columns.length <= count) return
  const dropped = columns.splice(count)
  columns.at(-1).keys.push(...dropped.flatMap((column) => column.keys))
}

export function addSection(sections, at = sections.length) {
  const section = newSection(makeMarker('Section Break'))
  sections.splice(at, 0, section)
  return section
}

/* Its fields go to the end of the section above, or to the start of the next for the first. */
export function removeSection(sections, index) {
  if (sections.length < 2 || !sections[index]) return
  const [section] = sections.splice(index, 1)
  const keys = getKeys([section])
  if (index > 0) sections[index - 1].columns.at(-1).keys.push(...keys)
  else sections[0].columns[0].keys.unshift(...keys)
}

export function moveSection(sections, index, by) {
  const to = index + by
  if (!sections[index] || !sections[to]) return
  sections.splice(to, 0, sections.splice(index, 1)[0])
}

function addTo(list, item) {
  list.push(item)
  return item
}
