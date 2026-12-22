import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

// the describe-first path's card, after Website on a fresh run; skipping it is the step-by-step path
export default defineStep({
  key: 'describe',
  section: 'about',
  piece: definePiece(() => import('../pieces/DescribePiece.vue')),
  // the piece draws its own outline: "Go step by step instead" sits under it
  frame: false,
  say: {
    // Flow's opening reply, from the website read, is the line
    ask: () => [],
    asked: () => [__('How do you sell?')],
    back: () => __('Back to how you sell.'),
    change: () => __('Changing how you sell.'),
    skipped: () => __('Step by step'),
  },
  result: () => __('Described how you sell'),
  // the description and the answered follow-ups, from the stored draft (get_setup_draft)
  savedLines: (draft) =>
    draft.description
      ? [
          { kind: 'me', text: draft.description },
          ...(draft.follow_ups ?? []).flatMap((followUp) => [
            { kind: 'flow', text: followUp.question },
            { kind: 'me', text: getFollowUpLine(followUp) },
          ]),
        ]
      : [],
  // a site past Channels is on the step-by-step path already; a completed setup reopened from Home has no draft
  isDue: (steps, { completed } = {}) => !completed && !steps.channels,
  preview: { scene: 'brand' },
  toFlow: () => null,
})

/* The user's line for an answered follow-up, as the card says it and a reload draws it. */
export function getFollowUpLine(followUp) {
  return followUp.skipped ? __('Skip this one') : followUp.answer
}
