import { openCustomizeDialog } from '@/components/CustomizeDialog/customizeDialog'
import { isPhone } from '@/composables/phone'
import { isSidebarFolded } from '@/composables/sidebarFold'
import { usersStore } from '@/stores/users'
import { useStorage, useWindowSize } from '@vueuse/core'
import { createResource } from 'frappe-ui'
import { computed, onScopeDispose, watch } from 'vue'

/** Whether the Inbox's details panel is open: one value for every item, kept in this browser; hidden at first. */
export const isInboxDetailsOpen = useStorage('inboxDetailsOpen', false)

export function toggleInboxDetails() {
  isInboxDetailsOpen.value = !isInboxDetailsOpen.value
}

// under this window width the app sidebar folds to icons while the panel is open
const FOLD_BELOW = 1440

/**
 * While `isShown` holds on a window narrower than 1440px, the app sidebar folds
 * to icons; it comes back as the user left it once the panel goes. The user's
 * own sidebar choice is never written.
 */
export function useSidebarFold(isShown) {
  const { width } = useWindowSize()
  const folds = computed(() => isShown.value && width.value < FOLD_BELOW)
  watch(folds, (fold) => (isSidebarFolded.value = fold), { immediate: true })
  onScopeDispose(() => (isSidebarFolded.value = false))
}

/**
 * A lead's or a deal's Inbox Panel field sections: its own layout once saved,
 * else its Side Panel's field sections. One cached read per doctype.
 */
export function getInboxPanelSections(doctype) {
  return createResource({
    url: 'crm.api.record.ui.get_sidepanel_sections',
    method: 'GET',
    cache: ['inboxPanelSections', doctype],
    params: { doctype, part: 'Inbox Panel' },
    auto: true,
  })
}

/** A manager edits the panel's fields on a computer, in the Customize dialog. */
export function useCanEditInboxFields() {
  const { isManager } = usersStore()
  return () => isManager() && !isPhone.value
}

/** The Customize dialog on a record's Inbox Panel part, its part in the URL hash. */
export function openInboxPanelCustomize(record, doc, selection = null) {
  openCustomizeDialog({
    doctype: record.doctype,
    docname: record.name,
    doc,
    initialPart: 'Inbox Panel',
    initialSelection: selection,
    hasAddress: true,
  })
}
