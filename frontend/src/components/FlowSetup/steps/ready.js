import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

// the end page: the folded step rows above it are the summary, so it says nothing first
export default defineStep({
  key: 'ready',
  kind: 'end',
  section: 'ready',
  piece: definePiece(() => import('../pieces/ReadyPiece.vue'), {
    height: 112,
  }),
  say: {
    ask: () => [],
    back: () => __('Back to the end of setup.'),
  },
  // once deal stages are set, Ready shows them on a deal
  preview: {
    scene: (steps) => (steps.pipeline === 'done' ? 'status' : 'ready'),
    record: 'deal',
  },
})
