import router from '@/router'
import { importListQuery } from '@/utils/dataImport'
import { getDoctypeLabel, getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getFilterLabel, getImportTitle, getImportType } from './importColumns'

const STATUS_COLORS = {
  Pending: 'gray',
  'In Progress': 'blue',
  Success: 'green',
  'Partial Success': 'amber',
  Error: 'red',
  'Timed Out': 'amber',
}
// the statuses that brought records in, so "View imported records" shows some
const IMPORTED = ['Success', 'Partial Success']

// How an import's cells draw, in the list and on a phone row
const IMPORT_COLUMNS = {
  import_file: {
    format: (value, row) => getImportTitle(row),
    icon: (value, row) =>
      !value && row.google_sheets_url ? 'lucide-link' : null,
  },
  // "Leads" for CRM Lead, as the sidebar names it
  reference_doctype: {
    format: (value) => (value ? getDoctypeLabel(value) : ''),
  },
  status: { format: (value) => __(value), badge: STATUS_COLORS },
  import_type: { format: (value) => getImportType(value) },
}

const IMPORT_ROW_ACTIONS = {
  view_records: {
    label: () => __('View imported records'),
    icon: 'lucide-list',
    hidden: (page, row) =>
      !IMPORTED.includes(row.status) || !getDoctypeRoute(row.reference_doctype),
    run: (page, row) =>
      router.push({
        ...getDoctypeRoute(row.reference_doctype),
        query: importListQuery(row),
      }),
  },
}

// A row opens the import's wizard page (BUILT_IN_PAGES); Create opens a new one
export default {
  columns: IMPORT_COLUMNS,
  // what the cells, the row title, the reload and "View imported records" read
  fetch: [
    'status',
    'import_file',
    'google_sheets_url',
    'reference_doctype',
    'import_type',
    'owner',
    'creation',
    'modified',
  ],
  rowActions: IMPORT_ROW_ACTIONS,
  rowTitle: (row) => getImportTitle(row),
  create: () => router.push({ name: 'NewDataImport' }),
  // an import has nothing to edit or assign in bulk, and importing imports makes no sense
  bulkEdit: false,
  import: false,
  // the wizard's "Review pending imports" link: "Pending · Leads"
  pageFilterLabel: (filters) => getFilterLabel(filters),
  // a running import's row shows its end without a reload by hand
  autoReload: { seconds: 5, when: (row) => row.status === 'In Progress' },
  emptyState: {
    title: () => __('No imports yet'),
    description: () => __('Imports you start from a list appear here.'),
    icon: 'lucide-import',
  },
}
