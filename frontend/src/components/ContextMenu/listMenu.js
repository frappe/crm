// The list page's right-click menus, built from the options its buttons draw,
// so a menu and its button never drift.
import { fromMenuOptions } from './recordMenu'

/**
 * The page's menu, on its header, toolbar and the list's empty space: the
 * header's create option, then the toolbar's (GenericListControls' menuOptions:
 * Filter, Sort, Columns or Kanban settings · customize · data).
 */
export function getListPageGroups({ create = null, toolbarOptions = [] }) {
  return fromMenuOptions([
    { group: '', hideLabel: true, options: [create] },
    ...toolbarOptions,
  ])
}

/**
 * Whether a right-click on `target` is not the page's: a control with its own
 * menu (a dropdown, a quick filter's picker) or a toolbar of its own, such as
 * the bulk bar of a selection. Those keep the browser's menu.
 */
export function hasOwnMenu(target) {
  return Boolean(target?.closest?.(OWN_MENU_TARGETS))
}

const OWN_MENU_TARGETS = [
  '[aria-haspopup]:not([aria-haspopup="dialog"])',
  '[role="combobox"]',
  '[role="toolbar"]',
].join(', ')

/** The open view's ⋯ items, as the view crumb's menu lists them; none when the open view is not in it. */
export function getViewCrumbGroups(viewControls) {
  const options = (viewControls?.viewsDropdownOptions || []).flatMap(
    (group) => group.options,
  )
  const open = options.find((option) => option.selected)
  if (!open?.name || !viewControls.viewActions) return []
  return fromMenuOptions(viewControls.viewActions(open, () => {})).map(
    redDelete,
  )
}

/** A Kanban column header's menu: its + (New in this column), then its ⋯ items, Delete red. */
export function getKanbanColumnGroups({ newLabel, onNew, actions = [] }) {
  return fromMenuOptions([
    {
      group: '',
      hideLabel: true,
      options: [
        onNew && { label: newLabel, icon: 'lucide-plus', onClick: onNew },
      ],
    },
    ...actions,
  ]).map(redDelete)
}

// a menu's Delete is red and last, whatever its button draws
function redDelete(group) {
  const items = group.items.map((item) =>
    item.icon === 'lucide-trash-2' ? { ...item, theme: 'red' } : item,
  )
  return { ...group, items }
}
