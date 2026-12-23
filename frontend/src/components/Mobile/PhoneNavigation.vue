<!-- The phone's bottom bar: Menu, Search, Notifications and You, each opening a sheet or the palette. -->
<template>
  <MobileNav
    v-if="!isPhoneBarHidden"
    ref="bar"
    :aria-label="__('Navigation')"
    class="z-10 pb-[env(safe-area-inset-bottom,0px)]"
  >
    <MobileNavItem
      :label="__('Menu')"
      icon="lucide-menu"
      :active="menuOpen"
      aria-haspopup="dialog"
      :aria-expanded="menuOpen"
      @click="menuOpen = true"
    />
    <MobileNavItem
      :label="__('Search')"
      icon="lucide-search"
      @click="openCommandPalette"
    />
    <MobileNavItem
      :label="__('Notifications')"
      :active="notificationsOpen"
      aria-haspopup="dialog"
      :aria-expanded="notificationsOpen"
      @click="notificationsOpen = true"
    >
      <template #default="{ active }">
        <span class="relative">
          <NotificationsIcon
            class="size-6"
            :class="active ? 'text-ink-gray-8' : 'text-ink-gray-5'"
          />
          <span
            v-if="unreadNotificationsCount"
            class="absolute -right-2 -top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-surface-red-7 px-1 text-2xs font-medium tabular-nums text-ink-white"
            :aria-label="__('{0} unread', [unreadNotificationsCount])"
          >
            {{ unreadNotificationsCount }}
          </span>
        </span>
      </template>
    </MobileNavItem>
    <PhoneYouSheet />
  </MobileNav>

  <PhoneMenuSheet v-model:open="menuOpen" />
  <PhoneNotificationsSheet v-model:open="notificationsOpen" />
</template>

<script setup>
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import { openCommandPalette } from '@/composables/useCommandPalette'
import {
  isPhoneBarHidden,
  useHidePhoneBar,
  useToastsAbovePhoneBar,
} from '@/composables/phoneShell'
import { showSettings } from '@/composables/settings'
import { useEventNotificationAlert } from '@/data/notifications'
import { globalStore } from '@/stores/global'
import { notifications, unreadNotificationsCount } from '@/stores/notifications'
import PhoneMenuSheet from './PhoneMenuSheet.vue'
import PhoneNotificationsSheet from './PhoneNotificationsSheet.vue'
import PhoneYouSheet from './PhoneYouSheet.vue'
import { MobileNav, MobileNavItem } from 'frappe-ui'
import { useCallPillBand } from '@/composables/callPill'
import { onBeforeUnmount, onMounted, ref, useTemplateRef } from 'vue'

// a minimized call's bar and the toasts sit above this bar
const bar = useTemplateRef('bar')
useCallPillBand(bar, () => !isPhoneBarHidden.value)
useToastsAbovePhoneBar(bar)

const menuOpen = ref(false)
const notificationsOpen = ref(false)

// Settings covers the screen on a phone, as a record page does.
useHidePhoneBar(() => showSettings.value)

// The desktop panel listens for new notifications; the phone has no panel, so the bar does.
const { $socket } = globalStore()
const { handleEventNotification } = useEventNotificationAlert()
const reloadNotifications = () => notifications.reload()

onMounted(() => {
  $socket.on('crm_notification', reloadNotifications)
  $socket.on('event_notification', handleEventNotification)
})

onBeforeUnmount(() => {
  $socket.off('crm_notification', reloadNotifications)
  $socket.off('event_notification', handleEventNotification)
})
</script>
