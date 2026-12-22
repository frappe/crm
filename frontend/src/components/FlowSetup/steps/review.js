import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

// the describe-first path's end: the drafted parts, one row each; client-only, the server keeps no status for it
export default defineStep({
  key: 'review',
  kind: 'end',
  section: 'review',
  piece: definePiece(() => import('../pieces/ReviewPiece.vue'), {
    height: 330,
  }),
  say: {
    ask: () => [
      __(
        'Here is your CRM, drafted. Nothing is saved yet. Open any part to change it. Parts marked Check are my guesses.',
      ),
    ],
    back: () => __('Back to your draft.'),
  },
  preview: { scene: 'brand' },
  toFlow: () => null,
})
