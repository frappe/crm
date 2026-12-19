import { preloadLayout } from '@/components/Layouts/layouts'

/* Signed in from ChatGPT or Claude: setup goes back there instead of Home. Returns whether it did. */
export function returnToConnector() {
  if (!window.connector_return_pending) return false
  window.location.replace('/api/method/crm.api.connector.continue_to_connector')
  return true
}

/* Home and the app shell load while the preview grows, so the switch shows no blank frame. */
export function preloadHome() {
  return Promise.all([
    preloadLayout(window.innerWidth),
    import('@/pages/Home.vue'),
  ]).catch(() => {})
}

/* Opens Home once `ready` settles; a failed move loads it afresh, so setup never stays on screen. */
export async function openHome(router, ready) {
  await ready
  try {
    const failure = await router.replace({ name: 'Home' })
    if (failure) window.location.replace('/crm')
  } catch {
    window.location.replace('/crm')
  }
}
