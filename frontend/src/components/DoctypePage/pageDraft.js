import { computed } from 'vue'
import { useDraftHistory } from './draftHistory'
import { useLayoutDraft } from './layoutDraft'
import { useSettingsDraft } from './settingsDraft'

/**
 * The DocType page's one draft: every part's layout (layoutDraft.js) and the
 * settings (settingsDraft.js), with one undo stack over both and one Save.
 */
export function usePageDraft(doctype, pageResource, mode = null) {
  const layouts = useLayoutDraft(mode)
  const settings = useSettingsDraft(doctype, pageResource, mode)
  const history = useDraftHistory({
    read: () => ({
      layouts: layouts.snapshot(),
      settings: settings.snapshot(),
    }),
    write: (snapshot) => {
      layouts.restore(snapshot.layouts)
      settings.restore(snapshot.settings)
    },
  })
  const isDirty = computed(
    () => layouts.isDirty.value || settings.isDirty.value,
  )

  /** Drops every change, and the steps to undo. */
  function discard() {
    layouts.discard()
    settings.discard()
    history.clear()
  }

  /**
   * Saves the settings, then each part with changes, and stops at the first
   * refusal: `{ saved: [title], failed: { settings: true, error } |
   * { editor, error } | null, written: [path] }`, `written` the app files a
   * Design save wrote. What it saved has no steps to undo.
   */
  async function save() {
    const saved = []
    const written = []
    if (settings.isDirty.value) {
      try {
        await settings.save()
      } catch (error) {
        return { saved, failed: { settings: true, error }, written }
      }
      saved.push(__('Settings'))
      written.push(...settings.written.value)
    }
    const result = await layouts.save()
    saved.push(...result.saved.map((part) => part.title))
    written.push(...result.written)
    if (!result.failed) history.clear()
    return { saved, failed: result.failed, written: [...new Set(written)] }
  }

  return { layouts, settings, history, isDirty, discard, save }
}
