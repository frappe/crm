import { getScript } from '@/data/script'
import {
  getUserLayout,
  hasUserLayout,
  resetUserLayout,
  saveUserLayout,
} from '@/data/userLayout'
import { replacePageScript, replaceUserLayout } from '@/pageScripts'
import { useEventListener } from '@vueuse/core'
import {
  call,
  dialog,
  frappeRequest,
  getCachedResource,
  toast,
} from 'frappe-ui'
import { computed, nextTick, reactive } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useArrangeModeUrl } from './arrangeModeUrl'
import { LayoutList } from './layoutList'
import { getFootnote, getNotices } from './notices'
import {
  hasOldRow,
  patchOwnLayout,
  readOwnList,
  readTeamLayout,
} from './ownLayout'

const LISTS = ['tabs', 'panelSections', 'quickActions']

const API = 'crm.api.scripts'

/**
 * The Arrange page's edit mode on a doctype's record page. It edits one of
 * two layers of the tab, side panel and quick action layout: the user's own
 * (`scope` 'me', crm.api.page_layout, data/userLayout.js), which every user
 * has, or, for a System Manager who `canChooseScope()`, the team's
 * ('everyone'): the layout keys of the site's Form page script, saved with
 * save_script, the API an agent uses. The page shows the user's own layout
 * on top of the team's; in 'everyone' it shows the team's alone while the
 * mode is open. The source editor (acorn) loads only when edit mode opens.
 * `getItems()` gives `{ tabs, panelSections, quickActions }`, the page's
 * items (customize/pageItems.js); `label` names the page, such as "Deal".
 * The mode is in the URL as `?mode=arrange` (arrangeModeUrl.js): `canOpen()`
 * says whether this user may open it here, and `isReady()` whether the page
 * has what `getItems` reads. `requestOpen()`, the menu's, opens it once
 * `isReady()`; `open()` opens it at once.
 */
export function useCustomizePage({
  doctype,
  document,
  getItems,
  label,
  canOpen = () => true,
  canChooseScope = () => false,
  isReady = () => true,
}) {
  const userLayout = getUserLayout(doctype)
  const state = reactive({
    isOpen: false,
    isLoading: false,
    isSaving: false,
    scope: 'me',
    isCode: false,
    hasLayout: false,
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
  const hasOwnLayout = computed(() => hasUserLayout(userLayout.data))
  const notices = computed(() => getNotices(state, label))
  const footnote = computed(() => getFootnote(state))

  async function open() {
    if (state.isOpen || state.isLoading) return
    if (await load('me')) state.isOpen = true
  }

  // reads the scope's layer and the page as it draws with it; false when it could not
  async function load(scope) {
    state.isLoading = true
    try {
      const isTeam = scope === 'everyone'
      const [{ readLayout }, context] = await Promise.all([
        loadSourceEditor(),
        isTeam ? getContext() : null,
      ])
      // the team's layout shows alone while it is edited
      if (isTeam || state.scope === 'everyone') {
        showOwnLayout(!isTeam)
        await nextTick()
      }
      Object.assign(
        state,
        isTeam
          ? getTeamState(readLayout(context.script?.script), context)
          : getOwnState(readLayout),
        { scope, problems: [] },
      )
      return true
    } catch (error) {
      if (scope === 'everyone' && state.scope === 'me') showOwnLayout(true)
      toast.error(getMessage(error, __('Could not open the page layout')))
      return false
    } finally {
      state.isLoading = false
    }
  }

  function getTeamState(read, context) {
    const items = getItems()
    return {
      isCode: read.isCode,
      hasLayout: LISTS.some(
        (list) => read[list].order || Object.keys(read[list].items).length,
      ),
      hasOldScript: context.other_scripts.some(
        (row) => row.format === 'old' && row.enabled,
      ),
      script: context.script,
      ...Object.fromEntries(
        LISTS.map((list) => [list, new LayoutList(items[list], read[list])]),
      ),
    }
  }

  function getOwnState(readLayout) {
    const rows = getScript(doctype, 'Form').scripts.data || []
    const team = readTeamLayout(rows, readLayout)
    const items = getItems()
    const own = userLayout.data
    return {
      isCode: false,
      hasLayout: hasOwnLayout.value,
      hasOldScript: hasOldRow(rows),
      script: null,
      ...Object.fromEntries(
        LISTS.map((list) => [
          list,
          new LayoutList(
            items[list],
            readOwnList(own, list, team[list]),
            team[list],
          ),
        ]),
      ),
    }
  }

  /** Edits the other layer; unsaved changes are lost, after a confirm. */
  function setScope(scope) {
    if (scope === state.scope || state.isLoading) return
    const change = () => load(scope)
    if (isDirty.value) confirmDiscard(change)
    else change()
  }

  function close() {
    if (state.scope === 'everyone') showOwnLayout(true)
    Object.assign(state, {
      isOpen: false,
      scope: 'me',
      ...Object.fromEntries(LISTS.map((list) => [list, null])),
    })
  }

  function cancel(onKeep) {
    if (!isDirty.value) return close()
    confirmDiscard(close, onKeep)
  }

  function save() {
    const changes = Object.fromEntries(
      LISTS.map((list) => [list, state[list].changes]),
    )
    if (state.scope === 'me')
      return saveOwn(patchOwnLayout(userLayout.data, changes))
    return write((source, editor) => editor.patchLayout(source, changes))
  }

  function reset() {
    if (state.scope === 'me') return resetOwn()
    return write((source, editor) => editor.resetLayout(source))
  }

  async function saveOwn(layout) {
    state.isSaving = true
    const previous = userLayout.data || {}
    try {
      const saved = await saveUserLayout(doctype, layout)
      close()
      showOwnLayout(true, saved)
      toast.success(__('{0} page saved for you', [label]), {
        duration: 8000,
        action: { label: __('Undo'), onClick: () => restoreOwn(previous) },
      })
    } catch (error) {
      toast.error(getMessage(error, __('Could not save the page layout')))
    } finally {
      state.isSaving = false
    }
  }

  /** Removes the user's own layout, so the page shows the team's; a toast can undo it. */
  async function resetOwn() {
    const previous = userLayout.data || {}
    state.isSaving = true
    try {
      await resetUserLayout(doctype)
      close()
      showOwnLayout(true, {})
      toast.success(__('{0} page shows the team layout', [label]), {
        duration: 8000,
        action: { label: __('Undo'), onClick: () => restoreOwn(previous) },
      })
    } catch (error) {
      toast.error(getMessage(error, __('Could not reset your layout')))
    } finally {
      state.isSaving = false
    }
  }

  async function restoreOwn(layout) {
    try {
      const saved = await saveUserLayout(doctype, layout)
      showOwnLayout(true, saved)
      toast.success(__('{0} page is back as it was', [label]))
    } catch (error) {
      toast.error(getMessage(error, __('Could not undo the change')))
    }
  }

  // the page with the user's own layout on top, or without it
  function showOwnLayout(isShown, layout = userLayout.data) {
    replaceUserLayout(doctype, document, isShown ? layout : {})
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
    const message = hasOwnLayout.value
      ? __('Saved for everyone. You see your own layout.')
      : __('{0} page saved for everyone', [label])
    toast.success(message, {
      duration: 8000,
      action: {
        label: __('Undo'),
        onClick: () => undo(name, previous ?? editor.resetLayout(next)),
      },
    })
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
    hasOwnLayout,
    canChooseScope,
    notices,
    footnote,
    open,
    requestOpen,
    setScope,
    cancel,
    save,
    reset,
    resetOwn,
  }
}

function loadSourceEditor() {
  return import('@/pageScripts/layoutSource')
}

function getMessage(error, fallback) {
  return error?.messages?.[0] || error?.message || fallback
}
