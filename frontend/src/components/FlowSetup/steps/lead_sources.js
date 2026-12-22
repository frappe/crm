import { defineListStep } from './defineListStep'
import { toEditedPart } from './defineStep'
import { getChipsFromLabels } from '../pieces/choiceList'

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
  {
    part: 'lead_sources',
    label: () => __('Lead sources'),
    icon: 'lucide-inbox',
    toPiece: ({ values }) => getChipsFromLabels(values.sources ?? [], []),
    toPart: (chips, part) =>
      toEditedPart(part, {
        sources: chips.map((chip) => chip.label.trim()).filter(Boolean),
      }),
    line: ({ values }) => (values.sources ?? []).join(', '),
  },
)
