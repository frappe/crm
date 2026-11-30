<!-- eslint-disable vue/no-v-html -->
<template>
  <LayoutHeader>
    <template #left-header>
      <Breadcrumbs
        :items="[
          { label: __('Notifications'), route: { name: 'Notifications' } },
        ]"
      />
    </template>
    <template #right-header>
      <Button
        :tooltip="__('Mark all as read')"
        :label="__('Mark all as read')"
        :iconLeft="MarkAsDoneIcon"
        :loading="isMarkingAllAsRead"
        :disabled="!hasUnread || isMarkingAllAsRead"
        @click="onMarkAllAsRead"
      />
    </template>
  </LayoutHeader>
  <div class="flex flex-col overflow-hidden text-ink-gray-9">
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
      class="divide-y divide-outline-gray-1 overflow-y-auto text-base"
    >
      <RouterLink
        v-for="n in displayedNotifications"
        :key="n.name || n.comment"
        :to="getRoute(n)"
        class="flex cursor-pointer items-start gap-3 px-2.5 py-3 hover:bg-surface-gray-2"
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
    <div v-else class="flex flex-1 flex-col items-center justify-center gap-2 py-16">
      <NotificationsIcon class="h-16 w-16 text-ink-gray-3" />
      <div class="text-lg-medium text-ink-gray-8">
        {{ activeTab === 'unread' ? __('No new notifications') : __('No notifications') }}
      </div>
      <div class="text-p-base text-ink-gray-6">
        {{ activeTab === 'unread' ? __("You're all caught up!") : __('You have no notifications yet') }}
      </div>
    </div>
  </div>
</template>
<script setup>
import LayoutHeader from '@/components/LayoutHeader.vue'
import WhatsAppIcon from '@/components/Icons/WhatsAppIcon.vue'
import MarkAsDoneIcon from '@/components/Icons/MarkAsDoneIcon.vue'
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import {
  notifications,
  unreadNotifications,
  isMarkingAllAsRead,
  notificationsStore,
} from '@/stores/notifications'
import { globalStore } from '@/stores/global'
import { timeAgo, sanitizeHTML } from '@/utils'
import { Breadcrumbs } from 'frappe-ui'
import { ref, computed, onMounted, onBeforeUnmount } from 'vue'

const { $socket } = globalStore()
const { markAllAsRead, markNotificationAsRead } = notificationsStore()

const activeTab = ref('unread')

const unreadCountNumber = computed(() => unreadNotifications.value.length)
const hasUnread = computed(() => unreadCountNumber.value > 0)

const displayedNotifications = computed(() => {
  if (activeTab.value === 'unread') {
    return unreadNotifications.value
  }
  return notifications.data || []
})

function onNotificationClick(n) {
  markNotificationAsRead(n)
}

function onMarkAllAsRead() {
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
  }
  return {
    name: notification.route_name,
    params: params,
    hash: notification.hash,
  }
}
</script>
