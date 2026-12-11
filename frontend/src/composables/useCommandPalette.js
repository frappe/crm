import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import { createHashLayer } from '@/composables/hashLayer'
import { checkedFirst, groupCommands } from '@/utils/commandPalette'
import { SEARCH_HASH } from '@/utils/layerHash'
import { toast } from 'frappe-ui'

const searchLayer = createHashLayer(SEARCH_HASH)

/** True while the URL hash is "#search"; setting it opens or closes the palette. */
export const commandPaletteOpen = computed({
  get: () => searchLayer.isOpen.value,
  set: (open) => (open ? openCommandPalette() : closeCommandPalette()),
})
export const commandPaletteQuery = ref('')
// the doctype a search is narrowed to, held with the query
export const commandPaletteScope = ref(null)

const commandProvider = shallowRef(() => [])
const contextualProvider = shallowRef(() => [])
const stack = shallowRef([])
export const commandPaletteLoading = ref(false)
// true while the Records rows shown are not yet the typed text's own
export const commandPaletteSearching = ref(false)
// the close spelling the Records rows hold when the typed text found none, else null
export const commandPaletteCorrection = ref(null)
// true until the first answer for no text (Recent, Upcoming) has landed
export const commandPaletteWarming = ref(false)
let previousFocus = null
// the scope and level a key opened the palette on (`/`, G): Esc closes from there
let openedOn = { depth: 0, scope: null }

export const commandPaletteDepth = computed(() => stack.value.length)
export const commandPaletteBreadcrumbs = computed(() =>
  stack.value.map((level) => level.title),
)
/** The open drill-down level (`title`, `commands`, `placeholder`), or null. */
export const commandPaletteLevel = computed(() => stack.value.at(-1) || null)

// a level's `match(commands, query)` picks the rows to rank, so a long level draws only a few;
// a `live()` level's rows follow data that lands after it opened
const currentCommands = computed(() => {
  const level = stack.value.at(-1)
  if (!level) return commandProvider.value()
  const commands = level.live ? level.live() : level.commands
  return level.match
    ? level.match(commands, commandPaletteQuery.value)
    : commands
})

export const commandPaletteGroups = computed(() => {
  const listed = currentCommands.value.filter((command) => !command.pinned)
  return groupCommands(listed, commandPaletteQuery.value)
})

/** Rows drawn under the scrolling list, in their own order. */
export const commandPalettePinned = computed(() =>
  currentCommands.value.filter((command) => command.pinned),
)

export const commandPaletteItems = computed(() => [
  ...commandPaletteGroups.value.flatMap((group) => group.items),
  ...commandPalettePinned.value,
])

export function setCommandPaletteProvider(provider) {
  commandProvider.value = provider
}

export function setCommandPaletteContext(provider) {
  contextualProvider.value = provider || (() => [])
}

export function getCommandPaletteContext() {
  // A half-loaded page must not take the whole palette down with it.
  try {
    return contextualProvider.value() || []
  } catch (error) {
    console.error('Command palette context failed', error)
    return []
  }
}

export function useCommandPaletteContext(provider) {
  setCommandPaletteContext(provider)
  onBeforeUnmount(() => {
    if (contextualProvider.value === provider) setCommandPaletteContext()
  })
}

/** Opens the palette over the current route, with no text or scope; resolves once "#search" is in the URL. */
export function openCommandPalette() {
  return openCommandPaletteOn()
}

/**
 * Opens the palette already narrowed to `scope`, or on the level `command`
 * opens (as openChildren), so its first frame is that one.
 */
export async function openCommandPaletteOn({ scope = null, command } = {}) {
  const commands = command ? checkedFirst(await command.children()) : null
  stack.value = []
  commandPaletteQuery.value = ''
  commandPaletteScope.value = scope
  if (command) openCommandPaletteLevel(command, commands)
  openedOn = { depth: stack.value.length, scope }
  if (commandPaletteOpen.value) return
  previousFocus = document.activeElement
  await searchLayer.open()
}

/**
 * Closes the palette; the route under it stays as it is. Resolves once the
 * URL has left "#search", so a command that navigates or reads the URL runs after.
 */
export function closeCommandPalette() {
  return searchLayer.close()
}

/** Narrows the search to `doctype`'s records and starts its text afresh. */
export function setCommandPaletteScope(doctype) {
  stack.value = []
  commandPaletteScope.value = doctype
  commandPaletteQuery.value = ''
}

/** Whether the palette shows the scope and level it opened on, so Esc closes it. */
export function isCommandPaletteAtStart() {
  return (
    stack.value.length <= openedOn.depth &&
    commandPaletteScope.value === openedOn.scope
  )
}

/** Leaves the scope; the typed text stays. Returns false when there was none. */
export function clearCommandPaletteScope() {
  if (!commandPaletteScope.value) return false
  commandPaletteScope.value = null
  return true
}

export function restoreCommandPaletteFocus() {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) previousFocus?.focus?.()
    previousFocus = null
  })
}

/** Leaves the open level; the text typed before it opened comes back with its rows. */
export function backCommandPalette() {
  const level = stack.value.at(-1)
  if (!level) return false
  stack.value = stack.value.slice(0, -1)
  commandPaletteQuery.value = level.parentQuery
  return true
}

export async function runCommandPaletteItem(command) {
  if (!command || command.disabled || commandPaletteLoading.value) return
  // Closing blurs the input, and headlessui re-emits the active option on blur.
  if (!commandPaletteOpen.value || searchLayer.isClosing()) return
  if (command.children) return openChildren(command)
  if (!command.keepOpen) await closeCommandPalette()
  try {
    await command.perform?.()
  } catch (error) {
    showCommandError(error)
  }
}

/**
 * Opens a drill-down level: `command` has a `title` and async `children()`,
 * and may have `match(commands, query)`, the rows to rank for the text.
 * `open(command, children)` shows the loaded rows; a level by default.
 */
export async function openChildren(command, open = openCommandPaletteLevel) {
  commandPaletteLoading.value = true
  try {
    open(command, checkedFirst(await command.children()))
  } catch (error) {
    showCommandError(error)
  } finally {
    commandPaletteLoading.value = false
  }
}

/**
 * Shows `commands` as a level titled after `command`, its text empty. A
 * `live()` command's rows are read from it as long as the level is open.
 * `jump(commands, text)` names a row that runs at once for the first text
 * typed (Go to's letters).
 */
export function openCommandPaletteLevel(command, commands) {
  const { title, placeholder, match, live, jump } = command
  const parentQuery = commandPaletteQuery.value
  stack.value = [
    ...stack.value,
    { title, placeholder, commands, match, live, jump, parentQuery },
  ]
  commandPaletteQuery.value = ''
}

/** The row the open level runs at once for `text` typed into its empty field, or null. */
export function getCommandPaletteJump(text) {
  const level = stack.value.at(-1)
  if (!level?.jump || commandPaletteQuery.value) return null
  return level.jump(level.commands, text)
}

function showCommandError(error) {
  console.error('Command palette action failed', error)
  toast.error(error?.messages?.[0] || __('Unable to run command'))
}

export function useCommandPalette() {
  return {
    backCommandPalette,
    closeCommandPalette,
    commandPaletteBreadcrumbs,
    commandPaletteGroups,
    commandPaletteItems,
    commandPaletteLoading,
    commandPaletteOpen,
    commandPaletteQuery,
    openCommandPalette,
    runCommandPaletteItem,
  }
}
