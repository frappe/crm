import {
  getCachedRecord,
  hasFormScripts,
  loadRecord,
  saveRecordValues,
  updateCachedRecord,
} from '@/data/document'
import { getCurrentRoles } from '@/data/recordLocks'
import {
  dependsOnRecord,
  isEditableOn,
  isRequiredOn,
} from '@/utils/editableCells'
import { getWorkflow } from '@/utils/recordPage'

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

  async function saveCell({ row, column, value, previous }) {
    const { field, fieldname } = column
    const record = await getRecord(row, field)
    const roles = getWorkflow(meta.value) ? await getCurrentRoles() : null
    if (!isEditableOn(field, { ...record, meta: meta.value, roles })) {
      throw new Error(__('{0} cannot be edited here', [__(field.label)]))
    }
    if (isBlank(value) && isRequiredOn(field, record)) {
      throw new Error(__('{0} is required', [__(field.label)]))
    }
    const modified = await save(
      row.name,
      { [fieldname]: value },
      { [fieldname]: previous },
    )
    row[fieldname] = value
    updateCachedRecord(doctype, row.name, { [fieldname]: value, modified })
    refreshRow(row.name)
    return modified
  }

  // the row decides a plain field; the record page's own rules need the record
  async function getRecord(row, field) {
    const needsRecord =
      dependsOnRecord(field) ||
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

function isBlank(value) {
  return value == null || value === ''
}
