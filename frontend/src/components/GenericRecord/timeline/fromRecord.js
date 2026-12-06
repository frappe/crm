/**
 * Puts the rows of another record in a feed (rows with `from_record`, such
 * as a converted lead's rows on its deal) in one block, with a `from` band
 * over its first row. Returns the rows to draw and the bands by row key.
 * The block keeps its place at the first such row, and takes the later ones
 * too, in time order. The record's own "created" row, looked up in `allRows`
 * (the record's whole feed, for a tab of one type), becomes a `converted`
 * row of the feed's `doctype` right after the block. The other record's
 * "created" log becomes a `record_created` row ("created this lead").
 */
export function getFromRecordBands(rows, allRows = rows, doctype = '') {
  const start = rows.findIndex(isFromRecord)
  if (start === -1) return { rows, bands: {} }

  const record = rows[start].from_record
  const created = allRows.find(isCreatedRow)
  const block = rows.filter(isFromRecord).map(asRecordCreated)
  const isOwn = (row) => !isFromRecord(row) && row.key !== created?.key
  const before = rows.slice(0, start).filter(isOwn)
  const after = rows.slice(start).filter(isOwn)
  const converted = created
    ? [{ ...created, type: 'converted', data: { record, doctype } }]
    : []
  return {
    rows: [...before, ...block, ...converted, ...after],
    bands: { [block[0].key]: { kind: 'from', record } },
  }
}

function asRecordCreated(row) {
  if (row.type !== 'log' || row.data?.subtype !== 'created') return row
  return { ...row, type: 'record_created', data: { record: row.from_record } }
}

function isFromRecord(row) {
  return Boolean(row.from_record)
}

function isCreatedRow(row) {
  return (
    !isFromRecord(row) && row.type === 'log' && row.data?.subtype === 'created'
  )
}
