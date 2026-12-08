import {
  getCachedRecord,
  hasFormScripts,
  loadRecord,
  saveRecordValues,
  updateCachedRecord,
} from '@/data/document'
import { askLostReason } from '@/composables/lostReason'
import { getCurrentRoles } from '@/data/recordLocks'
import { statusesStore } from '@/stores/statuses'
import { hasLostReason } from '@/utils/lostReason'
import {
  dependsOnRecord,
  isEditableOn,
  isRequiredOn,
} from '@/utils/editableCells'
import { isOverlayOpen, isTypingTarget } from '@/utils/genericListKeys'
import { getWorkflow } from '@/utils/recordPage'
import { useEventListener } from '@vueuse/core'
import { toast } from 'frappe-ui'

// the doctypes whose Lost statuses need a reason, with their statuses
const LOST_STATUSES = {
  'CRM Lead': () => statusesStore().leadStatuses,
  'CRM Deal': () => statusesStore().dealStatuses,
}

/**
 * A generic list's inline edits, decided and saved as the record page does.
 * `canEditCell` answers at once from the row, or the record when this tab
 * holds it. `saveCell` loads the record when the row cannot decide (a
 * depends-on rule, a workflow, form scripts), checks again, then saves through
 * crm.api.record.update_record with the value the cell showed as `original`,
 * so a field someone changed since is not overwritten.
 *
 * Saves the List starts in one go, such as a paste, are one batch: one toast
 * and one undo. Ctrl/⌘+Z undoes the last batch, for as long as this scope
 * lives. An undo sends the values its batch saved as `original`, so a field
 * someone changed since shows the conflict instead of being overwritten.
 *
 * `meta` is the doctype's meta (a ref); `getRow(name)` finds a shown row;
 * `refreshRow(name)` reads it again; `onSaved()` runs once per batch.
 */
export function useListCellSave({
  doctype,
  meta,
  getRow,
  refreshRow,
  onSaved,
}) {
  // batches of {name, fieldname, value (to put back), saved (what the batch wrote)}
  const undoStack = []
  let openBatch = null

  function canEditCell(row, column) {
    const record = getCachedRecord(doctype, row.name)
    return isEditableOn(column.field, {
      doc: record?.doc || row,
      overrides: record?.overrides,
      meta: meta.value,
    })
  }

  /** Whether clearing the cell would leave a required field empty. */
  function isCellRequired(row, column) {
    const record = getCachedRecord(doctype, row.name)
    return isRequiredOn(column.field, {
      doc: record?.doc || row,
      overrides: record?.overrides,
    })
  }

  function saveCell({ row, column, value, previous }) {
    const batch = openBatch || startBatch()
    const save = writeCell(row, column, value, previous, batch)
    // the List shows a failed save; the batch counts the saved and the skipped
    batch.saves.push(
      save.then(
        () => ({
          name: row.name,
          fieldname: column.fieldname,
          value: previous,
          saved: value,
        }),
        (error) => (error?.skipped ? { skipped: true } : null),
      ),
    )
    return save
  }

  async function writeCell(row, column, value, previous, batch) {
    const { field, fieldname } = column
    const record = await getRecord(row, field)
    const roles = getWorkflow(meta.value) ? await getCurrentRoles() : null
    if (!isEditableOn(field, { ...record, meta: meta.value, roles })) {
      throw new Error(__('{0} cannot be edited here', [__(field.label)]))
    }
    if (isBlank(value) && isRequiredOn(field, record)) {
      throw new Error(__('{0} is required', [__(field.label)]))
    }
    const reason = await getLostReason(fieldname, value, record.doc, batch)
    const modified = await save(
      row.name,
      { [fieldname]: value, ...reason },
      { [fieldname]: previous, ...pick(record.doc, Object.keys(reason)) },
    )
    row[fieldname] = value
    updateCachedRecord(doctype, row.name, { [fieldname]: value, modified })
    // a newer value of the cell is what stays; undo can no longer bring back an older one
    dropFromUndo(row.name, fieldname)
    refreshRow(row.name)
    return modified
  }

  // A Lost status needs its reason, asked as the record page asks it
  // (doctypes/salesRecord.js) and saved with the status; Cancel stops the save.
  // A paste never asks once per record: its Lost cells without a reason are skipped.
  async function getLostReason(fieldname, value, doc, batch) {
    const statuses = LOST_STATUSES[doctype]?.()
    if (fieldname !== 'status' || !statuses) return {}
    await statuses.list?.promise
    const status = statuses.data?.find((item) => item.name === value)
    if (status?.type !== 'Lost' || hasLostReason(doc)) return {}
    if (batch.saves.length > 1)
      throw skipped(__('A Lost status needs a reason'))
    const reason = await askLostReason(doctype)
    if (!reason) throw new Error(__('A Lost status needs a reason'))
    return reason
  }

  // the row decides a plain field; the record page's own rules need the record
  async function getRecord(row, field) {
    const needsRecord =
      dependsOnRecord(field) ||
      (field.fieldname === 'status' && Boolean(LOST_STATUSES[doctype])) ||
      Boolean(getWorkflow(meta.value)) ||
      (await hasFormScripts(doctype))
    if (needsRecord) return loadRecord(doctype, row.name)
    return getCachedRecord(doctype, row.name) || { doc: row, overrides: {} }
  }

  // a field changed since shows its new value again, so the next try saves on top of it
  async function save(name, values, original) {
    try {
      return await saveRecordValues(doctype, name, values, original)
    } catch (error) {
      if (error.exc_type !== 'TimestampMismatchError') throw error
      refreshRow(name)
      throw new Error(
        __('Someone changed this field since the list loaded. Try again.'),
        { cause: error },
      )
    }
  }

  function dropFromUndo(name, fieldname) {
    for (const batch of undoStack) {
      const index = batch.findIndex(
        (change) => change.name === name && change.fieldname === fieldname,
      )
      if (index >= 0) batch.splice(index, 1)
    }
    for (let i = undoStack.length - 1; i >= 0; i--) {
      if (!undoStack[i].length) undoStack.splice(i, 1)
    }
  }

  // saves started in one task (one edit, or every cell of a paste) are one batch
  function startBatch() {
    const batch = { saves: [] }
    openBatch = batch
    setTimeout(() => {
      openBatch = null
      settle(batch)
    })
    return batch
  }

  async function settle(batch) {
    const results = await Promise.all(batch.saves)
    const changes = results.filter((result) => result && !result.skipped)
    const skippedCount = results.filter((result) => result?.skipped).length
    if (changes.length) {
      undoStack.push(changes)
      onSaved?.()
    }
    if (batch.saves.length < 2 || !(changes.length || skippedCount)) return
    const updated =
      changes.length === 1
        ? __('Updated 1 cell')
        : __('Updated {0} cells', [changes.length])
    const message = skippedCount
      ? __('{0}, {1} skipped', [updated, skippedCount])
      : updated
    const action = changes.length
      ? { label: __('Undo'), onClick: () => undoFromToast(changes) }
      : undefined
    toast.success(message, { action })
  }

  // the toast's Undo works only while nothing came after its batch
  function undoFromToast(changes) {
    if (undoStack.at(-1) === changes) return undo()
    toast.info(__('Only the latest change can be undone'))
  }

  /** Puts back the values the last batch replaced. */
  async function undo() {
    const changes = undoStack.pop()
    if (!changes) return
    const results = await Promise.allSettled(
      groupByRecord(changes).map((change) => putBack(change)),
    )
    const failed = results.find((result) => result.status === 'rejected')
    if (failed) {
      const { reason } = failed
      toast.error(
        reason?.messages?.[0] || reason?.message || __('Could not undo'),
      )
    }
    onSaved?.()
  }

  async function putBack({ name, values, original }) {
    const modified = await save(name, values, original)
    const row = getRow(name)
    if (row) Object.assign(row, values)
    updateCachedRecord(doctype, name, { ...values, modified })
    refreshRow(name)
  }

  useEventListener(window, 'keydown', (event) => {
    if (!isUndoKey(event) || !undoStack.length) return
    if (isTypingTarget(event.target) || isOverlayOpen()) return
    event.preventDefault()
    undo()
  })

  return { canEditCell, isCellRequired, saveCell, undo }
}

function isUndoKey(event) {
  return (
    (event.metaKey || event.ctrlKey) &&
    !event.shiftKey &&
    !event.altKey &&
    event.key.toLowerCase() === 'z'
  )
}

// one save per record: the old values back, the batch's own values as `original`
function groupByRecord(changes) {
  const records = new Map()
  for (const { name, fieldname, value, saved } of changes) {
    const record = records.get(name) || { name, values: {}, original: {} }
    record.values[fieldname] = value
    record.original[fieldname] = saved
    records.set(name, record)
  }
  return [...records.values()]
}

/** A cell a paste left as it was; the batch counts it apart from a failed save. */
function skipped(message) {
  return Object.assign(new Error(message), { skipped: true })
}

function pick(doc, fieldnames) {
  return Object.fromEntries(fieldnames.map((name) => [name, doc?.[name]]))
}

function isBlank(value) {
  return value == null || value === ''
}
