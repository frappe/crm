import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS } from '@/utils/shortcuts'

/**
 * A list's selection keys, for a table or a card grid: ⌘A selects every
 * loaded row, A assigns the selection and ⌘⌫ deletes it through the bulk
 * bar's own Assign and Delete (Delete always asks first), `.` opens the
 * selection's More and Esc clears it. In a field ⌘A and ⌘⌫ stay the
 * browser's.
 *
 * `selection` is the ref of selected names, `rowNames()` the loaded rows',
 * `getActions()` the bulk actions (`{ key, onClick }`), `hasMenu()` whether
 * More has items and `openMenu()` opens it.
 */
export function useListSelectionKeys({
  selection,
  rowNames,
  getActions,
  hasMenu,
  openMenu,
}) {
  const hasSelection = () => selection.value.length > 0
  const bulkAction = (key) =>
    hasSelection()
      ? (getActions() || []).find((action) => action.key === key)
      : null

  useShortcut({
    shortcut: SHORTCUTS.selectAll,
    enabled: () => rowNames().length > 0,
    action: () => (selection.value = [...rowNames()]),
  })
  useShortcut({
    shortcut: SHORTCUTS.assignSelection,
    enabled: () => Boolean(bulkAction('assign')),
    action: () => bulkAction('assign').onClick(),
  })
  useShortcut({
    shortcut: SHORTCUTS.deleteSelection,
    enabled: () => Boolean(bulkAction('delete')),
    action: () => bulkAction('delete').onClick(),
  })
  useShortcut({
    shortcut: SHORTCUTS.moreMenu,
    enabled: () => hasSelection() && hasMenu(),
    action: openMenu,
  })
  useShortcut({
    shortcut: SHORTCUTS.stepBack,
    enabled: hasSelection,
    action: () => (selection.value = []),
  })
}
