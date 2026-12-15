import { computed, ref } from 'vue'
import { getAddFieldSpot } from './addFieldSpot'

/**
 * A part's Add field picker (AddFieldPicker), one open at a time under a
 * column's "Add field" button (a section's, in the one-column side panel).
 * That button and a section's, a column's or a field's menu open it; `from` is what opened it (see getAddFieldSpot).
 * A field picked in it lands at the spot and it stays open, the next one
 * landing below that one; a type makes a new field there, selected with its
 * Label to type over, and closes it. `editor` is a useLayoutEditor.
 */
export function useAddField(editor) {
  const from = ref(null)
  const spot = computed(
    () => from.value && getAddFieldSpot(editor.state.sections, from.value),
  )

  function open(target) {
    editor.select.none()
    from.value = target
  }

  function close() {
    from.value = null
  }

  function pickField(fieldname) {
    const at = spot.value
    if (!at) return close()
    editor.addField(fieldname, at.section, at)
    editor.select.none()
    from.value = { fieldname }
  }

  function pickType(type) {
    const at = spot.value
    close()
    if (at) editor.createField(type, at)
  }

  /** Where the 2px line shows: the open picker's spot, else where a click in the panel lands while one of its rows is hovered. */
  const landing = computed(() => {
    if (spot.value) return spot.value
    const section = editor.isPreviewing.value && editor.targetSection.value
    if (!section) return null
    const column = section.columns.length - 1
    return { section, column, row: section.columns[column].fields.length }
  })

  return {
    from,
    spot,
    landing,
    open,
    close,
    pickField,
    pickType,
    /** Whether the picker is open under the button of this section's column `column` (any column without one). */
    isOpenIn: (section, column = null) =>
      spot.value?.section === section &&
      (column === null || spot.value.column === column),
    /** Whether the 2px line is before row `row` of column `column` of `section` (`row` past the last field: its end). */
    isLandingAt: (section, column, row) =>
      landing.value?.section === section &&
      landing.value.column === column &&
      landing.value.row === row,
  }
}
