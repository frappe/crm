/**
 * Moves on a part's sections, as the Customize dialog makes them. A section is
 * `{ name, label, tab, collapsed, columns: [{ name, label, fields: [fieldname] }] }`;
 * an Inbox Panel's built-in block is `{ name, label, block: true, hidden, columns: [] }`
 * and takes no field. Each function changes the sections in place.
 */

export const MAX_COLUMNS = 3

/** Gives each built-in block no columns and the panel's one tab (''), so every move over sections works on it. */
export function shapeBlocks(sections) {
  for (const section of sections)
    if (section.block) Object.assign(section, { columns: [], tab: '' })
  return sections
}

/** Where a field is: its section's and column's index, and its row in that column. */
export function findField(sections, fieldname) {
  for (const [sectionIndex, section] of sections.entries()) {
    for (const [columnIndex, column] of section.columns.entries()) {
      const row = column.fields.indexOf(fieldname)
      if (row !== -1) return { sectionIndex, columnIndex, row }
    }
  }
  return null
}

export function placedFieldnames(sections) {
  return sections.flatMap((section) =>
    section.columns.flatMap((column) => column.fields),
  )
}

/**
 * Whether a field can step `up`, `down`, `left` or `right`. Up and down go on
 * into the section above or below; left and right stay in the section.
 */
export function canStepField(sections, fieldname, direction) {
  const place = findField(sections, fieldname)
  if (!place) return false
  const { sectionIndex, columnIndex, row } = place
  const columns = sections[sectionIndex].columns
  if (direction === 'up')
    return row > 0 || Boolean(getFieldSection(sections, sectionIndex, -1))
  if (direction === 'down')
    return (
      row < columns[columnIndex].fields.length - 1 ||
      Boolean(getFieldSection(sections, sectionIndex, 1))
    )
  if (direction === 'left') return columnIndex > 0
  return columnIndex < columns.length - 1
}

/**
 * Moves a field one step. Up at the top of a column lands at the bottom of the
 * same column in the section above, down at the bottom at the top of it in the
 * section below; a section with fewer columns takes it in its last one.
 */
export function stepField(sections, fieldname, direction) {
  if (!canStepField(sections, fieldname, direction)) return
  const { sectionIndex, columnIndex, row } = findField(sections, fieldname)
  const from = sections[sectionIndex].columns[columnIndex].fields
  const by = direction === 'up' || direction === 'left' ? -1 : 1
  from.splice(row, 1)
  if (direction === 'left' || direction === 'right') {
    const beside = sections[sectionIndex].columns[columnIndex + by].fields
    beside.splice(Math.min(row, beside.length), 0, fieldname)
  } else if (direction === 'up' ? row > 0 : row < from.length) {
    from.splice(row + by, 0, fieldname)
  } else {
    const next = getFieldSection(sections, sectionIndex, by).columns
    const into = next[Math.min(columnIndex, next.length - 1)].fields
    if (direction === 'up') into.push(fieldname)
    else into.unshift(fieldname)
  }
}

/** The nearest section with columns above (`by` -1) or below (`by` 1) the one at `sectionIndex`: blocks are passed over. */
export function getFieldSection(sections, sectionIndex, by) {
  for (let index = sectionIndex + by; sections[index]; index += by)
    if (sections[index].columns.length) return sections[index]
  return null
}

/** Adds a field to the shortest column of a section (the first one by default). */
export function addField(sections, fieldname, sectionIndex = 0) {
  const section = sections[sectionIndex]
  if (!section?.columns.length) return
  const shortest = section.columns.reduce((short, next) =>
    next.fields.length < short.fields.length ? next : short,
  )
  shortest.fields.push(fieldname)
}

/** The column the end of a section is in: its last, or its first while every column is empty. */
export function getEndColumn(section) {
  const isEmpty = section.columns.every((column) => !column.fields.length)
  return isEmpty ? 0 : section.columns.length - 1
}

/** Puts a field at the end of a section (getEndColumn), where a click from the panel lands it. */
export function appendField(sections, fieldname, sectionIndex = 0) {
  const section = sections[sectionIndex]
  if (section?.columns.length)
    section.columns[getEndColumn(section)].fields.push(fieldname)
}

export function removeField(sections, fieldname) {
  const place = findField(sections, fieldname)
  if (!place) return
  const { sectionIndex, columnIndex, row } = place
  sections[sectionIndex].columns[columnIndex].fields.splice(row, 1)
}

/** Puts `next` where `fieldname` sits, in every column that places it. */
export function renameField(sections, fieldname, next) {
  for (const column of sections.flatMap((section) => section.columns))
    column.fields = column.fields.map((name) =>
      name === fieldname ? next : name,
    )
}

export function moveFieldToSection(sections, fieldname, sectionIndex) {
  removeField(sections, fieldname)
  addField(sections, fieldname, sectionIndex)
}

/** Sets a section's column count: its fields are dealt out again, row by row, and column labels go. */
export function setColumnCount(section, count) {
  const fields = section.columns.flatMap((column) => column.fields)
  const names = section.columns.map((column) => column.name)
  section.columns = Array.from({ length: count }, (_, index) =>
    newColumn(names[index]),
  )
  fields.forEach((fieldname, index) =>
    section.columns[index % count].fields.push(fieldname),
  )
}

export function addColumn(section) {
  if (section.columns.length >= MAX_COLUMNS) return false
  section.columns.push(newColumn())
  return true
}

/** Moves a column, with its fields and label, `by` places; returns where it is. */
export function moveColumn(section, index, by) {
  const to = index + by
  if (to < 0 || to >= section.columns.length) return index
  section.columns.splice(to, 0, section.columns.splice(index, 1)[0])
  return to
}

/** Removes a column: its fields go to the column before it, or to the next one for the first. */
export function removeColumn(section, index) {
  if (section.columns.length < 2) return false
  const [gone] = section.columns.splice(index, 1)
  section.columns[Math.max(index - 1, 0)].fields.push(...gone.fields)
  return true
}

/**
 * Adds a section after `afterIndex` (at the end without one), on `tab` or else
 * the same tab as the section before it; returns its index.
 */
export function addSection(sections, afterIndex, { label, columns = 1, tab }) {
  const index = afterIndex ?? sections.length - 1
  tab ??= sections[index]?.tab ?? sections[0]?.tab ?? ''
  sections.splice(index + 1, 0, newSection({ label, columns, tab }))
  return index + 1
}

export function newSection({ label, columns = 1, tab = '' }) {
  return {
    name: uniqueName('section'),
    label,
    tab,
    collapsed: false,
    columns: Array.from({ length: columns }, () => newColumn()),
  }
}

/** Removes a section; returns its fieldnames, which go back to Fields to add. */
export function removeSection(sections, index) {
  const [gone] = sections.splice(index, 1)
  return gone ? gone.columns.flatMap((column) => column.fields) : []
}

export function newColumn(name) {
  return { name: name || uniqueName('column'), label: '', fields: [] }
}

function uniqueName(prefix) {
  return `${prefix}_${Math.random().toString(36).slice(2, 6)}`
}
