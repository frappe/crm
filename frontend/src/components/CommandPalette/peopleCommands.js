import { Avatar } from 'frappe-ui'
import { h } from 'vue'
import { getDoctypeRoute } from '@/utils/doctypeRoutes'
import { getSentenceNoun } from './typedTextCommands'

export const PEOPLE_LIMIT = 5
const PEOPLE_MIN_LENGTH = 2
// below the Records rows: a record's weakest match through its fields scores more
const PEOPLE_RANK = 300
// the lists a person's level opens, filtered to what is assigned to them
const ASSIGNED_LISTS = [
  ['CRM Lead', 'Leads assigned to {0}', 'leads'],
  ['CRM Deal', 'Deals assigned to {0}', 'deals'],
  ['CRM Task', 'Tasks assigned to {0}', 'tasks'],
]

const normalize = (text) =>
  String(text || '')
    .trim()
    .toLocaleLowerCase()

export function getFullName(user) {
  return user.full_name || [user.first_name, user.last_name].join(' ').trim()
}

export function getFirstName(user) {
  return user.first_name || getFullName(user).split(' ')[0]
}

// 0: the name starts with the text, 1: a later word does, 2: the email does; null: no match
function matchTier(user, term) {
  const name = normalize(getFullName(user))
  if (name.startsWith(term)) return 0
  if (name.split(/\s+/).some((word) => word.startsWith(term))) return 1
  return normalize(user.email).startsWith(term) ? 2 : null
}

/**
 * The CRM's people whose name or email starts with the typed text, from 2
 * characters, at most 5: names first, then emails, each by name. Each is
 * `{ user, byEmail }`; `byEmail` when only the email matched.
 */
export function matchPeople(users, query, limit = PEOPLE_LIMIT) {
  const term = normalize(query)
  if (term.length < PEOPLE_MIN_LENGTH) return []
  return users
    .filter((user) => getFullName(user))
    .map((user) => ({ user, tier: matchTier(user, term) }))
    .filter(({ tier }) => tier !== null)
    .sort(
      (a, b) =>
        a.tier - b.tier ||
        getFullName(a.user).localeCompare(getFullName(b.user)),
    )
    .slice(0, limit)
    .map(({ user, tier }) => ({ user, byEmail: tier === 2 }))
}

/** The person's avatar, drawn at the size of the row's icon lane. */
export function personIcon(user) {
  return (_props, { attrs }) =>
    h(Avatar, {
      ...attrs,
      image: user.user_image,
      label: getFullName(user),
      size: 'xs',
    })
}

/** A list of `doctype` filtered to the records assigned to `user`, as a standard view takes it in the URL. */
export function assignedListRoute(doctype, user) {
  const route = getDoctypeRoute(doctype)
  if (!route) return null
  return {
    ...route,
    query: {
      ...route.query,
      _assign: JSON.stringify(['like', `%${user}%`]),
    },
  }
}

/**
 * A person's level: "Assign this deal to Priya" (or Unassign) when the open
 * record page can assign (`assignee`, the page's Assign to hook), the lists of
 * what is assigned to them for the types the user may read (`canRead`), and
 * Copy email. Each row is `{ key, title, doctype?, value? }`; `counts` holds
 * each list's count once known.
 */
export function getPersonActions(user, { assignee, canRead, counts = {} }) {
  const first = getFirstName(user)
  const assign = assignee && {
    key: 'assign-this',
    title: assignee.isAssigned(user.name)
      ? __('Unassign {0} from this {1}', [
          first,
          getSentenceNoun(assignee.doctype),
        ])
      : __('Assign this {0} to {1}', [
          getSentenceNoun(assignee.doctype),
          first,
        ]),
  }
  const lists = ASSIGNED_LISTS.filter(([doctype]) => canRead(doctype)).map(
    ([doctype, title, key]) => ({
      key,
      doctype,
      title: __(title, [first]),
      value: counts[doctype] != null ? String(counts[doctype]) : undefined,
    }),
  )
  const email = user.email && {
    key: 'copy-email',
    title: __('Copy email'),
    value: user.email,
  }
  return [assign, ...lists, email].filter(Boolean)
}

/**
 * The People rows for the typed text, under Records: the full name, the role
 * (or the email when that matched) and their avatar. `toRow(match, index)`
 * adds what the row does.
 */
export function peopleRows(users, query, toRow) {
  return matchPeople(users, query).map((match, index) => ({
    id: `person-${match.user.name}`,
    title: getFullName(match.user),
    translate: false,
    // a phone marks the typed text in the name, as in a found record's
    markTitle: true,
    group: 'People',
    icon: personIcon(match.user),
    value: match.byEmail
      ? match.user.email
      : match.user.role && __(match.user.role),
    subtitle: __('User'),
    rank: PEOPLE_RANK - index / 1000,
    ...toRow(match, index),
  }))
}
