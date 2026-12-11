import { getDoctypeLabel } from '@/utils/doctypeRoutes'

export const PHONE_RECENT_LIMIT = 5
// a page group's rows before "More actions"; one more shows instead of it
export const PHONE_PAGE_ACTIONS = 4
// a row with this many children or fewer, none a level of its own, opens a sheet
export const SHEET_MAX_OPTIONS = 7

// the groups the palette builds itself; any other group is the page's own
const PALETTE_GROUPS = new Set([
  'Upcoming',
  'Recent',
  'Create',
  'Navigate',
  'Account',
  'Settings',
  'Records',
  'Go to',
  'People',
  'Ask',
  'In activity',
])

const findGroup = (groups, title) =>
  groups.find((group) => group.title === title)

const ungrouped = (commands) =>
  commands.map((command) => ({ ...command, group: '' }))

/**
 * The phone's palette before any text: Recent (up to 5), Upcoming, each page
 * group cut to its top actions, then More with Create, Go to and Settings.
 * `groups` are the desktop's, as `groupCommands` ranks them.
 */
export function getPhoneEmptyGroups(groups) {
  const recent = findGroup(groups, 'Recent')
  const upcoming = findGroup(groups, 'Upcoming')
  const pageGroups = groups.filter((group) => !PALETTE_GROUPS.has(group.title))
  return [
    recent && {
      ...recent,
      items: recent.items.slice(0, PHONE_RECENT_LIMIT),
    },
    upcoming,
    ...pageGroups.map(capPageGroup),
    moreGroup(groups),
  ].filter((group) => group?.items.length)
}

/**
 * A page group's top actions in the page's order: the "Search in" row and the
 * rows marked `primary` (create, Filter list, Sort by) first, the page's next
 * rows that can run after them up to 4; the rest go behind a last
 * "More actions" row.
 */
export function capPageGroup(group) {
  const { items } = group
  if (items.length <= PHONE_PAGE_ACTIONS + 1) return group
  const isTop = (item) => item.primary || item.id.startsWith('scope-')
  const top = new Set(items.filter(isTop).slice(0, PHONE_PAGE_ACTIONS))
  for (const item of items) {
    if (top.size >= PHONE_PAGE_ACTIONS) break
    if (!item.disabled) top.add(item)
  }
  const rest = items.filter((item) => !top.has(item))
  return {
    ...group,
    items: [
      ...items.filter((item) => top.has(item)),
      levelCommand(`phone-more-actions-${group.title}`, 'More actions', {
        icon: 'ellipsis',
        commands: rest,
      }),
    ],
  }
}

function moreGroup(groups) {
  const create = findGroup(groups, 'Create')?.items || []
  const navigate = findGroup(groups, 'Navigate')?.items || []
  const settings = findGroup(groups, 'Account')?.items.find(
    (item) => item.id === 'settings',
  )
  const items = [
    create.length &&
      levelCommand('phone-create', 'Create', {
        icon: 'plus',
        commands: create,
      }),
    navigate.length &&
      levelCommand('phone-go-to', 'Go to', {
        icon: 'compass',
        commands: navigate,
      }),
    settings && { ...settings, group: 'More', level: true },
  ].filter(Boolean)
  return { title: 'More', items }
}

function levelCommand(id, title, { icon, commands }) {
  return {
    id,
    title,
    group: 'More',
    icon,
    level: true,
    children: async () => ungrouped(commands),
  }
}

/**
 * Whether a row's children open in a bottom sheet: a short fixed pick list.
 * `options` asks for a sheet, `level` for a level; else a sheet holds up to 7
 * rows, none with children of its own.
 */
export function isSheetList(command, children) {
  if (command.options) return true
  if (command.level) return false
  return (
    children.length <= SHEET_MAX_OPTIONS &&
    children.every((child) => !child.children)
  )
}

/**
 * The phone's rows while there is text or a scope: Ask Flow is a plain row,
 * first across all types and last inside a scope; the Find row is the last
 * record row, "See all in Leads"; inside a scope Records is named after it.
 * `ask` and `find` are the desktop's rows, or null.
 */
export function getPhoneResultGroups(groups, { ask, find, scope }) {
  const listed = groups
    .map((group) => ({
      ...group,
      // the desktop's name, which the title may no longer be
      name: group.title,
      title:
        scope && group.title === 'Records'
          ? getDoctypeLabel(scope)
          : group.title,
      items: group.items.filter((item) => item.id !== 'ask-flow'),
    }))
    .filter((group) => group.items.length)
  const withFind = find ? withSeeAll(listed, find) : listed
  if (!ask) return withFind
  const askGroup = { title: '', items: [phoneAskCommand(ask)] }
  return scope ? [...withFind, askGroup] : [askGroup, ...withFind]
}

function withSeeAll(groups, find) {
  const seeAll = phoneFindCommand(find)
  const records = groups.find((group) => group.name === 'Records')
  if (!records) return [...groups, { title: '', items: [seeAll] }]
  return groups.map((group) =>
    group === records ? { ...group, items: [...group.items, seeAll] } : group,
  )
}

/** The Find row as the last record row: "See all in Leads", quiet, with a chevron. */
export function phoneFindCommand(find) {
  return {
    ...find,
    title: __('See all in {0}', [getDoctypeLabel(find.doctype)]),
    pinned: false,
    shortcut: undefined,
    quiet: true,
    chevron: true,
  }
}

function phoneAskCommand(ask) {
  return {
    ...ask,
    title: __('Ask Flow about "{0}"', [ask.question]),
    subtitle: '',
  }
}

/**
 * What the field's x, or Backspace on empty text, takes away: the typed
 * text first, then the scope; null when there is neither.
 */
export function getClearTarget(query, scope) {
  if (query) return 'text'
  return scope ? 'scope' : null
}
