import { defineListStep } from './defineListStep'

export default defineListStep(
  'lead_sources',
  {
    ask: () => [
      __(
        'Lead sources say where each lead came from, so you can see which channels bring business. Change anything right here.',
      ),
    ],
    back: () => __('Back to your lead sources.'),
    change: () => __('Changing your lead sources.'),
  },
  {
    scene: 'field',
    record: 'lead',
    field: 'source',
  },
)
