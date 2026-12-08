// What a record's DocShare rows say about who can open it, and the writes that change a level.

/** Share levels, each including the ones before it. */
export const SHARE_LEVELS = ['read', 'write', 'submit']

// literal __() calls, so the strings reach the translation files
export function getLevelLabel(level) {
  if (level === 'submit') return __('Can submit')
  if (level === 'write') return __('Can edit')
  return __('Can view')
}

export function getLevelDescription(level) {
  if (level === 'submit') return __('Submit and cancel')
  if (level === 'write') return __('Change and save')
  return __('Open and read')
}

/** The highest level a DocShare row grants. */
export function getShareLevel(row) {
  if (row.submit) return 'submit'
  if (row.write) return 'write'
  return 'read'
}

/** The people a record is shared with, without the share with everyone. */
export function getSharedPeople(rows) {
  return (rows || [])
    .filter((row) => !row.everyone && row.user)
    .map((row) => ({
      user: row.user,
      level: getShareLevel(row),
      canShare: Boolean(row.share),
    }))
}

/** The level everyone has through a share with everyone, or null. */
export function getEveryoneLevel(rows) {
  const row = (rows || []).find((row) => row.everyone)
  return row ? getShareLevel(row) : null
}

/** The `frappe.share.add` rights for a new share at `level`. */
export function getShareRights(level) {
  const rank = SHARE_LEVELS.indexOf(level)
  return {
    read: 1,
    write: rank >= 1 ? 1 : 0,
    submit: rank >= 2 ? 1 : 0,
  }
}

/** The `[permission, value]` pairs `frappe.share.set_permission` takes to move a share between levels. */
export function getLevelChanges(from, to) {
  const fromRank = SHARE_LEVELS.indexOf(from)
  const toRank = SHARE_LEVELS.indexOf(to)
  return SHARE_LEVELS.slice(1)
    .map((permission, index) => [permission, index + 1])
    .filter(([, rank]) => fromRank >= rank !== toRank >= rank)
    .map(([permission, rank]) => [permission, toRank >= rank ? 1 : 0])
}

/** The levels the current user may give: Frappe refuses a right they do not hold. */
export function getGrantableLevels(permissions, isSubmittable) {
  return SHARE_LEVELS.filter((level) => {
    if (level === 'write') return Boolean(permissions.write)
    if (level === 'submit') return isSubmittable && Boolean(permissions.submit)
    return true
  })
}

/**
 * The pills on a phone record's people line, assignees then shares. A pill the user
 * cannot change only shows people, so with nobody to show it is left out.
 */
export function getPeoplePills({ canAssign, canShare, assignees, shared }) {
  return [
    (canAssign || assignees.length > 0) && 'assign',
    (canShare || shared.length > 0) && 'share',
  ].filter(Boolean)
}

/** A people pill's text: first names while everyone fits in the avatar stack, else +N. */
export function getPeopleLabel(people, max) {
  if (people.length > max) return `+${people.length - max}`
  return people.map((person) => person.name.split(' ')[0]).join(', ')
}
