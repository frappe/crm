/**
 * The bands that mark rows of another record in a feed, such as a converted
 * lead's rows on its deal (rows with `from_record`). Returns the rows to draw
 * and the band above a row, by the row's key:
 * - `from`: above the first run of another record's rows.
 * - `converted`: above the record's first own row after that run. It stands
 *   for the record's own "created" row, looked up in `allRows` (the record's
 *   whole feed, for a tab of one type), which leaves the feed.
 * - `tag`: above each later run.
 */
export function getFromRecordBands(rows, allRows = rows) {
  if (!rows.some(isFromRecord)) return { rows, bands: {} }

  const created = allRows.find(isCreatedRow)
  const shown = rows.filter((row) => row.key !== created?.key)
  const bands = getRunBands(shown)
  const start = shown.findIndex(isFromRecord)
  const anchor = shown.slice(start).find((row) => !isFromRecord(row))
  // with no own row after the run, the created row stays as it is
  if (!created || !anchor) return { rows, bands: getRunBands(rows) }

  const record = shown[start].from_record
  bands[anchor.key] = { kind: 'converted', record, created }
  return { rows: shown, bands }
}

function getRunBands(rows) {
  const bands = {}
  let seenRun = false
  rows.forEach((row, index) => {
    if (!isFromRecord(row) || isSameRecord(row, rows[index - 1])) return
    bands[row.key] = { kind: seenRun ? 'tag' : 'from', record: row.from_record }
    seenRun = true
  })
  return bands
}

function isFromRecord(row) {
  return Boolean(row.from_record)
}

function isSameRecord(row, other) {
  const [a, b] = [row.from_record, other?.from_record]
  return Boolean(b) && a.doctype === b.doctype && a.name === b.name
}

function isCreatedRow(row) {
  return (
    !isFromRecord(row) && row.type === 'log' && row.data?.subtype === 'created'
  )
}
