import { createDialog, isDialogOpen } from '@/utils/dialogs'
import { useEventListener } from '@vueuse/core'
import { nextTick } from 'vue'
import { SHORTCUTS, matchesShortcut } from '@/utils/shortcuts'
import { getDialogRecord } from '@/utils/recordDialog'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'

/**
 * A desktop record page's Save: Mod+S saves, and leaving or reloading the page
 * with unsaved edits asks first. `isActive()` is false where the page saves
 * otherwise (a phone's Discard / Save bar), has no record yet, or deleted it.
 */
export function useRecordSave(document, { isActive, getTitle }) {
  async function save() {
    // a Details field commits its value as it loses focus
    window.document.activeElement?.blur?.()
    await nextTick()
    if (!document.isDirty || document.enriching || document.save.loading) {
      return
    }
    document.save.submit()
  }

  useEventListener(window, 'keydown', (event) => {
    const isModS = matchesShortcut(event, SHORTCUTS.save)
    // a dialog's own keys come first, as for every other page shortcut
    if (!isModS || event.defaultPrevented || isDialogOpen() || !isActive()) {
      return
    }
    event.preventDefault()
    save()
  })

  // a save on its way is not a reason to stop the reader
  const hasUnsavedEdits = () =>
    isActive() && Boolean(document.isDirty) && !document.save.loading

  useEventListener(window, 'beforeunload', (event) => {
    if (hasUnsavedEdits()) event.preventDefault()
  })

  // a record dialog opens over this page, which stays with its edits
  onBeforeRouteLeave(
    (to) =>
      Boolean(getDialogRecord(to)) || !hasUnsavedEdits() || confirmDiscard(),
  )
  // another record of the same doctype reuses this route
  onBeforeRouteUpdate(
    (to, from) =>
      to.path === from.path || !hasUnsavedEdits() || confirmDiscard(),
  )

  function confirmDiscard() {
    return new Promise((resolve) => {
      createDialog({
        title: __('Discard unsaved changes?'),
        message: __('Your edits to {0} are not saved.', [getTitle()]),
        onClose: () => resolve(false),
        actions: [
          {
            label: __('Discard'),
            theme: 'red',
            variant: 'solid',
            onClick: ({ close }) => {
              discard()
              resolve(true)
              close()
            },
          },
        ],
      })
    })
  }

  function discard() {
    document.doc = JSON.parse(JSON.stringify(document.originalDoc))
    document.isDirty = false
  }

  return { save }
}
