import {
  closeCommandPalette,
  commandPaletteOpen,
  openCommandPaletteOn,
} from '@/composables/useCommandPalette'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { openSettings } from '@/composables/settings'
import { notificationsStore, visible } from '@/stores/notifications'
import { GO_TO_WAIT, findGoToRow, withGoToLetters } from '@/utils/goTo'
import { SHORTCUTS } from '@/utils/shortcuts'
import { canScope, getListRouteDoctype } from './paletteScope'
import {
  refreshSearchableDoctypes,
  searchableDoctypes,
} from './searchableDoctypes'

/**
 * The keys that open the palette from any page: `/` searches this list (else
 * all), G then a letter goes to a sidebar page (G alone opens Go to), and C
 * opens Create where the page has no create of its own.
 * `navigateRows()` are the sidebar's Navigate rows, `createRows()` the
 * Create group's; `route` is the page's.
 */
export function usePaletteKeys({ navigateRows, createRows, route }) {
  useShortcut({
    shortcut: SHORTCUTS.searchList,
    action: async () =>
      openCommandPaletteOn({ scope: await getListScope(route) }),
  })
  useShortcut({
    shortcut: SHORTCUTS.create,
    fallback: true,
    action: () => openCommandPaletteOn({ command: createLevel(createRows) }),
  })
  const goTo = goToLevel(navigateRows)
  useShortcut({
    shortcut: SHORTCUTS.goTo,
    wait: GO_TO_WAIT,
    onWait: () => openCommandPaletteOn({ command: goTo }),
    then: (event) => goToAction(findGoToRow(goTo.rows(), event.key)),
  })
}

/** The Go to level: the sidebar's pages top to bottom, then Notifications and Settings, each with its letter. */
export function goToLevel(navigateRows) {
  // letters come from the titles as the reader sees them
  const rows = () =>
    withGoToLetters(
      [...navigateRows(), notificationsRow(), settingsRow()].map((row) => ({
        ...row,
        title: row.translate === false ? row.title : __(row.title),
        translate: false,
        group: undefined,
      })),
    )
  return {
    title: 'Go to',
    placeholder: 'Type a letter or a name',
    rows,
    children: async () => rows(),
    jump: findGoToRow,
  }
}

// the doctype a list page searches in, when its records can be searched; the
// first `/` of the page waits for the list of those, later ones never do
async function getListScope(route) {
  const doctype = getListRouteDoctype(route)
  if (!doctype) return null
  if (!searchableDoctypes.value.length) await refreshSearchableDoctypes()
  return canScope(searchableDoctypes.value, doctype) ? doctype : null
}

function createLevel(createRows) {
  return {
    title: 'Create',
    children: async () =>
      createRows().map((row) => ({ ...row, group: undefined })),
  }
}

// a Go to opened by the wait closes as the second key goes
function goToAction(row) {
  if (!row) return null
  return async () => {
    if (commandPaletteOpen.value) await closeCommandPalette()
    row.perform()
  }
}

function notificationsRow() {
  return {
    id: 'go-to-notifications',
    title: 'Notifications',
    icon: 'bell',
    goTo: 'I',
    perform: () => {
      if (!visible.value) notificationsStore().toggle()
    },
  }
}

function settingsRow() {
  return {
    id: 'go-to-settings',
    title: 'Settings',
    icon: 'settings',
    goTo: 'S',
    perform: () => openSettings(),
  }
}
