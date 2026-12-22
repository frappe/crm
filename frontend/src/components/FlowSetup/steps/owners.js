import { defineStep, toEditedPart } from './defineStep'
import { definePiece } from '../pieceLoader'
import { LEAD_OWNER_RULE, getPicked } from '../pieces/owners'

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
  // the piece's draft (pieces/owners.js): { mode, turns, one }; the rule type stays as drafted
  draft: {
    part: 'lead_owners',
    label: () => __('Lead owners'),
    icon: 'lucide-user',
    toPiece: ({ values }) => {
      const users = values.users ?? []
      const mode = users.length > 1 ? 'turns' : users.length ? 'one' : 'hand'
      return { mode, turns: [...users], one: users[0] ?? '' }
    },
    toPart: (draft, part) =>
      toEditedPart(part, { rule: part?.values.rule, users: getPicked(draft) }),
    line: ({ values }) => getPickedLine(values.users?.length ?? 0),
  },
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
  return rule ? getPickedLine(picked(rule)) : ''
}

function getPickedLine(count) {
  if (!count) return __('New leads wait for you to assign them')
  return count === 1
    ? __('New leads go to one person')
    : __('{0} people take turns', [count])
}
