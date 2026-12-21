import { defineListStep } from './defineListStep'

export default defineListStep(
  'lost_reasons',
  {
    ask: () => [
      __(
        'When a deal is lost, your team picks why, so you can see what to fix. Change anything right here.',
      ),
    ],
    back: () => __('Back to your lost reasons.'),
    change: () => __('Changing your lost reasons.'),
  },
  {
    scene: 'field',
    record: 'deal',
    field: 'lost_reason',
  },
)
