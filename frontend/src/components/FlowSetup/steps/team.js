import { defineStep, toEditedPart } from './defineStep'
import { definePiece } from '../pieceLoader'
import { ROLES } from '../pieces/team'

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
  // the piece's invite rows, none sent yet
  draft: {
    part: 'team_invites',
    label: () => __('Team'),
    icon: 'lucide-users',
    toPiece: ({ values }) =>
      (values.invites ?? []).map((invite) => ({
        email: invite.email,
        role: invite.role ?? ROLES[0],
        sent: false,
      })),
    toPart: (invites, part) =>
      toEditedPart(part, {
        invites: invites.map(({ email, role }) => ({ email, role })),
      }),
    line: ({ values }) => getInvitesLine(values.invites?.length ?? 0),
  },
})

export function getInvitesLine(count) {
  if (!count) return __('Just you for now')
  return count === 1 ? __('1 invite') : __('{0} invites', [count])
}
