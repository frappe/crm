<template>
  <FrappeUIProvider>
    <NotPermitted v-if="$route.name === 'Not Permitted'" />
    <router-view v-else-if="$route.name === 'Setup'" />
    <!-- no shell until the first route resolves, which may be the setup -->
    <Layout v-else-if="session.isLoggedIn && $route.name" class="isolate">
      <router-view :key="getViewKey(pageRoute)" :route="pageRoute" />
    </Layout>
    <Dialogs />
    <DoctypeModals />
    <RecordDialog />
    <DataImportDialog v-if="isDataImportUsed" />
    <EventNotificationPopup />
  </FrappeUIProvider>
</template>

<script setup>
import NotPermitted from '@/pages/NotPermitted.vue'
import EventNotificationPopup from '@/components/EventNotificationPopup.vue'
import DoctypeModals from '@/components/Modals/DoctypeModals.vue'
import RecordDialog from '@/components/Modals/RecordDialog.vue'
import { Dialogs } from '@/utils/dialogs'
import { sessionStore } from '@/stores/session'
import { usersStore } from '@/stores/users'
import { setRecordTitles } from '@/data/linkTitles'
import { FrappeUIProvider, setConfig } from 'frappe-ui'
import { initColorScheme } from '@/utils/colorScheme'
import { layoutFor } from '@/components/Layouts/layouts'
import { usePageRoute } from '@/composables/pageRoute'
import { useDialogSubmitKey } from '@/composables/dialogSubmitKey'
import { getViewPath } from '@/components/GenericRecord/customize/arrangeModeUrl'
import { isDataImportUsed } from '@/composables/dataImportDialog'
import { computed, defineAsyncComponent, provide, watch } from 'vue'

// the import wizard loads with the first import dialog, not with the app
const DataImportDialog = defineAsyncComponent(
  () => import('@/components/DataImport/DataImportDialog.vue'),
)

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

initColorScheme()

const Layout = computed(() => layoutFor(window.innerWidth))
const pageRoute = usePageRoute()
// ⌘↵ presses the primary button of the dialog on top
useDialogSubmitKey()

setConfig('systemTimezone', window.timezone?.system || null)
setConfig('localTimezone', window.timezone?.user || null)
setConfig('translatedMessages', window.translated_messages || {})

// a page whose URL also holds its filters keys itself, so a filter keeps it mounted
function getViewKey(route) {
  const { viewKey } = route.meta
  if (typeof viewKey === 'function') return viewKey(route)
  return viewKey || getViewPath(route.fullPath)
}
</script>
