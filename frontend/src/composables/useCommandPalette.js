import { computed, onBeforeUnmount, ref, shallowRef } from 'vue'
import router from '@/router'
import { checkedFirst, groupCommands } from '@/utils/commandPalette'
import { SEARCH_HASH, isSearchHash } from '@/utils/layerHash'
import { toast } from 'frappe-ui'

/** True while the URL hash is "#search"; setting it opens or closes the palette. */
export const commandPaletteOpen = computed({
  get: () => isSearchHash(router.currentRoute.value.hash),
  set: (open) => (open ? openCommandPalette() : closeCommandPalette()),
})
export const commandPaletteQuery = ref('')

const commandProvider = shallowRef(() => [])
const contextualProvider = shallowRef(() => [])
const stack = shallowRef([])
export const commandPaletteLoading = ref(false)
export const commandPaletteSearching = ref(false)
let previousFocus = null
let closing = null

export const commandPaletteDepth = computed(() => stack.value.length)
export const commandPaletteBreadcrumbs = computed(() =>
  stack.value.map((level) => level.title),
)

const currentCommands = computed(() => {
  return stack.value.at(-1)?.commands || commandProvider.value()
})

export const commandPaletteGroups = computed(() => {
  return groupCommands(currentCommands.value, commandPaletteQuery.value)
})

export const commandPaletteItems = computed(() => {
  return commandPaletteGroups.value.flatMap((group) => group.items)
})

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

/** Opens the palette over the current route; resolves once "#search" is in the URL. */
export async function openCommandPalette() {
  stack.value = []
  commandPaletteQuery.value = ''
  if (commandPaletteOpen.value) return
  previousFocus = document.activeElement
  // the entry that opened Search, so closing returns there
  const searchOpener = window.history.state?.position ?? null
  const { path, query } = router.currentRoute.value
  await router.push({ path, query, hash: SEARCH_HASH, state: { searchOpener } })
}

/**
 * Closes the palette; the route under it stays as it is. Resolves once the
 * URL has left "#search", so a command that navigates or reads the URL runs after.
 */
export function closeCommandPalette() {
  if (!commandPaletteOpen.value) return Promise.resolve()
  closing ??= leaveSearchHash().finally(() => (closing = null))
  return closing
}

function leaveSearchHash() {
  const { position, searchOpener, backClose } = window.history.state || {}
  // going back, not forward, so a later Back does not reopen Search; a phone
  // layer over it (the Flow answer) has its own entries above
  if (searchOpener != null && position > searchOpener) {
    const left = nextNavigation()
    router.go(searchOpener - position - (backClose?.length || 0))
    return left
  }
  const { path, query } = router.currentRoute.value
  const state = { searchOpener: null, backClose: null }
  return router.replace({ path, query, hash: '', state })
}

function nextNavigation() {
  return new Promise((resolve) => {
    const stop = router.afterEach(() => (stop(), resolve()))
  })
}

export function restoreCommandPaletteFocus() {
  requestAnimationFrame(() => {
    if (document.activeElement === document.body) previousFocus?.focus?.()
    previousFocus = null
  })
}

export function backCommandPalette() {
  if (!stack.value.length) return false
  stack.value = stack.value.slice(0, -1)
  commandPaletteQuery.value = ''
  return true
}

export async function runCommandPaletteItem(command) {
  if (!command || command.disabled || commandPaletteLoading.value) return
  // Closing blurs the input, and headlessui re-emits the active option on blur.
  if (!commandPaletteOpen.value || closing) return
  if (command.children) return openChildren(command)
  if (!command.keepOpen) await closeCommandPalette()
  try {
    await command.perform?.()
  } catch (error) {
    showCommandError(error)
  }
}

async function openChildren(command) {
  commandPaletteLoading.value = true
  try {
    const commands = checkedFirst(await command.children())
    stack.value = [...stack.value, { title: command.title, commands }]
    commandPaletteQuery.value = ''
  } catch (error) {
    showCommandError(error)
  } finally {
    commandPaletteLoading.value = false
  }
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
