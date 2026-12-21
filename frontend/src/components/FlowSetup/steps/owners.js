import { defineStep } from './defineStep'
import { definePiece } from '../pieceLoader'
import { LEAD_OWNER_RULE } from '../pieces/owners'

export default defineStep({
  key: 'owners',
  section: 'owners',
  piece: definePiece(() => import('../pieces/OwnersPiece.vue')),
  say: {
    ask: () => [__('Last, owners. Who should get new leads?')],
    back: () => __('Back to who gets new leads.'),
    change: () => __('Changing who gets new leads.'),
  },
  result: (status) =>
    getOwnersSummary(status) || __('New leads wait for you to assign them'),
  preview: {
    scene: 'owners',
    settings: () => __('Assignment rules'),
  },
  toFlow: (preview) => ({
    mode: preview.owners.mode,
    users: [...preview.owners.users],
  }),
})

/* "New leads go to one person", "3 people take turns", or '' with no rule on. */
export function getOwnersSummary(status) {
  // people invited count too: they join the rule when they accept
  const picked = (rule) =>
    (rule.disabled ? 0 : rule.users?.length ?? 0) +
    (status.invitations ?? []).filter(
      (invite) => invite.lead_owner_rule === rule.name,
    ).length
  const rules = (status.lead_owner_rules ?? []).filter(picked)
  // setup's own rule first: other rules on leads may be on too
  const rule = rules.find((entry) => entry.name === LEAD_OWNER_RULE) ?? rules[0]
  if (!rule) return ''
  const count = picked(rule)
  return count === 1
    ? __('New leads go to one person')
    : __('{0} people take turns', [count])
}
