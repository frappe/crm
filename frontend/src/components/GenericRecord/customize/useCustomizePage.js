import { replacePageScript } from '@/pageScripts'
import { useEventListener } from '@vueuse/core'
import {
  call,
  dialog,
  frappeRequest,
  getCachedResource,
  toast,
} from 'frappe-ui'
import { computed, reactive } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { LayoutList } from './layoutList'
import { getFootnote, getNotices } from './notices'

const API = 'crm.api.scripts'

/**
 * The Customize page's edit mode on a doctype's record page: it reads the
 * site's Form page script, edits its tab and side panel layout keys, and saves
 * them with save_script, the API an agent uses. The source editor (acorn)
 * loads only when edit mode opens. `getItems()` gives `{ tabs, panelSections }`,
 * the page's items (customize/pageItems.js); `label` names the page in toasts.
 */
export function useCustomizePage({ doctype, document, getItems, label }) {
  const state = reactive({
    isOpen: false,
    isLoading: false,
    isSaving: false,
    isCode: false,
    hasSiteLayout: false,
    hasOldScript: false,
    script: null,
    tabs: null,
    panelSections: null,
    problems: [],
  })
  const isDirty = computed(() =>
    Boolean(state.tabs?.isDirty || state.panelSections?.isDirty),
  )
  const notices = computed(() => getNotices(state, label))
  const footnote = computed(() => getFootnote(state))

  async function open() {
    if (state.isOpen || state.isLoading) return
    state.isLoading = true
    try {
      const [{ readLayout }, context] = await Promise.all([
        loadSourceEditor(),
        getContext(),
      ])
      const read = readLayout(context.script?.script)
      const items = getItems()
      Object.assign(state, {
        isCode: read.isCode,
        hasSiteLayout: [read.tabs, read.panelSections].some(
          (list) => list.order || list.hidden.length,
        ),
        hasOldScript: context.other_scripts.some(
          (row) => row.format === 'old' && row.enabled,
        ),
        script: context.script,
        tabs: new LayoutList(items.tabs, read.tabs),
        panelSections: new LayoutList(items.panelSections, read.panelSections),
        problems: [],
        isOpen: true,
      })
    } catch (error) {
      toast.error(getMessage(error, __('Could not open the page layout')))
    } finally {
      state.isLoading = false
    }
  }

  function close() {
    Object.assign(state, { isOpen: false, tabs: null, panelSections: null })
  }

  function cancel() {
    if (!isDirty.value) return close()
    confirmDiscard(close)
  }

  function save() {
    const changes = {
      tabs: state.tabs.changes,
      panelSections: state.panelSections.changes,
    }
    return write((source, editor) => editor.patchLayout(source, changes))
  }

  function reset() {
    return write((source, editor) => editor.resetLayout(source))
  }

  // edits the newest source, as another admin may have saved since it opened
  async function write(edit) {
    state.isSaving = true
    state.problems = []
    try {
      const editor = await loadSourceEditor()
      const previous = (await getContext()).script?.script ?? null
      const next = edit(previous, editor)
      if (next === previous) return close()
      const result = await saveScript(next)
      if (!result.saved) {
        state.problems = result.problems.filter((p) => p.level === 'error')
        return
      }
      close()
      await showScript(result.name, next)
      toast.success(
        __('{0} page saved. Everyone sees it on their next open.', [label]),
        {
          duration: 8000,
          action: {
            label: __('Undo'),
            onClick: () =>
              undo(result.name, previous ?? editor.resetLayout(next)),
          },
        },
      )
    } catch (error) {
      if (error?.name === 'LayoutCodeError')
        state.problems = [
          {
            message: __(
              'The script changed in the meantime. Cancel and open Customize page again.',
            ),
          },
        ]
      else toast.error(getMessage(error, __('Could not save the page layout')))
    } finally {
      state.isSaving = false
    }
  }

  // saves the source from before the save back, to the row the save wrote
  async function undo(name, source) {
    try {
      const result = await saveScript(source)
      if (!result.saved) throw new Error(result.problems[0]?.message)
      await showScript(result.name, source)
      toast.success(__('{0} page is back as it was', [label]))
    } catch (error) {
      toast.error(getMessage(error, __('Could not undo the change')))
    }
  }

  // this page draws the saved script now; the next record that opens loads it
  async function showScript(name, source) {
    getCachedResource(['Form Scripts', doctype, 'Form'])?.reload()
    await replacePageScript(doctype, document, { name, source })
  }

  function getContext() {
    return frappeRequest({
      url: `/api/method/${API}.get_script_context`,
      method: 'GET',
      params: { doctype, view: 'Form' },
    })
  }

  function saveScript(script) {
    return call(`${API}.save_script`, { doctype, view: 'Form', script })
  }

  useEventListener(window, 'beforeunload', (event) => {
    if (state.isOpen && isDirty.value) event.preventDefault()
  })
  onBeforeRouteLeave(() => {
    if (!state.isOpen || !isDirty.value) return true
    return new Promise((resolve) =>
      confirmDiscard(
        () => resolve(true),
        () => resolve(false),
      ),
    )
  })

  return { state, isDirty, notices, footnote, open, cancel, save, reset }
}

function loadSourceEditor() {
  return import('@/pageScripts/layoutSource')
}

function confirmDiscard(onConfirm, onCancel = () => {}) {
  dialog.confirm({
    title: __('Discard your changes?'),
    message: __('The page layout you changed is not saved.'),
    confirmLabel: __('Discard'),
    cancelLabel: __('Keep editing'),
    theme: 'red',
    onConfirm,
    onCancel,
  })
}

function getMessage(error, fallback) {
  return error?.messages?.[0] || error?.message || fallback
}
