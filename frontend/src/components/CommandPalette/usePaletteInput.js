import { computed, nextTick, ref, watch } from 'vue'
import router from '@/router'
import { askFlow } from '@/components/FlowChat/askFlow'
import {
  backCommandPalette,
  clearCommandPaletteScope,
  closeCommandPalette,
  commandPaletteDepth,
  commandPaletteItems,
  commandPaletteLoading,
  commandPaletteOpen,
  commandPaletteQuery,
  commandPaletteScope,
  commandPaletteSearching,
  getCommandPaletteJump,
  isCommandPaletteAtStart,
  runCommandPaletteItem,
} from '@/composables/useCommandPalette'
import LucideLoaderCircle from '~icons/lucide/loader-circle'
import LucideSearch from '~icons/lucide/search'
import LucideSearchX from '~icons/lucide/search-x'

/**
 * The search field and list state the desktop dialog and the phone layer
 * share. `highlightFirst`: a level or scope opens on its first row highlighted,
 * for the keyboard; a phone has none, as a blur would pick it.
 */
export function usePaletteInput({ highlightFirst = false } = {}) {
  const inputRef = ref(null)
  const listArea = ref(null)
  // the pinned row is first to pick while the records load: Enter runs it only
  // once the user went to it
  const navigated = ref(false)

  // Never re-key the Combobox: headlessui selects the active option on blur.
  watch(
    [
      commandPaletteOpen,
      commandPaletteDepth,
      commandPaletteScope,
      () => askFlow.open,
    ],
    () =>
      nextTick(() => {
        focusInput()
        if (highlightFirst) highlightFirstRow()
        // a new level's list starts at its top, not where the last one was scrolled
        if (!askFlow.open)
          listArea.value?.viewportElement?.scrollTo?.({ top: 0 })
      }),
    { immediate: true },
  )

  function focusInput() {
    const input = inputRef.value?.$el
    if (!input || askFlow.open) return
    input.value = commandPaletteQuery.value
    input.focus()
  }

  // Enter on a row closes headlessui's list, so a level or scope it opened
  // would show no highlighted row: Down opens the list again on its first row
  function highlightFirstRow() {
    const input = inputRef.value?.$el
    const state = input?.closest('.crm-command-palette')?.dataset
      .headlessuiState
    if (askFlow.open || state == null || state.includes('open')) return
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown' }))
  }

  const isBusy = computed(
    () => commandPaletteLoading.value || commandPaletteSearching.value,
  )

  const emptyIcon = computed(() => {
    if (isBusy.value) return LucideLoaderCircle
    return commandPaletteQuery.value ? LucideSearchX : LucideSearch
  })

  const emptyMessage = computed(() => {
    if (commandPaletteLoading.value) return __('Loading...')
    if (commandPaletteSearching.value) return __('Searching...')
    return commandPaletteQuery.value
      ? __('No results for "{0}"', [commandPaletteQuery.value])
      : __('Type to search')
  })

  const askRow = computed(() =>
    commandPaletteItems.value.find((item) => item.id === 'ask-flow'),
  )

  // a level's letter (Go to's) runs its row at once
  function onInput(event) {
    navigated.value = false
    const jump = getCommandPaletteJump(event.target.value)
    if (jump) return runCommandPaletteItem(jump)
    commandPaletteQuery.value = event.target.value
  }

  function clearQuery() {
    commandPaletteQuery.value = ''
    const input = inputRef.value?.$el
    if (input) input.value = ''
  }

  function clearTypedText() {
    if (!commandPaletteQuery.value) return false
    clearQuery()
    return true
  }

  // on empty text: out of a drill-down level, else out of the scope
  function onBackspace(event) {
    if (event.currentTarget.value) return
    if (commandPaletteDepth.value) backCommandPalette()
    else if (!clearCommandPaletteScope()) return
    event.preventDefault()
  }

  // a drill-down level, then the scope, then the typed text, before the palette
  // closes; headlessui would empty the input but keep the text's rows. The
  // level or scope a key opened it on (`/`, G, ?) is its start: Esc closes
  // there. Closing is ours: headlessui prevents the Esc that closes its open
  // list, so the dialog would take only a second Esc.
  function onEscape(event) {
    const stepped =
      (!isCommandPaletteAtStart() &&
        (backCommandPalette() || clearCommandPaletteScope())) ||
      clearTypedText()
    event.preventDefault()
    event.stopPropagation()
    if (!stepped) closeCommandPalette()
  }

  return {
    inputRef,
    listArea,
    navigated,
    focusInput,
    isBusy,
    emptyIcon,
    emptyMessage,
    askRow,
    onInput,
    clearQuery,
    onBackspace,
    onEscape,
  }
}

// Records shown while the typed text's own answer loads; a lone "Searching" row spins itself.
export function isRefreshing(group) {
  return (
    (group.name ?? group.title) === 'Records' &&
    commandPaletteSearching.value &&
    !group.items.some((item) => item.spin)
  )
}

/**
 * Listen in the capture phase on the Combobox: headlessui runs the highlighted
 * row when its input loses focus, as on a switch to another tab or window.
 * A row runs only on Enter or a click.
 */
export function keepRowOnBlur(event) {
  event.stopPropagation()
}

/** A row with a route is a link to it. */
export function hrefOf(command) {
  return command.to ? router.resolve(command.to).href : ''
}
