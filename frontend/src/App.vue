<template>
  <FrappeUIProvider>
    <NotPermitted v-if="$route.name === 'Not Permitted'" />
    <router-view v-else-if="$route.name === 'Setup'" />
    <Layout v-else-if="session.isLoggedIn" class="isolate">
      <router-view
        :key="$route.meta.viewKey || $route.fullPath.split('#')[0]"
      />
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
<<<<<<< HEAD
import { FrappeUIProvider, setConfig, useColorScheme } from 'frappe-ui'
import { computed, defineAsyncComponent, provide } from 'vue'
=======
import { FrappeUIProvider, setConfig } from 'frappe-ui'
import { layoutFor } from '@/components/Layouts/layouts'
import { usePageRoute } from '@/composables/pageRoute'
import { getViewPath } from '@/components/GenericRecord/customize/arrangeModeUrl'
import { computed, provide } from 'vue'
>>>>>>> 2c1f48e (fix: follow the system color scheme by default)

const session = sessionStore()
provide('session', session)

<<<<<<< HEAD
const { setColorScheme } = useColorScheme()
if (!localStorage.getItem('theme')) {
  setColorScheme('light')
}

const MobileLayout = defineAsyncComponent(
  () => import('./components/Layouts/MobileLayout.vue'),
)
const DesktopLayout = defineAsyncComponent(
  () => import('./components/Layouts/DesktopLayout.vue'),
)
const Layout = computed(() => {
  if (window.innerWidth < 640) {
    return MobileLayout
  } else {
    return DesktopLayout
  }
})
=======
const Layout = computed(() => layoutFor(window.innerWidth))
const pageRoute = usePageRoute()
>>>>>>> 2c1f48e (fix: follow the system color scheme by default)

setConfig('systemTimezone', window.timezone?.system || null)
setConfig('localTimezone', window.timezone?.user || null)
setConfig('translatedMessages', window.translated_messages || {})
</script>
