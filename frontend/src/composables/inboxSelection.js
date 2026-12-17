import { useBackClose } from '@/composables/phone'
import { isPhone } from '@/composables/phoneLayout'
import { useLongPress } from '@/composables/useLongPress'
import { ref, watch } from 'vue'

/**
 * The Inbox list's Select mode on a phone. A long-press on a row (an element
 * with `data-item` inside `area`) starts it with that row picked; while
 * selecting, a long-press ticks a row as a tap does. Back, unticking the last
 * row or a change of `listKey()` (another folder or filter) ends it; rows that
 * leave `rows` leave the selection.
 */
export function usePhoneSelection(area, rows, listKey) {
  const selecting = ref(false)
  const selection = ref([])

  useLongPress(area, (event) => {
    const name = event.target.closest?.('[data-item]')?.dataset.item
    if (!name || !isPhone.value) return
    if (!selecting.value) {
      selecting.value = true
      selection.value = [name]
      return
    }
    selection.value = selection.value.includes(name)
      ? selection.value.filter((one) => one !== name)
      : [...selection.value, name]
  })

  function stopSelecting() {
    selecting.value = false
    selection.value = []
  }

  useBackClose(() => selecting.value, stopSelecting)
  watch(rows, () => {
    const names = new Set(rows.value.map((row) => row.name))
    selection.value = selection.value.filter((name) => names.has(name))
  })
  watch(
    selection,
    (names) => selecting.value && !names.length && stopSelecting(),
  )
  watch(listKey, stopSelecting)

  return { selecting, selection, stopSelecting }
}
