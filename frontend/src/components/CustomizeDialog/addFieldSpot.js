import { findField, getEndColumn } from './layoutMoves'

/**
 * Where "Add field" lands a field, as `{ section, column, row }` (a section of
 * `sections`, a column index, a row in that column). `from` is what opened
 * the picker: `{ fieldname }` lands just below that field, `{ section,
 * column }` at the end of that column, `{ section }` (its button or its menu)
 * at its end (getEndColumn). Null when `from` is no longer there.
 */
export function getAddFieldSpot(sections, from) {
  if (from.fieldname) {
    const place = findField(sections, from.fieldname)
    if (!place) return null
    return {
      section: sections[place.sectionIndex],
      column: place.columnIndex,
      row: place.row + 1,
    }
  }
  const section = sections.find((one) => one.name === from.section)
  if (!section) return null
  const column = Math.min(
    from.column ?? getEndColumn(section),
    section.columns.length - 1,
  )
  return getColumnEndSpot(section, column)
}

/** The spot at the end of `section`'s column `column`, by default the section's end (getEndColumn). */
export function getColumnEndSpot(section, column = getEndColumn(section)) {
  return { section, column, row: section.columns[column].fields.length }
}

/** Puts a field at a spot `getAddFieldSpot` gave. */
export function insertFieldAt(spot, fieldname) {
  spot.section.columns[spot.column].fields.splice(spot.row, 0, fieldname)
}
