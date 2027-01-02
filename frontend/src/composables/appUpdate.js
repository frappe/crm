import { toast } from 'frappe-ui'

const TOAST_ID = 'app-update'

/**
 * Offers a reload when the site is updated while this tab is open.
 *
 * Three signs of an update: the `version-update` event at the end of a migrate, a new build
 * version after the socket reconnects (the event fires once, so a tab that was offline misses
 * it), and an import that fails when the site has a new build, which deleted the old files.
 *
 * socket: the site's socket.io client.
 * title: the toast's title, translated.
 * bootVersion: the build version the tab was loaded with; empty turns both version checks off.
 * fetchVersion: returns a promise of the site's current build version, empty when it has none.
 */
export function watchForAppUpdate(
  socket,
  { title, bootVersion, fetchVersion },
) {
  // the vite dev server reloads the page on its own
  if (import.meta.env.DEV) return

  let knownVersion = bootVersion
  let hasConnected = false

  const offerReload = () => showReloadToast(title)

  // reads the old version again after the request: another check can change it meanwhile
  async function checkVersion(getOldVersion) {
    if (!getOldVersion()) return
    const version = await fetchVersion().catch(() => null)
    if (!version || version === getOldVersion()) return
    knownVersion = version
    offerReload()
  }

  socket.on('version-update', offerReload)
  socket.on('connect', () => {
    // once per build: a toast the user closed stays closed on the next reconnect
    if (hasConnected) checkVersion(() => knownVersion)
    hasConnected = true
  })
  // Vite also sends this when an ad blocker or another server fails an import, so it is no
  // proof of an update
  window.addEventListener('vite:preloadError', () =>
    checkVersion(() => bootVersion),
  )
}

// the fixed id keeps it to one toast, however many signs arrive
function showReloadToast(title) {
  toast(title, {
    id: TOAST_ID,
    description: __('Reload to get the latest version.'),
    duration: Infinity,
    action: { label: __('Reload'), onClick: () => window.location.reload() },
  })
}
