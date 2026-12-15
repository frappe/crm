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
  hasOwnNames,
  patchOwnLayout,
  readOwnList,
  readTeamLayout,
  withoutOwnNames,
} from './ownLayout'

const LISTS = ['tabs', 'panelSections', 'quickActions']
// the lists whose items take a label and an icon
const NAMED_LISTS = ['tabs', 'quickActions']

const API = 'crm.api.customize'

/**
 * The Arrange page's edit mode on a doctype's record page. It edits one of
 * two layers of the tab, side panel and quick action layout: the user's own
 * (`scope` 'me', crm.api.record.ui, data/userLayout.js), which every user
 * has, or, for a System Manager who `canChooseScope()`, the team's
 * ('everyone'): the layout keys of the site's Form page script, saved with
 * save_script, the API an agent uses. The page shows the user's own layout
 * on top of the team's; in 'everyone' it shows the team's alone while the
 * mode is open. The source editor (acorn) loads only when edit mode opens.
 * `getItems()` gives `{ tabs, panelSections, quickActions }`, the page's
 * items (customize/pageItems.js).
 * The mode is in the URL as `?mode=arrange` (arrangeModeUrl.js): `canOpen()`
 * says whether this user may open it here, and `isReady()` whether the page
 * has what `getItems` reads. `requestOpen()`, the menu's, opens it once
 * `isReady()`; `open()` opens it at once. The notices' Open script calls
 * `openScript(name)` when `canOpenScript()`.
 */
export function useCustomizePage({
  doctype,
  document,
  getItems,
  canOpen = () => true,
  canChooseScope = () => false,
  isReady = () => true,
  openScript = null,
  canOpenScript = () => false,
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
  const notices = computed(() =>
    getNotices(state, canOpenScript() ? openScript : null),
  )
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
      const [editor, context] = await Promise.all([
        loadSourceEditor(),
        isTeam ? getContext() : null,
      ])
      // the team's layout shows alone while it is edited
      if (isTeam || state.scope === 'everyone') {
        showOwnLayout(!isTeam)
        await nextTick()
      }
      const bases = isTeam
        ? await getTeamBases(editor, context.script)
        : await getOwnBases()
      Object.assign(
        state,
        isTeam
          ? getTeamState(
              editor.readLayout(context.script?.script),
              context,
              bases,
            )
          : getOwnState(editor.readLayout, bases),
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

  // the names and icons the page gives the tabs and quick actions without
  // the user's own: drawn once without them, then with them again, in the
  // same task, so nothing paints in between
  async function getOwnBases() {
    const own = userLayout.data
    if (!hasOwnNames(own)) return {}
    showOwnLayout(true, withoutOwnNames(own))
    await nextTick()
    const bases = getNames(getItems())
    showOwnLayout(true)
    await nextTick()
    return bases
  }

  // the same without the names and icons the team's script gives them
  async function getTeamBases(editor, script) {
    const source = script?.script
    const plain = source && editor.resetNames(source)
    if (!source || plain === source) return {}
    await replacePageScript(doctype, document, {
      name: script.name,
      source: plain,
    })
    await nextTick()
    const bases = getNames(getItems())
    await replacePageScript(doctype, document, { name: script.name, source })
    await nextTick()
    return bases
  }

  function getTeamState(read, context, bases) {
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
        LISTS.map((list) => [
          list,
          new LayoutList(
            items[list],
            read[list],
            null,
            getOptions(list, bases),
          ),
        ]),
      ),
    }
  }

  function getOwnState(readLayout, bases) {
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
            getOptions(list, bases),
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
      toast.success(__('Page saved for you'), {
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
      toast.success(__('Page shows the team layout'), {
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
      toast.success(__('Page is back as it was'))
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
      : __('Page saved for everyone')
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
      toast.success(__('Page is back as it was'))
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

  // asks before the changes are lost: "Your 3 changes to this page will be lost."
  function confirmDiscard(onConfirm, onCancel = () => {}) {
    dialog.confirm({
      title: __('Discard changes?'),
      message:
        changeCount.value === 1
          ? __('Your change to this page will be lost.')
          : __('Your {0} changes to this page will be lost.', [
              changeCount.value,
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

  /** The page drew its items again (a Customize dialog saved): an open mode shows their new details. */
  function refreshItems() {
    if (!state.isOpen) return
    const items = getItems()
    for (const list of LISTS) state[list]?.refreshItems(items[list])
  }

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
    refreshItems,
  }
}

function getOptions(list, bases) {
  return { bases: bases[list] || {}, hasNames: NAMED_LISTS.includes(list) }
}

// `{ tabs, quickActions }`, each `{ name: { label, icon } }`, from the page's items
function getNames(items) {
  return Object.fromEntries(
    NAMED_LISTS.map((list) => [
      list,
      Object.fromEntries(
        items[list].map((item) => [
          item.name,
          { label: item.label, icon: item.icon },
        ]),
      ),
    ]),
  )
}

function loadSourceEditor() {
  return import('@/pageScripts/layoutSource')
}

function getMessage(error, fallback) {
  return error?.messages?.[0] || error?.message || fallback
}
