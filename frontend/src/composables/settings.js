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

/**
 * Opens CRM Settings over the current route at a page key ('' for the first
 * page; on a phone, the list of pages). Older callers may pass a page label.
 */
export async function openSettings(page = '') {
  if (!showSettings.value) {
    // on a phone a page opens over the list, so Back returns to it
    if (isPhone.value && page) await goToHash(getSettingsHash(), false)
    return goToHash(getSettingsHash(page), false)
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
  return leaveSettingsTo('')
}

/** From a settings page back to the list of pages (phone). */
export function showSettingsList() {
  return leaveSettingsTo(getSettingsHash())
}

// Goes back when the entry below is the one to return to, so a later Back
// does not reopen what was left; otherwise replaces this entry.
function leaveSettingsTo(hash) {
  const route = router.currentRoute.value
  const { back, backClose } = window.history.state || {}
  const [backPath, backHash] = splitHash(back)
  const isEntryBelow =
    !backClose?.length &&
    backPath === splitHash(route.fullPath)[0] &&
    parseSettingsHash(backHash) === parseSettingsHash(hash)
  if (isEntryBelow) return router.back()
  return goToHash(hash, true)
}

function goToHash(hash, replace) {
  const { path, query } = router.currentRoute.value
  return router[replace ? 'replace' : 'push']({ path, query, hash })
}

function splitHash(fullPath) {
  if (typeof fullPath !== 'string') return [null, '']
  const index = fullPath.indexOf('#')
  return index === -1
    ? [fullPath, '']
    : [fullPath.slice(0, index), decodeURIComponent(fullPath.slice(index))]
}
