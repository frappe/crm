import { ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
<<<<<<< HEAD
import { useDebounceFn, useStorage } from '@vueuse/core'
import { parseActivityHash } from '@/utils/activityHash'
=======
import { parseActivityHash, withHash } from '@/utils/activityHash'
import { isLayerHash } from '@/utils/layerHash'
>>>>>>> 2fc2f61 (fix(activities): Send an Email from another tab opens the composer (#3875))

export function useActiveTabManager(tabs, storageKey) {
  const lastVisitedTab = useStorage(storageKey, 'activity')
  const route = useRoute()
  const router = useRouter()

<<<<<<< HEAD
  const changeTabTo = (tabName) => {
    if (!hasTab(tabName)) return
    activeTab.value = tabName
=======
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
      // Settings or Search holds the hash while open; the tab shows from lastTab
      if (isLayerHash(route.hash)) return
      pickedTab.value = tab
      router.replace(withHash(route, '#' + tab))
    },
  })

  // so the tab stays when a layer takes the hash, and a later visit opens it
  watch(
    () => hasTab(hashTab.value) && hashTab.value,
    (tab) => tab && (lastTab.value = tab),
    { immediate: true },
  )

  function hasTab(tab) {
    return Boolean(tab) && Boolean(tabs.value?.some((t) => t.value === tab))
>>>>>>> 2fc2f61 (fix(activities): Send an Email from another tab opens the composer (#3875))
  }

  const preserveLastVisitedTab = useDebounceFn((tabName) => {
    lastVisitedTab.value = tabName
  }, 300)

  function setActiveTabInUrl(tabName) {
    if (getActiveTabFromUrl() === tabName) return
    router.push({ ...route, hash: '#' + tabName })
  }

  function getActiveTabFromUrl() {
    return parseActivityHash(route.hash).tab
  }

  function hasTab(tabName) {
    return tabs.value?.some((tab) => tab.value === tabName)
  }

  function firstTab() {
    return tabs.value?.[0]?.value
  }

  function getActiveTab() {
    let _activeTab = getActiveTabFromUrl()
    if (_activeTab) {
      if (hasTab(_activeTab)) {
        preserveLastVisitedTab(_activeTab)
        return _activeTab
      }
      return firstTab()
    }

    if (hasTab(lastVisitedTab.value)) return lastVisitedTab.value

    return firstTab()
  }

  const activeTab = ref(getActiveTab())

  watch(activeTab, (tabName) => {
    if (!hasTab(tabName)) return
    setActiveTabInUrl(tabName)
    preserveLastVisitedTab(tabName)
  })

  watch(
    () => route.hash,
    (tabValue) => {
      if (!tabValue) return

      let tabName = parseActivityHash(tabValue).tab
      if (!hasTab(tabName)) tabName = firstTab()

      if (tabName) preserveLastVisitedTab(tabName)
      activeTab.value = tabName
    },
  )

  watch(tabs, () => {
    activeTab.value = getActiveTab()
  })

  return { activeTab, changeTabTo }
}
