import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

export default defineStep({
  key: 'import',
  kind: 'branch',
  section: 'leads',
  label: () => __('Spreadsheet'),
  short: () => __('Sheet'),
  piece: definePiece(() => import('../pieces/ImportPiece.vue'), {
    height: 94,
  }),
  say: {
    ask: () => [
      __(
        'Spreadsheet: I read the file and match its columns to CRM fields. Drop it here.',
      ),
    ],
    back: () => __('Back to your sheet.'),
    change: () => __('Changing your import.'),
    skipped: () => __('No spreadsheet for now'),
  },
  // the server keeps no import history: the line says only that it ran
  result: () => __('Leads imported from a spreadsheet'),
  preview: { scene: 'rows', wide: true },
})
