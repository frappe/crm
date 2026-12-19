import { createLeadFields } from '../../leadFields'
import { useLeadImport } from '@/composables/leadImport'
import { getMeta } from '@/stores/meta'
import { useTelemetry } from '@framework/ui/telemetry'
import { call } from 'frappe-ui'
import {
  NEW,
  SKIP,
  getNewFieldColumns,
  getNewFieldKey,
  getNoteColumns,
  toMappings,
  toNewFields,
} from './importColumns'
import { getResultKind } from './importResult'

const NOTES_API = 'crm.api.setup.channels.add_import_notes'

/**
 * Guided Setup's lead import (`useLeadImport`) with what the Flow piece adds:
 * new fields made on Import, and a note on each lead from the note columns
 * once the import is in. Fires the guided import's telemetry events.
 */
export function useSheetImport() {
  const leadImport = useLeadImport()
  const { capture } = useTelemetry()
  const { meta } = getMeta('CRM Lead')

  async function read(fileUrl) {
    await leadImport.createImport(fileUrl)
    capture('setup_import_stage_reached', { stage: 'map', flow: true })
    return leadImport.preview.value
  }

  /* Makes the new fields, saves the mapping, imports, then adds the notes. */
  async function run(columns) {
    capture('setup_import_mapped', {
      columns: columns.length,
      unmapped: columns.filter((column) => column.target === SKIP).length,
      flow: true,
    })
    await makeNewFields(columns)
    await leadImport.saveMapping(toMappings(columns))
    const rows = leadImport.preview.value.total_number_of_rows
    capture('setup_import_started', { rows, flow: true })
    const result = await leadImport.runImport().catch((error) => {
      capture('setup_import_failed', { flow: true })
      throw error
    })
    capture('setup_import_completed', {
      status: result.status,
      imported: result.imported,
      failed: result.failedRows.length,
      flow: true,
    })
    const isIn = getResultKind(result) !== 'failed'
    return { ...result, notes: isIn ? await addNotes(columns) : null }
  }

  /* Each made field's fieldname stays on its column, so a second Import does not make it again. */
  async function makeNewFields(columns) {
    const fields = toNewFields(columns)
    if (!fields.length) return
    const created = await createLeadFields(fields)
    for (const column of getNewFieldColumns(columns)) {
      column.fieldname ||= created[getNewFieldKey(column)]
    }
    meta.reload?.()
  }

  /* One call per note column; a failed call leaves the imported leads as they are. */
  async function addNotes(columns) {
    const notes = { added: 0, queued: false, failed: false }
    for (const column of getNoteColumns(columns)) {
      try {
        const added = await call(NOTES_API, {
          data_import: leadImport.dataImport.value.name,
          column: column.header,
        })
        notes.added += added.notes
        notes.queued ||= added.queued
      } catch (error) {
        console.error('Could not add import notes', error)
        notes.failed = true
      }
    }
    return notes
  }

  return {
    preview: leadImport.preview,
    progress: leadImport.progress,
    read,
    run,
  }
}

/* The labels of the columns that became new fields, for the result line. */
export function getCreatedLabels(columns) {
  return columns
    .filter((column) => column.target === NEW && column.fieldname)
    .map((column) => column.label.trim())
}
