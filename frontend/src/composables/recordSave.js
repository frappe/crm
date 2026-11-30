import { createDialog } from '@/utils/dialogs'
import { useEventListener } from '@vueuse/core'
import { nextTick } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'

/**
 * A desktop record page's Save: Mod+S saves, and leaving or reloading the page
 * with unsaved edits asks first. `isActive()` is false where the page saves
 * otherwise (a phone's Discard / Save bar) or has no record yet.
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
    const isModS =
      (event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's'
    if (!isModS || !isActive()) return
    event.preventDefault()
    save()
  })

  const hasUnsavedEdits = () => isActive() && Boolean(document.isDirty)

  useEventListener(window, 'beforeunload', (event) => {
    if (hasUnsavedEdits()) event.preventDefault()
  })

  onBeforeRouteLeave(() => !hasUnsavedEdits() || confirmDiscard())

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
