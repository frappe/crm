import { defineStep, toEditedPart } from './defineStep'
import { definePiece } from '../pieceLoader'
import { getStageChips } from '../pieces/stages'

export default defineStep({
  key: 'pipeline',
  kind: 'extra',
  section: 'pipeline',
  piece: definePiece(() => import('../pieces/PipelinePiece.vue'), {
    height: 206,
  }),
  say: {
    ask: () => [
      __(
        'Deal stages are the steps a deal moves through until you win or lose it. Here is a pipeline to start from. Change anything right here.',
      ),
    ],
    back: () => __('Back to your deal stages.'),
    change: () => __('Changing your deal stages.'),
  },
  result: (status) =>
    getStagesLine(status.deal_stages?.length ?? 0, status.currency),
  preview: { scene: 'deals', wide: true },
  toFlow: (preview) => ({
    deal_stages: preview.stages
      .filter((stage) => !stage.closed)
      .map((stage) => stage.label),
  }),
  // the piece's draft is its stage chips (useStep) and its currency (a ref of its own)
  draft: {
    part: ['deal_stages', 'currency'],
    label: () => __('Deal stages'),
    icon: 'lucide-kanban',
    toPiece: ({ deal_stages, currency }) => ({
      stages: getStageChips(getLabels(deal_stages), []),
      currency: currency?.values.currency ?? '',
    }),
    toPart: (draft, parts) => {
      const drafted = parts.deal_stages?.values.stages ?? []
      const stages = draft.stages
        .map((chip) => chip.label.trim())
        .filter(Boolean)
        .map((label) => ({
          label,
          color: drafted.find((stage) => stage.label === label)?.color,
        }))
      return {
        deal_stages: toEditedPart(parts.deal_stages, { stages }),
        ...(draft.currency && {
          currency: toEditedPart(parts.currency, { currency: draft.currency }),
        }),
      }
    },
    // the draft holds the open stages: Won and Lost end every pipeline
    line: ({ deal_stages, currency }) =>
      getStagesLine(
        getLabels(deal_stages).length + 2,
        currency?.values.currency,
      ),
  },
})

// Won and Lost count, as on the board
function getStagesLine(count, currency) {
  const line = __('{0} deal stages', [count])
  return currency ? `${line} · ${currency}` : line
}

function getLabels(part) {
  return (part?.values.stages ?? []).map((stage) => stage.label)
}
