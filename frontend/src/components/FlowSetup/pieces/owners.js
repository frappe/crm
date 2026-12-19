import { nameOf } from './team'

/*
 * The Owners piece's rules, kept apart from its screen. A person's `id` is a
 * user's name, or an invitee's email until they accept. The draft keeps the
 * turns and the one person apart, so switching modes keeps both picks.
 */
export const LEAD_OWNER_RULE = 'New leads'

/* Who can get leads: me first, then the CRM users, then the people invited. */
export function getPeople(status, me) {
  const users = (status?.users ?? [])
    .map((user) => ({
      id: user.name,
      name: user.full_name || user.name,
      invited: false,
    }))
    .sort((a, b) => (b.id === me) - (a.id === me))
  const invited = (status?.invitations ?? []).map((invite) => ({
    id: invite.email,
    name: nameOf(invite.email),
    invited: true,
  }))
  return [...users, ...invited]
}

/*
 * The rule as saved. With none, I take turns with the people I invited, or
 * it all goes to me: other users on the site are listed, not picked.
 */
export function getSavedDraft(status, people, me) {
  const ids = getSavedPicks(status, people)
  if (ids) return makeDraft(ids.length === 1 ? 'one' : 'turns', ids, people, me)
  if (status?.setup_steps?.owners === 'done') {
    return makeDraft('hand', [], people, me)
  }
  const team = getTeam(people, me)
  return makeDraft(team.length > 1 ? 'turns' : 'one', team, people, me)
}

/*
 * The users the rule is on for, while leads still have no owner and the piece
 * never finished: a reload after Turn on, before Share them or Leave them.
 */
export function getPendingShareUsers(status) {
  const rule = getSavedRule(status)
  if (!rule || rule.disabled || !(status?.unowned_leads > 0)) return []
  return rule.users
}

/* Keep a rule set to Load Balancing in Settings; anything else takes turns. */
export function getRuleType(status) {
  const rule = getSavedRule(status)
  return rule?.rule === 'Load Balancing' ? rule.rule : 'Round Robin'
}

/* `fill_piece` from Flow: {mode, users: [user or email]}. */
export function getPrefillDraft(prefill, draft, people) {
  const known = (prefill.users ?? [])
    .map((id) => people.find((person) => sameId(person.id, id))?.id)
    .filter(Boolean)
  const mode = ['turns', 'one', 'hand'].includes(prefill.mode)
    ? prefill.mode
    : draft.mode
  return {
    mode,
    turns: known.length && mode === 'turns' ? known : draft.turns,
    one: known.length && mode === 'one' ? known[0] : draft.one,
  }
}

/* The people the rule hands leads to, in order. */
export function getPicked(draft) {
  if (draft.mode === 'turns') return draft.turns
  if (draft.mode === 'one') return draft.one ? [draft.one] : []
  return []
}

/* save_lead_owner_rule's users and invitees. */
export function splitPicks(ids, people) {
  const invited = new Set(
    people.filter((person) => person.invited).map((person) => person.id),
  )
  return {
    users: ids.filter((id) => !invited.has(id)),
    invitees: ids.filter((id) => invited.has(id)),
  }
}

export function getOwnerLine(draft, people) {
  const named = getPicked(draft).map((id) => {
    const person = people.find((entry) => entry.id === id)
    const name = person?.name ?? nameOf(id)
    return person?.invited ? __('{0} (invited)', [name]) : name
  })
  if (draft.mode === 'hand' || !named.length) {
    return __('New leads wait for you to assign them')
  }
  if (draft.mode === 'one') return __('New leads go to {0}', [named[0]])
  return __('New leads take turns · {0}', [named.join(', ')])
}

function getSavedRule(status) {
  return status?.lead_owner_rules?.find(
    (entry) => entry.name === LEAD_OWNER_RULE,
  )
}

/* Only people still listed: a user disabled since cannot be saved back. */
function getSavedPicks(status, people) {
  const rule = getSavedRule(status)
  if (!rule) return null
  const invitees = (status?.invitations ?? [])
    .filter((invite) => invite.lead_owner_rule === rule.name)
    .map((invite) => invite.email)
  const listed = new Set(people.map((person) => person.id))
  const ids = [...(rule.disabled ? [] : rule.users), ...invitees].filter((id) =>
    listed.has(id),
  )
  return ids.length ? ids : null
}

function makeDraft(mode, ids, people, me) {
  const team = getTeam(people, me)
  return {
    mode,
    turns: mode === 'turns' ? ids : team,
    one: mode === 'one' ? ids[0] : team[0] ?? '',
  }
}

/* Me and the people invited; or the first person when I cannot get leads. */
function getTeam(people, me) {
  const team = people
    .filter((person) => person.id === me || person.invited)
    .map((person) => person.id)
  if (team.includes(me) || !people.length) return team
  return [...new Set([people[0].id, ...team])]
}

function sameId(a, b) {
  return String(a).toLowerCase() === String(b).toLowerCase()
}
