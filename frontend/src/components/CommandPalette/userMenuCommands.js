const GROUP = 'Account'

/**
 * The avatar menu's rows (useUserMenu) as Account rows, built from the rows'
 * own labels and handlers. A row with a submenu drills down to its options,
 * and each option is also a row of its own while typing ("Theme: Dark").
 */
export function userMenuCommands(rows) {
  return rows.filter(isShown).flatMap((row) => {
    const command = rowCommand(row)
    if (!row.submenu) return [command]
    const options = row.submenu
      .filter(isShown)
      .map((option) => optionCommand(option, command))
    return [
      {
        ...command,
        subtitle: options.find((option) => option.checked)?.title,
        children: () => options,
      },
      ...options.map((option) => ({
        ...option,
        id: `${option.id}-flat`,
        title: `${command.title}: ${option.title}`,
        group: GROUP,
        hideWhenEmpty: true,
      })),
    ]
  })
}

function isShown(row) {
  return !row.condition || row.condition()
}

function rowCommand(row) {
  const title = row.name || row.label
  return {
    id: `user-menu-${slug(title)}`,
    title,
    translate: false,
    group: GROUP,
    icon: row.icon,
    keywords: row.keywords,
    perform: row.onClick,
  }
}

function optionCommand(option, parent) {
  return {
    id: `${parent.id}-${slug(option.label)}`,
    title: option.label,
    translate: false,
    group: '',
    icon: option.icon,
    keywords: [parent.title, option.keywords].filter(Boolean).join(' '),
    checked: Boolean(option.selected),
    perform: option.onClick,
  }
}

function slug(text) {
  return String(text).toLowerCase().replace(/\s+/g, '-')
}
