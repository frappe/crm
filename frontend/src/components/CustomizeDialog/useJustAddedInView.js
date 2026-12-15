import { nextTick, watch } from 'vue'

/** Scrolls what was just added into view: the field a click added (`editor.justAdded`), or the new section whose name is being typed (`editor.renaming`). */
export function useJustAddedInView(editor) {
  const scrollTo = async (selector) => {
    await nextTick()
    document
      .querySelector(selector)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }
  watch(
    () => editor.justAdded.value,
    (fieldname) =>
      fieldname && scrollTo(`[data-fieldname="${CSS.escape(fieldname)}"]`),
  )
  watch(
    () => editor.renaming.value,
    (section) =>
      section && scrollTo(`[data-section-name="${CSS.escape(section)}"]`),
  )
}
