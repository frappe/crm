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
import { useArrangeModeUrl } from './arrangeModeUrl'
import { LayoutList } from './layoutList'
import { getFootnote, getNotices } from './notices'

const LISTS = ['tabs', 'panelSections', 'quickActions']

const API = 'crm.api.scripts'

/**
 * The Arrange page's edit mode on a doctype's record page: it reads the
 * site's Form page script, edits its tab, side panel and quick action layout
 * keys, and saves them with save_script, the API an agent uses. The source
 * editor (acorn) loads only when edit mode opens. `getItems()` gives `{ tabs,
 * panelSections, quickActions }`, the page's items (customize/pageItems.js);
 * `label` names the page, such as "Deal". The mode is in the URL as
 * `?mode=arrange` (arrangeModeUrl.js): `canOpen()` says whether this user
 * may open it here, and `isReady()` whether the page has what `getItems`
 * reads. `requestOpen()`, the menu's, opens it once `isReady()`; `open()`
 * opens it at once.
 */
export function useCustomizePage({
  doctype,
  document,
  getItems,
  label,
  canOpen = () => true,
  isReady = () => true,
}) {
  const state = reactive({
    isOpen: false,
    isLoading: false,
    isSaving: false,
    isCode: false,
    // while Flow works on the layout: no hand change, no Save
    isLocked: false,
    hasSiteLayout: false,
    hasOldScript: false,
    script: null,
    tabs: null,
    panelSections: null,
    quickActions: null,
    problems: [],
  })
  const changeCount = computed(() =>
    LISTS.reduce((count, list) => count + (state[list]?.changeCount || 0), 0),
  )
  const isDirty = computed(() => changeCount.value > 0)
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
        hasSiteLayout: LISTS.some(
          (list) => read[list].order || Object.keys(read[list].items).length,
        ),
        hasOldScript: context.other_scripts.some(
          (row) => row.format === 'old' && row.enabled,
        ),
        script: context.script,
        ...Object.fromEntries(
          LISTS.map((list) => [list, new LayoutList(items[list], read[list])]),
        ),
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
    Object.assign(state, {
      isOpen: false,
      isLocked: false,
      ...Object.fromEntries(LISTS.map((list) => [list, null])),
    })
  }

  function cancel(onKeep) {
    if (!isDirty.value) return close()
    confirmDiscard(close, onKeep)
  }

  /** Leaves edit mode, asking first when there are changes, then runs `then`. */
  function leave(then) {
    const closeThen = () => {
      close()
      then()
    }
    if (!isDirty.value) return closeThen()
    confirmDiscard(closeThen)
  }

  function setLocked(isLocked) {
    state.isLocked = isLocked
    for (const list of LISTS) if (state[list]) state[list].isLocked = isLocked
  }

  /** The script as Save would write it now: the site's script with the changes. */
  function getScript(editor) {
    return editor.patchLayout(state.script?.script ?? null, getChanges())
  }

  function getChanges() {
    return Object.fromEntries(LISTS.map((list) => [list, state[list].changes]))
  }

  function save() {
    const changes = getChanges()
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
      await finishSave(result.name, next, previous, editor)
    } catch (error) {
      if (error?.name === 'LayoutCodeError')
        state.problems = [
          {
            message: __(
              'The script changed in the meantime. Cancel and open Arrange page again.',
            ),
          },
        ]
      else toast.error(getMessage(error, __('Could not save the page layout')))
    } finally {
      state.isSaving = false
    }
  }

  async function finishSave(name, next, previous, editor) {
    close()
    await showScript(name, next)
    toast.success(__('{0} page saved for everyone', [label]), {
      duration: 8000,
      action: {
        label: __('Undo'),
        onClick: () => undo(name, previous ?? editor.resetLayout(next)),
      },
    })
  }

  /**
   * Ends edit mode after a save made elsewhere, as when Flow saved the
   * script once the user approved: the page shows it, with Undo.
   */
  async function takeSave(name, script) {
    const editor = await loadSourceEditor()
    await finishSave(name, script, state.script?.script ?? null, editor)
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

  // asks before the changes are lost: "Your 3 changes to the Deal page will be lost."
  function confirmDiscard(onConfirm, onCancel = () => {}) {
    dialog.confirm({
      title: __('Discard changes?'),
      message:
        changeCount.value === 1
          ? __('Your change to the {0} page will be lost.', [label])
          : __('Your {0} changes to the {1} page will be lost.', [
              changeCount.value,
              label,
            ]),
      confirmLabel: __('Discard'),
      cancelLabel: __('Keep editing'),
      theme: 'red',
      onConfirm,
      onCancel,
    })
  }

  const { requestOpen } = useArrangeModeUrl({
    isOpen: () => state.isOpen,
    canOpen,
    isReady,
    open,
    leave: cancel,
  })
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

  return {
    state,
    isDirty,
    changeCount,
    notices,
    footnote,
    open,
    requestOpen,
    cancel,
    leave,
    save,
    reset,
    setLocked,
    getScript,
    takeSave,
  }
}

function loadSourceEditor() {
  return import('@/pageScripts/layoutSource')
}

function getMessage(error, fallback) {
  return error?.messages?.[0] || error?.message || fallback
}
