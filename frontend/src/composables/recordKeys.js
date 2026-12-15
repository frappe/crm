import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS, getTabIndex, matchesShortcut } from '@/utils/shortcuts'

/**
 * A record page's keys, each running what the page already offers:
 *
 * - 1 to 9 open that tab of `tabs()`, in the order shown;
 * - `assign` (A opens the Assign to picker), `assignToMe` (I) and `status`
 *   (S opens the status menu): `{ isOn(), run() }`, off where the record has
 *   none;
 * - `actions()`: the quick actions and the tabs' actions, each naming its key
 *   (`shortcut`); `runAction(action)` runs one. The first one shown wins;
 * - `remove` (⌘⌫ asks, then deletes) and `back` (Esc goes back to the list):
 *   `{ isOn(), run() }`.
 *
 * `isActive()` is false while the record loads or the page is arranged.
 */
export function useRecordKeys({
  isActive,
  tabs,
  openTab,
  assign,
  assignToMe,
  status,
  actions,
  runAction,
  remove,
  back,
}) {
  const on = (control) => () => isActive() && control.isOn()
  const findAction = (event) =>
    actions().find(
      (action) => action.shortcut && matchesShortcut(event, action.shortcut),
    )

  useShortcut({
    match: (event) => getTabIndex(event) >= 0,
    scope: 'record',
    enabled: (event) => isActive() && Boolean(tabs()[getTabIndex(event)]),
    action: (event) => openTab(tabs()[getTabIndex(event)]),
  })
  useShortcut({
    shortcut: SHORTCUTS.assign,
    enabled: on(assign),
    action: assign.run,
  })
  useShortcut({
    shortcut: SHORTCUTS.assignToMe,
    enabled: on(assignToMe),
    action: assignToMe.run,
  })
  useShortcut({
    shortcut: SHORTCUTS.status,
    enabled: on(status),
    action: status.run,
  })
  useShortcut({
    match: findAction,
    scope: 'record',
    enabled: isActive,
    action: (event) => runAction(findAction(event)),
  })
  useShortcut({
    shortcut: SHORTCUTS.deleteRecord,
    enabled: on(remove),
    action: remove.run,
  })
  useShortcut({
    shortcut: SHORTCUTS.backToList,
    enabled: on(back),
    action: back.run,
  })
}
