// Where the generic list's bulk bar draws ListBulkActions' actions: Edit,
// Assign To and Export as buttons, Delete as a red icon, the rest in More.

const BUTTON_KEYS = ['edit', 'assign', 'export']

// literal names, so Tailwind makes their lucide-* classes
export const BULK_ICONS = {
  edit: 'lucide-pencil',
  assign: 'lucide-user-plus',
  export: 'lucide-download',
  clear_assignment: 'lucide-user-minus',
  submit: 'lucide-check-check',
  cancel: 'lucide-ban',
  convert_to_deal: 'lucide-arrow-right-left',
  delete: 'lucide-trash-2',
}

/**
 * ListBulkActions' actions ({key, label, onClick}) as `{buttons, menu, trash}`:
 * `menu` is Dropdown option groups, the list script's actions in their own.
 */
export function layoutBulkActions(actions = []) {
  const entries = actions.map((action) => ({
    ...action,
    icon: action.icon ?? BULK_ICONS[action.key],
  }))
  const inMenu = entries.filter(
    (entry) => !BUTTON_KEYS.includes(entry.key) && entry.key !== 'delete',
  )
  const menu = [
    {
      group: '',
      hideLabel: true,
      options: inMenu.filter((entry) => entry.key !== 'script').map(toOption),
    },
    {
      group: __('From the list script'),
      options: inMenu.filter((entry) => entry.key === 'script').map(toOption),
    },
  ]
  return {
    buttons: BUTTON_KEYS.map((key) =>
      entries.find((e) => e.key === key),
    ).filter(Boolean),
    menu: menu.filter((group) => group.options.length),
    trash: entries.find((entry) => entry.key === 'delete') ?? null,
  }
}

/** Every action of a layout as menu options, in the bar's order, Delete left out. */
export function getBulkOptions(layout) {
  return [
    ...layout.buttons.map(toOption),
    ...layout.menu.flatMap((group) => group.options),
  ]
}

function toOption({ label, icon, onClick }) {
  return { label, icon, onClick }
}
