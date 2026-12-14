import { nextTick, watch } from 'vue'

/** Scrolls the field a click just added (`editor.justAdded`) into view. */
export function useJustAddedInView(editor) {
  watch(
    () => editor.justAdded.value,
    async (fieldname) => {
      if (!fieldname) return
      await nextTick()
      document
        .querySelector(`[data-fieldname="${CSS.escape(fieldname)}"]`)
        ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    },
  )
}
