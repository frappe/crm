// @framework/ui links to frappe/ui, absent in CI; the Group by view imports this.
import { computed } from 'vue'

export function useRowSelection(selection, rows) {
  const isSelected = (name) => selection.value.includes(name)
  return {
    selectAllState: computed(() =>
      selection.value.length && selection.value.length === rows.value.length
        ? 'all'
        : selection.value.length
          ? 'some'
          : 'none',
    ),
    isSelected,
    toggle: (name) => {
      selection.value = isSelected(name)
        ? selection.value.filter((n) => n !== name)
        : [...selection.value, name]
    },
    toggleSelectAll: () => {
      selection.value = selection.value.length
        ? []
        : rows.value.map((row) => row.name)
    },
  }
}
