import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'

export default defineStep({
  key: 'team',
  section: 'team',
  todo: () => __('Invite your team'),
  piece: definePiece(() => import('../pieces/TeamPiece.vue'), {
    height: 134,
  }),
  say: {
    ask: () => [__("Next, your team. Who sells with you? I'll invite them.")],
    back: () => __('Back to your team.'),
    change: () => __('Changing your team.'),
    skipped: () => __('Just me for now'),
  },
  result: (status) => {
    const count = status.invitations?.length ?? 0
    if (!count) return __('Just you for now')
    return count === 1
      ? __('1 invite pending')
      : __('{0} invites pending', [count])
  },
  preview: { scene: 'team', wide: true, settings: () => __('Users') },
  toFlow: (preview) => ({
    invites: preview.invites.map((row) => ({ ...row })),
  }),
})
