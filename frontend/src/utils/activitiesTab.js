import { until } from '@vueuse/core'

/**
 * Shows `tab` and resolves to the Activities in its panel. Each tab panel
 * mounts its own Activities, and the tab bar swaps panels a tick after the
 * switch, once the old panel has drawn the new tab: an Activities read on the
 * next tick is the old panel's, which unmounts along with any composer it opened.
 */
export async function showActivitiesTab(getActivities, activeTab, tab) {
  const shown = getActivities()
  if (activeTab.value === tab) return shown
  activeTab.value = tab
  return until(getActivities).toMatch(
    (activities) => Boolean(activities) && activities !== shown,
    { timeout: 2000, throwOnTimeout: true },
  )
}
