import { describeFailedRow, stripTags } from '@/utils/setup'
import { plural } from './importColumns'

/* done: every row in; partial: some rows failed; failed: nothing went in. */
export function getResultKind(result) {
  if (result?.status === 'Success') return 'done'
  if (result?.status === 'Partial Success') return 'partial'
  return 'failed'
}

/*
 * The step's result line: "38 leads imported from school-leads.xlsx · 1 field
 * created: Board · 38 notes added · 2 failed". `notes` is what the notes calls
 * returned: { added, queued, failed }.
 */
export function getDoneLine({ result, fileName, created, notes }) {
  const count = result.imported
  const parts = [
    plural(
      count,
      __('1 lead imported from {0}', [fileName]),
      __('{0} leads imported from {1}', [count, fileName]),
    ),
  ]
  if (created.length) {
    const labels = created.join(', ')
    parts.push(
      plural(
        created.length,
        __('1 field created: {0}', [labels]),
        __('{0} fields created: {1}', [created.length, labels]),
      ),
    )
  }
  parts.push(...getNoteParts(notes))
  const failed = result.failedRows.length
  if (failed) parts.push(__('{0} failed', [failed]))
  return parts.join(' · ')
}

/* Why rows failed: one line each, with its row number when there is one. */
export function getFailures(result) {
  const failed = (result?.failedRows ?? []).map(describeFailedRow)
  // "Skipping column" and the like are info: they say nothing about a failure
  const warnings = (result?.warnings ?? [])
    .filter((warning) => warning.type !== 'info')
    .map((warning) => ({
      row: warning.row ?? null,
      message: stripTags(warning.message),
    }))
  return [...failed, ...warnings]
}

function getNoteParts(notes) {
  if (!notes) return []
  const parts = []
  if (notes.queued) parts.push(__('notes being added'))
  else if (notes.added) {
    parts.push(
      plural(
        notes.added,
        __('1 note added'),
        __('{0} notes added', [notes.added]),
      ),
    )
  }
  if (notes.failed) parts.push(__('notes not added'))
  return parts
}
