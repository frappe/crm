import { copyToClipboard } from '@/utils'
import {
  canFilterBy,
  getCellText,
  isFieldRequired,
} from '@/utils/editableCells'
import { getCell } from '@/utils/genericList'
import { getCellOptions, getSelectionCellOptions } from '@/utils/rowContextMenu'

/**
 * The right-clicked cell's options in an editable generic list. Edit, Paste
 * and Clear act through the List itself, on the cell it selected at the
 * right-click, so they save, show errors and undo as the keys do.
 *
 * `canEditCell` and `isCellRequired` decide a cell as the record page would.
 * `getCrmColumn(column)` is CRM's column of a List column; `getCellDisplay()`
 * gives the cells' options (titles, meta, formatters); `canBulkEdit` says the user may edit
 * the selection; `bulk` has `edit(names, fieldname)` and `clear(names, fieldname)`.
 */
export function useListCellMenu({
  getCrmColumn,
  getCellDisplay,
  canEditCell,
  isCellRequired,
  canBulkEdit,
  bulk,
  filter,
}) {
  /** The cell group of a right-click on `{row, column, element}`; `names` are a multi-selection's. */
  function getOptions({ row, column, element }, names = []) {
    const fieldLabel = column.label
    if (names.length > 1) {
      return getSelectionCellOptions({
        count: names.length,
        fieldLabel,
        isEditable: Boolean(column.editable) && canBulkEdit(),
        isRequired: isFieldRequired(column.field),
        setAll: () => bulk.edit(names, column.fieldname),
        clearAll: () => bulk.clear(names, column.fieldname),
      })
    }
    const value = row[column.fieldname]
    const crmColumn = getCrmColumn(column)
    return getCellOptions({
      fieldLabel,
      filterText: canFilterBy(crmColumn) ? shownText(crmColumn, row) : '',
      isEditable: Boolean(column.editable) && canEditCell(row, column),
      isRequired: isCellRequired(row, column),
      edit: () =>
        afterMenuCloses(element, () => element.dispatchEvent(key('Enter'))),
      copy: () => copyToClipboard(getCellText(value)),
      paste: () => pasteInto(element),
      clear: () =>
        afterMenuCloses(element, () => element.dispatchEvent(key('Delete'))),
      filter: () => filter({ fieldname: crmColumn.key, value }),
    })
  }

  // the text the cell shows: a Link's title, a formatted date or amount
  function shownText(crmColumn, row) {
    const value = row[crmColumn.key]
    if (value == null || value === '') return ''
    const { label } = getCell(crmColumn, row, getCellDisplay())
    return String(label || value)
  }

  return { getOptions }
}

// the menu's focus scope hands focus back to the cell as it closes; the List's
// editor takes it after that
const RESTORE_WAIT_MS = 300

function afterMenuCloses(element, run) {
  let done = false
  const go = () => {
    if (done) return
    done = true
    run()
  }
  element.addEventListener('focus', () => setTimeout(go), { once: true })
  setTimeout(go, RESTORE_WAIT_MS)
}

async function pasteInto(element) {
  const text = await navigator.clipboard.readText().catch(() => '')
  if (!text) return
  const clipboardData = new DataTransfer()
  clipboardData.setData('text/plain', text)
  element.dispatchEvent(
    new ClipboardEvent('paste', { clipboardData, bubbles: true }),
  )
}

function key(name) {
  return new KeyboardEvent('keydown', {
    key: name,
    bubbles: true,
    cancelable: true,
  })
}
