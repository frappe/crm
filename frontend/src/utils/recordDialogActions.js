/**
 * Where a record dialog draws its actions; this is the one place that decides.
 *
 * - `footer`: the record script's header buttons, left of Update, on a computer.
 * - `menu`: ⋯ as option groups: `first` (Edit, for a body), the header buttons
 *   when there is no footer (a phone, or a kanban card's ⋯), each header menu,
 *   the quick actions a script adds, then each of `groups` (such as Edit fields
 *   layout, then Delete).
 *
 * `headerItems` are getHeaderItems' items: a button runs `onClick(close)`, a
 * menu has `items`. `quickActions` are the record script's own, with `run`.
 */
export function getRecordDialogActions({
  headerItems = [],
  quickActions = [],
  isPhone = false,
  hasFooter = !isPhone,
  close = () => {},
  first = [],
  groups = [],
}) {
  const items = headerItems.filter(Boolean)
  const buttons = items.filter((item) => !item.items?.length)
  const menus = items.filter((item) => item.items?.length)
  const toOption = (item) => ({
    label: item.label,
    icon: item.icon,
    disabled: Boolean(item.disabled),
    shortcut: item.shortcut,
    onClick: () => item.onClick?.(close),
  })
  const menu = [
    [...first, ...(hasFooter ? [] : buttons.filter(isPlain).map(toOption))],
    ...menus.map((item) => ({
      group: item.label,
      options: item.items.map(toOption),
    })),
    quickActions.filter((action) => action.run && action.label).map(toQuick),
    ...groups,
  ]
  return {
    footer: hasFooter ? buttons : [],
    menu: menu.map(toGroup).filter((group) => group.options.length),
  }
}

// a header item that draws its own component has no menu row
function isPlain(item) {
  return !item.component
}

// a script action keeps the key it names (`shortcut`)
function toQuick(action) {
  return {
    label: action.label,
    icon: action.icon,
    shortcut: action.shortcut,
    onClick: () => action.run(),
  }
}

function toGroup(group) {
  if (!Array.isArray(group)) return group
  return { group: '', hideLabel: true, options: group.filter(Boolean) }
}
