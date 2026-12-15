import { useLayoutEditor } from '@/components/CustomizeDialog/useLayoutEditor'
import { computed, effectScope, onScopeDispose, shallowReactive } from 'vue'

/**
 * The DocType page's draft of its layouts: one Customize editor
 * (useLayoutEditor) per part opened, kept while the page lives, so a part
 * switch loses nothing. One Save stores every part with changes.
 */
export function useLayoutDraft() {
  const editors = shallowReactive(new Map())
  const scopes = new Map()

  /** The part's editor: the one in the draft, else a new one. */
  function getEditor(part) {
    if (!editors.has(part.key)) {
      // an editor's watchers go with it when the draft drops it
      const scope = effectScope(true)
      editors.set(
        part.key,
        scope.run(() => useLayoutEditor(part)),
      )
      scopes.set(part.key, scope)
    }
    return editors.get(part.key)
  }

  /** The editors with changes, in the order their parts were opened. */
  const changed = computed(() =>
    [...editors.values()].filter((editor) => editor.isDirty.value),
  )
  const isDirty = computed(() => changed.value.length > 0)

  /** Drops every change: the next getEditor starts from what is saved. */
  function discard() {
    for (const scope of scopes.values()) scope.stop()
    scopes.clear()
    editors.clear()
  }
  onScopeDispose(discard)

  /**
   * Saves each part with changes, one after another, and stops at the first
   * the server refuses: `{ saved: [part], failed: { editor, error } | null }`.
   * The parts it did not save load again, since a field change of one part
   * shows in all of them.
   */
  async function save() {
    const saved = []
    for (const editor of changed.value) {
      try {
        await editor.save()
      } catch (error) {
        return { saved, failed: { editor, error } }
      }
      saved.push(editor.part)
    }
    for (const editor of editors.values())
      if (!saved.includes(editor.part)) editor.resource.reload()
    return { saved, failed: null }
  }

  /** The parts with changes as plain data, `{ [part key]: editor snapshot }`, for undo. */
  function snapshot() {
    return Object.fromEntries(
      changed.value.map((editor) => [
        editor.part.key,
        getEditorSnapshot(editor),
      ]),
    )
  }

  /** Puts every open part back as `parts` (a snapshot) has it; a part it leaves out, as saved. */
  function restore(parts) {
    for (const [key, editor] of editors)
      if (editor.loaded.value) restoreEditor(editor, parts[key])
  }

  /** Every part's editor opened so far, in the order opened. */
  const opened = computed(() => [...editors.values()])

  return {
    getEditor,
    opened,
    changed,
    isDirty,
    discard,
    save,
    snapshot,
    restore,
  }
}

// what an editor's draft holds over what it loaded: its layout, and the fields it changed or made
function getEditorSnapshot(editor) {
  const { state, loaded } = editor
  const before = Object.fromEntries(
    loaded.value.fields.map((field) => [
      field.fieldname,
      JSON.stringify(field),
    ]),
  )
  const fields = Object.fromEntries(
    Object.entries(state.fields).filter(
      ([fieldname, field]) => JSON.stringify(field) !== before[fieldname],
    ),
  )
  return clone({
    sections: state.sections,
    tabs: state.tabs,
    newFields: state.newFields,
    isReset: state.isReset,
    fields,
  })
}

function restoreEditor(editor, snapshot) {
  const { state, loaded, selection } = editor
  const saved = loaded.value
  const fields = Object.fromEntries(
    saved.fields.map((field) => [field.fieldname, { ...field }]),
  )
  state.sections = clone(snapshot?.sections ?? saved.sections)
  state.tabs = clone(snapshot?.tabs ?? saved.tabs)
  state.fields = { ...fields, ...clone(snapshot?.fields ?? {}) }
  state.newFields = [...(snapshot?.newFields ?? [])]
  state.isReset = snapshot?.isReset ?? false
  if (!isSelectionShown(state, selection.value)) selection.value = null
}

// a field still in the editor, or a tab or section still in the layout
function isSelectionShown(state, selection) {
  if (selection?.kind === 'field') return selection.fieldname in state.fields
  if (selection?.kind === 'tab')
    return state.tabs.some((tab) => tab.name === selection.name)
  const name =
    selection?.kind === 'column' ? selection.section : selection?.name
  return !selection || state.sections.some((section) => section.name === name)
}

function clone(value) {
  return JSON.parse(JSON.stringify(value))
}
