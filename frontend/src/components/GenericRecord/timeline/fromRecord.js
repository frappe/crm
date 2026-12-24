/**
 * Puts the rows of another record in a feed (rows with `from_record`, such
 * as a converted lead's rows on its deal) in one block, and returns the rows
 * to draw. The block keeps its place at the first such row, and takes the
 * later ones too, in time order. Its "created" log becomes a
 * `record_created` row ("created lead <title>"). The feed's own "created"
 * row, looked up in `allRows` (the record's whole feed, for a tab of one
 * type), becomes a `converted` row right after the block. Both carry
 * `{ record, of }`: the other record and the feed's own `{ doctype, name }`.
 */
export function getFromRecordRows(rows, allRows = rows, of = {}) {
  const start = rows.findIndex(isFromRecord)
  if (start === -1) return rows

  const record = rows[start].from_record
  const created = allRows.find(isCreatedRow)
  const asEvent = (row, type) => ({ ...row, type, data: { record, of } })
  const block = rows
    .filter(isFromRecord)
    .map((row) => (isCreatedLog(row) ? asEvent(row, 'record_created') : row))
  const isOwn = (row) => !isFromRecord(row) && row.key !== created?.key
  const converted = created ? [asEvent(created, 'converted')] : []
  return [
    ...rows.slice(0, start).filter(isOwn),
    ...block,
    ...converted,
    ...rows.slice(start).filter(isOwn),
  ]
}

function isFromRecord(row) {
  return Boolean(row.from_record)
}

function isCreatedLog(row) {
  return row.type === 'log' && row.data?.subtype === 'created'
}

function isCreatedRow(row) {
  return !isFromRecord(row) && isCreatedLog(row)
}
