import { computed, nextTick, ref, watch } from 'vue'

/**
 * Undo and redo over a draft: a stack of snapshots. `read()` gives the draft as
 * plain data, `write(data)` puts it back. Every change to what `read()` gives
 * is a step; changes within `mergeWithin` ms (typing a label) are one step.
 */
export function useDraftHistory({
  read,
  write,
  limit = 100,
  mergeWithin = 800,
}) {
  const key = computed(() => JSON.stringify(read()))
  const undoStack = ref([])
  const redoStack = ref([])
  let current = key.value
  let lastStep = 0
  let isApplying = false

  watch(key, (next) => {
    if (isApplying || next === current) return
    const now = Date.now()
    if (now - lastStep >= mergeWithin)
      undoStack.value = [...undoStack.value, current].slice(-limit)
    lastStep = now
    redoStack.value = []
    current = next
  })

  // a write's own changes are no step; what it settles to is the new current
  async function apply(snapshot) {
    isApplying = true
    write(JSON.parse(snapshot))
    await nextTick()
    current = key.value
    lastStep = 0
    isApplying = false
  }

  function undo() {
    if (!undoStack.value.length) return
    redoStack.value = [...redoStack.value, current]
    const target = undoStack.value.at(-1)
    undoStack.value = undoStack.value.slice(0, -1)
    return apply(target)
  }

  function redo() {
    if (!redoStack.value.length) return
    undoStack.value = [...undoStack.value, current]
    const target = redoStack.value.at(-1)
    redoStack.value = redoStack.value.slice(0, -1)
    return apply(target)
  }

  /** Forgets every step: after a save or a discard. */
  async function clear() {
    isApplying = true
    await nextTick()
    undoStack.value = []
    redoStack.value = []
    current = key.value
    lastStep = 0
    isApplying = false
  }

  return {
    canUndo: computed(() => undoStack.value.length > 0),
    canRedo: computed(() => redoStack.value.length > 0),
    undo,
    redo,
    clear,
  }
}
