<template>
  <FrappeUIProvider>
    <NotPermitted v-if="$route.name === 'Not Permitted'" />
    <router-view v-else-if="$route.name === 'Setup'" />
    <!-- no shell until the first route resolves, which may be the setup -->
    <Layout v-else-if="session.isLoggedIn && $route.name" class="isolate">
      <router-view :key="getViewKey($route)" />
    </Layout>
    <Dialogs />
    <DoctypeModals />
    <EventNotificationPopup />
  </FrappeUIProvider>
</template>

<script setup>
import NotPermitted from '@/pages/NotPermitted.vue'
import EventNotificationPopup from '@/components/EventNotificationPopup.vue'
import DoctypeModals from '@/components/Modals/DoctypeModals.vue'
import { Dialogs } from '@/utils/dialogs'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { setRecordTitles } from '@/data/linkTitles'
import { FrappeUIProvider, setConfig, useColorScheme } from 'frappe-ui'
import { layoutFor } from '@/components/Layouts/layouts'
import { computed, provide, watch } from 'vue'

const session = sessionStore()
provide('session', session)

// Link pickers show these users' names without asking the server
const users = usersStore()
watch(
  () => users.allUsers,
  (allUsers) =>
    setRecordTitles(
      'User',
      Object.fromEntries(
        (allUsers || []).map((user) => [user.name, user.full_name]),
      ),
    ),
  { immediate: true },
)

const { setColorScheme } = useColorScheme()
if (!localStorage.getItem('theme')) {
  setColorScheme('light')
}

const Layout = computed(() => layoutFor(window.innerWidth))

setConfig('systemTimezone', window.timezone?.system || null)
setConfig('localTimezone', window.timezone?.user || null)
setConfig('translatedMessages', window.translated_messages || {})

// a page whose URL also holds its filters keys itself, so a filter keeps it mounted
function getViewKey(route) {
  const { viewKey } = route.meta
  if (typeof viewKey === 'function') return viewKey(route)
  return viewKey || route.fullPath.split('#')[0]
}
</script>
