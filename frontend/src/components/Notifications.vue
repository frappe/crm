<!-- eslint-disable vue/no-v-html -->
<template>
  <div
    v-if="visible"
    ref="target"
    class="absolute z-20 h-screen bg-surface-base transition-all duration-300 ease-in-out"
    :style="{
      'box-shadow': '8px 0px 8px rgba(0, 0, 0, 0.1)',
      'max-width': '350px',
      'min-width': '350px',
      left: 'calc(100% + 1px)',
    }"
  >
    <div class="flex h-screen flex-col text-ink-gray-9">
      <div class="z-20 flex items-center justify-between border-b px-4 py-2.5">
        <div class="text-lg-medium text-ink-gray-8">
          {{ __('Notifications') }}
        </div>
        <div class="flex gap-1">
          <Button
            :tooltip="__('Mark all as read')"
            :icon="MarkAsDoneIcon"
            variant="ghost"
            :loading="isMarkingAllAsRead"
            :disabled="!hasUnread || isMarkingAllAsRead"
            @click="onMarkAllAsRead"
          />
          <Button
            :tooltip="__('Close')"
            icon="lucide-x"
            variant="ghost"
            @click="close"
          />
        </div>
      </div>
      <div
        class="flex items-center justify-between border-b px-4 py-2 bg-surface-gray-1"
      >
        <div class="flex gap-1 rounded-lg bg-surface-gray-3 p-0.5 text-xs">
          <button
            class="rounded-md px-2.5 py-1 font-medium transition-colors"
            :class="
              activeTab === 'unread'
                ? 'bg-surface-white text-ink-gray-9 shadow-sm'
                : 'text-ink-gray-6 hover:text-ink-gray-9'
            "
            @click="activeTab = 'unread'"
          >
            {{ __('Unread') }}
            <span
              v-if="unreadCountNumber"
              class="ml-1 text-xs text-ink-gray-5"
            >
              ({{ unreadCountNumber }})
            </span>
          </button>
          <button
            class="rounded-md px-2.5 py-1 font-medium transition-colors"
            :class="
              activeTab === 'all'
                ? 'bg-surface-white text-ink-gray-9 shadow-sm'
                : 'text-ink-gray-6 hover:text-ink-gray-9'
            "
            @click="activeTab = 'all'"
          >
            {{ __('All') }}
          </button>
        </div>
      </div>
      <div
        v-if="displayedNotifications.length"
        class="divide-y divide-outline-elevation-2 overflow-auto text-base"
      >
        <RouterLink
          v-for="n in displayedNotifications"
          :key="n.name || n.comment"
          :to="getRoute(n)"
          class="flex cursor-pointer items-start gap-2.5 px-4 py-2.5 hover:bg-surface-gray-2"
          @click="onNotificationClick(n)"
        >
          <div class="mt-1 flex items-center gap-2.5">
            <div
              class="size-[5px] rounded-full"
              :class="[n.read ? 'bg-transparent' : 'bg-surface-gray-10']"
            />
            <WhatsAppIcon v-if="n.type == 'WhatsApp'" class="size-7" />
            <UserAvatar v-else :user="n.from_user.name" size="lg" />
          </div>
          <div>
            <div
              v-if="n.notification_text"
              v-html="sanitizeHTML(n.notification_text)"
            />
            <div v-else class="mb-2 space-x-1 leading-5 text-ink-gray-5">
              <span class="font-medium text-ink-gray-9">
                {{ n.from_user.full_name }}
              </span>
              <span>
                {{ __('mentioned you in {0}', [n.reference_doctype]) }}
              </span>
              <span class="font-medium text-ink-gray-9">
                {{ n.reference_name }}
              </span>
            </div>
            <div class="text-sm text-ink-gray-5">
              {{ __(timeAgo(n.creation)) }}
            </div>
          </div>
        </RouterLink>
      </div>
      <EmptyState
        v-else-if="activeTab === 'unread'"
        title="No new notifications"
        description="You're all caught up!"
        :icon="NotificationsIcon"
        width="lg"
      />
      <EmptyState
        v-else
        title="No notifications"
        description="You have no notifications yet"
        :icon="NotificationsIcon"
        width="lg"
      />
    </div>
  </div>
</template>
<script setup>
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import MarkAsDoneIcon from '@/components/Icons/MarkAsDoneIcon.vue'
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import {
  visible,
  notifications,
  unreadNotifications,
  isMarkingAllAsRead,
  notificationsStore,
} from '@/stores/notifications'
import { globalStore } from '@/stores/global'
import { timeAgo, sanitizeHTML } from '@/utils'
import { onClickOutside } from '@vueuse/core'
import { useTelemetry } from '@framework/ui/telemetry'
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

const { $socket } = globalStore()
const { markAllAsRead, markNotificationAsRead, close } = notificationsStore()
const { capture } = useTelemetry()

const activeTab = ref('unread')
const target = ref(null)

const unreadCountNumber = computed(() => unreadNotifications.value.length)
const hasUnread = computed(() => unreadCountNumber.value > 0)

const displayedNotifications = computed(() => {
  if (activeTab.value === 'unread') {
    return unreadNotifications.value
  }
  return notifications.data || []
})

onClickOutside(
  target,
  () => {
    if (visible.value) close()
  },
  {
    ignore: ['#notifications-btn'],
  },
)

function onNotificationClick(n) {
  capture('notification_mark_as_read')
  markNotificationAsRead(n)
  close()
}

function onMarkAllAsRead() {
  capture('notification_mark_all_as_read')
  markAllAsRead()
}

onBeforeUnmount(() => {
  $socket.off('crm_notification')
})

onMounted(() => {
  $socket.on('crm_notification', () => {
    notifications.reload()
  })
})

function getRoute(notification) {
  let params = {
    leadId: notification.reference_name,
  }
  if (notification.route_name === 'Deal') {
    params = {
      dealId: notification.reference_name,
    }
  } else if (notification.route_name === 'Contact') {
    params = {
      contactId: notification.reference_name,
    }
  } else if (notification.route_name === 'BookingDetail') {
    params = {
      bookingId: notification.reference_name,
    }
  }

  return {
    name: notification.route_name,
    params: params,
    hash: notification.hash,
  }
}
</script>
