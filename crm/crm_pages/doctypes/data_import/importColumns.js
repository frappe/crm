import { getDoctypeLabel } from '@/utils/doctypeRoutes'

// the import types as one word, so the Type column fits
const IMPORT_TYPES = {
  'Insert New Records': 'Insert',
  'Update Existing Records': 'Update',
}

/** An import's title: its file's name, or "Google Sheet" for a sheet import. */
export function getImportTitle(row) {
  if (row.import_file) return row.import_file.split('/').pop()
  return row.google_sheets_url ? __('Google Sheet') : ''
}

/** An import type as one word, such as "Insert"; an unknown type as it is. */
export function getImportType(value) {
  return value ? __(IMPORT_TYPES[value] || value) : ''
}

/** The chip's text for a link's status and record type filters; '' for any other filter. */
export function getFilterLabel({ status, reference_doctype, ...others }) {
  const values = [status, reference_doctype].filter((value) => value != null)
  const isPlain = values.every((value) => typeof value === 'string')
  if (Object.keys(others).length || !isPlain) return ''
  return [
    status && __(status),
    reference_doctype && getDoctypeLabel(reference_doctype),
  ]
    .filter(Boolean)
    .join(' · ')
}
