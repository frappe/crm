import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { parseActivityHash, withHash } from '@/utils/activityHash'
import { isSettingsHash } from '@/utils/settingsHash'

// a link from the old Lead and Deal pages names their Details tab `data`
const OLD_TAB_NAMES = { data: 'details' }

/**
 * The open tab of a record page, kept in the URL hash ("#attachments") so a
 * reload stays on it. With no tab in the hash, `lastTab` (a writable ref the
 * page owns, such as a localStorage ref) picks it, else the first shown tab.
 * A pick replaces the hash, so Back leaves the record instead of the tab.
 */
export function useActiveTabManager(tabs, lastTab) {
  const route = useRoute()
  const router = useRouter()
  const hashTab = computed(() => {
    const { tab } = parseActivityHash(route.hash)
    return hasTab(tab) ? tab : OLD_TAB_NAMES[tab] || tab
  })
  // a pick shows at once: the router writes the hash a few ticks later
  const pickedTab = ref(null)
  watch(
    () => route.hash,
    () => (pickedTab.value = null),
  )

  const activeTab = computed({
    get() {
      if (hasTab(pickedTab.value)) return pickedTab.value
      // a hash that names no shown tab (a timeline row) opens the first tab
      if (hashTab.value) return shownOrFirst(hashTab.value)
      return hasTab(lastTab.value) ? lastTab.value : firstTab()
    },
    set(tab) {
      // a tab bar may send back the open tab on mount; that is not a pick
      if (!hasTab(tab) || tab === activeTab.value) return
      lastTab.value = tab
      // Settings holds the hash while it is open; the tab shows from lastTab
      if (isSettingsHash(route.hash)) return
      pickedTab.value = tab
      router.replace(withHash(route, '#' + tab))
    },
  })

  // so the tab stays when Settings takes the hash, and a later visit opens it
  watch(
    () => hasTab(hashTab.value) && hashTab.value,
    (tab) => tab && (lastTab.value = tab),
    { immediate: true },
  )

  function hasTab(tab) {
    return Boolean(tab) && Boolean(tabs.value?.some((t) => t.value === tab))
  }

  function shownOrFirst(tab) {
    return hasTab(tab) ? tab : firstTab()
  }

  function firstTab() {
    return tabs.value?.[0]?.value
  }

  return { activeTab, changeTabTo: (tab) => (activeTab.value = tab) }
}
