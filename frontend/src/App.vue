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
  </FrappeUIProvider>
</template>

<script setup>
import NotPermitted from '@/pages/NotPermitted.vue'
import DoctypeModals from '@/components/Modals/DoctypeModals.vue'
import { Dialogs } from '@/utils/dialogs'
import { sessionStore } from '@/stores/session'
import { FrappeUIProvider, setConfig } from 'frappe-ui'
import { initColorScheme } from '@/utils/colorScheme'
import { layoutFor } from '@/components/Layouts/layouts'
import { computed, provide } from 'vue'

const session = sessionStore()
provide('session', session)

initColorScheme()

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
