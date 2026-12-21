import {
  addToForm,
  getOffRows,
  getRow,
  newField,
  removeFromForm,
  rowFromField,
} from './formModel'
import { computed } from 'vue'

export const FORM_SELECTION = { kind: 'form', key: '' }

/*
 * What the editor's card and panel share: the selection, the fields Add field
 * offers, and adding and removing fields. `model` and `selection` are refs;
 * `toRow` makes a row for a field of the doctype; `onRemoved(row)` and
 * `onAdded(row)` let a host react (Settings moves a required field to the hidden values).
 */
export function useFormEditor(model, selection, options) {
  const { catalog, toRow = rowFromField, onRemoved, onAdded } = options

  const pickable = computed(() => {
    if (!model.value) return []
    const rows = getOffRows(model.value)
    const known = new Set(
      model.value.rows.map((row) => row.fieldname || row.key),
    )
    const others = (catalog() ?? [])
      .filter((field) => !known.has(field.fieldname))
      .map(toRow)
    return [...rows, ...others].sort((one, other) =>
      one.label.localeCompare(other.label),
    )
  })

  function select(next) {
    selection.value = { key: '', ...next }
  }

  /* A field picked or made in Add field goes at the end of its column (the first by default), selected. */
  function add({ section, column = 0, field, label, type }) {
    const row = field ? { ...field } : newField(label, type)
    addToForm(model.value, row, section, column)
    select({ kind: 'field', key: row.key })
    onAdded?.(getRow(model.value, row.key))
    // after the picker has given the focus back to its button
    setTimeout(
      () => document.querySelector(`[data-key="${row.key}"]`)?.focus(),
      50,
    )
  }

  function remove(key) {
    const row = getRow(model.value, key)
    if (!removeFromForm(model.value, key)) return
    if (selection.value.key === key) select(FORM_SELECTION)
    onRemoved?.(row)
  }

  return { pickable, select, add, remove }
}
