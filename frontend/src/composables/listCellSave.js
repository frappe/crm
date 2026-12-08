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
import { getWorkflow } from '@/utils/recordPage'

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
 * so a field someone saved since is not overwritten. `meta` is the doctype's
 * meta (a ref); `refreshRow(name)` reads the row again after a save.
 */
export function useListCellSave({ doctype, meta, refreshRow }) {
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

  // saves the List starts in one task: one edit, or every cell of a paste
  let openBatch = null

  function saveCell(change) {
    const batch = openBatch || startBatch()
    batch.size++
    return writeCell(change, batch)
  }

  function startBatch() {
    const batch = { size: 0 }
    openBatch = batch
    setTimeout(() => {
      if (openBatch === batch) openBatch = null
    })
    return batch
  }

  async function writeCell({ row, column, value, previous }, batch) {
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
    if (batch.size > 1) throw skipped(__('A Lost status needs a reason'))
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

  // a field saved since shows its new value again, so the next try saves on top of it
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

  return { canEditCell, isCellRequired, saveCell }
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
