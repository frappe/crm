import { defineListStep } from './defineListStep'

export default defineListStep(
  'lead_statuses',
  {
    ask: () => [
      __(
        'Lead statuses are the steps a lead goes through before it becomes a deal or drops out. Change anything right here.',
      ),
    ],
    back: () => __('Back to your lead statuses.'),
    change: () => __('Changing your lead statuses.'),
  },
  { scene: 'status', record: 'lead' },
)
