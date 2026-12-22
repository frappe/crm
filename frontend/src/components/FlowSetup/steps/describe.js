import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

// the describe-first path's card, after Website on a fresh run; skipping it is the step-by-step path
export default defineStep({
  key: 'describe',
  section: 'about',
  piece: definePiece(() => import('../pieces/DescribePiece.vue')),
  say: {
    // Flow's opening reply, from the website read, is the line
    ask: () => [],
    asked: () => [__('How do you sell?')],
    back: () => __('Back to how you sell.'),
    change: () => __('Changing how you sell.'),
    skipped: () => __('Step by step'),
  },
  result: () => __('Described how you sell'),
  // a site past Channels is on the step-by-step path already
  isDue: (steps) => !steps.channels,
  preview: { scene: 'brand' },
  toFlow: () => null,
})
