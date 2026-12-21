import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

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
  // Won and Lost count, as on the board
  result: (status) => {
    const line = __('{0} deal stages', [status.deal_stages?.length ?? 0])
    return status.currency ? `${line} · ${status.currency}` : line
  },
  preview: { scene: 'deals', wide: true },
  toFlow: (preview) => ({
    deal_stages: preview.stages
      .filter((stage) => !stage.closed)
      .map((stage) => stage.label),
  }),
})
