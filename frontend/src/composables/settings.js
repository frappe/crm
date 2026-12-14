import router from '@/router'
import { isPhone } from '@/composables/phone'
import { getSettingsHash, parseSettingsHash } from '@/utils/settingsHash'
import { computed, ref, watch } from 'vue'

export const mobileSidebarOpened = ref(false)

let afterMobileSidebarClosed = null

// A callback whose close never finished (drawer unmounted mid-transition)
// must not fire on a later, unrelated close.
watch(mobileSidebarOpened, (opened) => {
  if (opened) afterMobileSidebarClosed = null
})

// The drawer traps focus until its leave transition ends, so anything that
// needs focus (like a dialog) must wait for it to be gone.
export function closeMobileSidebar(then) {
  if (!mobileSidebarOpened.value) return then?.()
  afterMobileSidebarClosed = then
  mobileSidebarOpened.value = false
}

export function onMobileSidebarClosed() {
  afterMobileSidebarClosed?.()
  afterMobileSidebarClosed = null
}

export const isMobileView = computed(() => window.innerWidth < 768)

export const disableSettingModalOutsideClick = ref(false)

const settingsPageInUrl = computed(() =>
  parseSettingsHash(router.currentRoute.value.hash),
)

/** True while the URL hash is a settings address. */
export const showSettings = computed(() => settingsPageInUrl.value !== null)

/** The page key in the settings address, '' for a bare "#settings". */
export const activeSettingsPage = computed(() => settingsPageInUrl.value || '')

/** The setting the shown page brings into view: `{ label, description }`, translated. */
export const settingToReveal = ref(null)

/**
 * Opens CRM Settings over the current route at a page key ('' for the first
 * page; on a phone, the list of pages). Older callers may pass a page label.
 * `setting` names one setting on that page to scroll to and mark.
 */
export async function openSettings(page = '', { setting } = {}) {
  settingToReveal.value = setting || null
  if (!showSettings.value) {
    // each settings entry remembers the entry that opened Settings, so closing returns there
    const opener = window.history.state?.position ?? null
    // on a phone a page opens over the list, so Back returns to it
    if (isPhone.value && page) await goToHash(getSettingsHash(), false, opener)
    return goToHash(getSettingsHash(page), false, opener)
  }
  // a computer moves between pages in place, so Back closes Settings;
  // a phone stacks them, so Back returns to the page before
  return goToHash(getSettingsHash(page), !isPhone.value)
}

export function replaceSettingsPage(page) {
  return goToHash(getSettingsHash(page), true)
}

/** Closes Settings; the route under it stays as it is. */
export function closeSettings() {
  const { position, settingsOpener, backClose } = window.history.state || {}
  // going back, not forward, so a later Back does not reopen Settings
  if (
    !backClose?.length &&
    settingsOpener != null &&
    position > settingsOpener
  ) {
    return router.go(settingsOpener - position)
  }
  return goToHash('', true, null)
}

/** From a settings page back to the list of pages (phone). */
export function showSettingsList() {
  const route = router.currentRoute.value
  const { back, backClose } = window.history.state || {}
  const [backPath, backHash] = splitHash(back)
  const isListBelow =
    !backClose?.length &&
    backPath === splitHash(route.fullPath)[0] &&
    backHash === getSettingsHash()
  if (isListBelow) return router.back()
  return goToHash(getSettingsHash(), true)
}

// A replaced entry drops the ids of phone layers on it, so their unwind
// does not step back into Settings once it has closed.
function goToHash(hash, replace, settingsOpener = currentOpener()) {
  const { path, query } = router.currentRoute.value
  const state = { settingsOpener, ...(replace && { backClose: null }) }
  return router[replace ? 'replace' : 'push']({ path, query, hash, state })
}

function currentOpener() {
  return window.history.state?.settingsOpener ?? null
}

function splitHash(fullPath) {
  if (typeof fullPath !== 'string') return [null, '']
  const index = fullPath.indexOf('#')
  return index === -1
    ? [fullPath, '']
    : [fullPath.slice(0, index), decodeURIComponent(fullPath.slice(index))]
}
