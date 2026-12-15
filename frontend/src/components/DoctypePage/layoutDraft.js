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

  return { getEditor, changed, isDirty, discard, save }
}
