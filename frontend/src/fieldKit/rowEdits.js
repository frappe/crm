import { watch } from 'vue'
import { isSameValue } from './adapter'

/**
 * The child rows of a record as the kit edits them. A grid cell and the row
 * dialog write each keystroke into the row, so the values a row had at its last
 * commit are kept here: a commit puts the old value back for `onChange` to see
 * the change. Rows are found by the kit's address, and a removed row is still
 * found until the rows are read again.
 */
export function useRowEdits(document) {
  // a reloaded record brings new row objects, so it starts with no edits
  const committed = new WeakMap()
  let byAddress = new Map()

  watch(() => tableRows(document.doc), learn, { immediate: true })

  function learn(rows) {
    const known = new Map()
    for (const [parentfield, row] of rows) {
      known.set(addressOf(parentfield, row), row)
      if (!committed.has(row)) remember(row)
    }
    byAddress = known
  }

  /** The row at the kit's address: in the record, else as the rows last were. */
  function find({ parentfield, key }) {
    const rows = document.doc?.[parentfield] || []
    const row = rows.find((r) => rowAddressKey(r) === key)
    return row || byAddress.get(`${parentfield} ${key}`)
  }

  /** Puts the committed value back; false when the commit changed nothing. */
  function take(row, fieldname, value) {
    const old = committed.get(row)?.[fieldname] ?? null
    if (isSameValue(old, value)) {
      row[fieldname] = value
      return false
    }
    row[fieldname] = old
    return true
  }

  /** What the row holds now is its committed state. */
  function remember(row) {
    committed.set(row, { ...row })
  }

  /** After a record field's commit: its scripts may have changed any row. */
  function rememberAll() {
    for (const [, row] of tableRows(document.doc)) remember(row)
  }

  return { find, take, remember, rememberAll }
}

/** The kit's address key for a row (`rowIdentity.ts`): its name, else the id the kit gave it. */
export function rowAddressKey(row) {
  if (row?.name) return `name:${row.name}`
  return row?.__row_id ? `new:${row.__row_id}` : undefined
}

function addressOf(parentfield, row) {
  return `${parentfield} ${rowAddressKey(row)}`
}

// every child row of the record, with its table's fieldname
function tableRows(doc) {
  const rows = []
  for (const [fieldname, value] of Object.entries(doc || {})) {
    if (!Array.isArray(value)) continue
    for (const row of value) {
      if (row && typeof row === 'object' && !Array.isArray(row))
        rows.push([fieldname, row])
    }
  }
  return rows
}
