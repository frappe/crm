import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

// asked once in every run, before the first step: add sample data, or keep guided Setup's
export default defineStep({
  key: 'sample_data',
  section: 'sample_data',
  piece: definePiece(() => import('../pieces/SampleDataPiece.vue'), {
    height: 80,
  }),
  say: {
    ask: (status) =>
      hasSampleData(status)
        ? [
            __(
              'Your CRM already has sample data from guided Setup: leads, deals and their tasks. Keep it to look around with?',
            ),
          ]
        : [
            __(
              'Want sample data to look around with? I add 12 leads and 7 deals with their notes, tasks and calls. Remove it any time.',
            ),
          ],
    // the history's question holds whatever the answer was: ask's wording depends on the status now
    asked: () => [__('Want sample data to look around with?')],
    back: () => __('Back to the sample data.'),
    skipped: () => __('No sample data'),
  },
  result: (status) =>
    status.sample_data === 'ready'
      ? __('Sample data · {0}', [getSampleDataLabel(status)])
      : getSampleDataLabel(status),
  preview: { scene: 'rows' },
})

/* Sample data is in, or on its way (guided Setup queues it). */
export function hasSampleData(status) {
  return ['ready', 'creating'].includes(status?.sample_data)
}

/* "12 leads, 7 deals" while sample data is in; what is happening to it otherwise. */
export function getSampleDataLabel(status) {
  if (status.sample_data === 'creating') return __('Adding sample data')
  if (status.sample_data === 'failed') return __('Could not add sample data')
  if (status.sample_data !== 'ready') return __('No sample data')
  const { leads = 0, deals = 0 } = status.sample_records ?? {}
  const leadsLabel = leads === 1 ? __('1 lead') : __('{0} leads', [leads])
  const dealsLabel = deals === 1 ? __('1 deal') : __('{0} deals', [deals])
  return `${leadsLabel}, ${dealsLabel}`
}
