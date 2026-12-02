<!-- eslint-disable vue/no-v-html -->
<template>
  <Teleport to="body">
    <div
      v-if="visible"
      ref="target"
      class="fixed top-0 z-50 flex h-screen flex-col border-r border-outline-gray-2 bg-surface-base text-ink-gray-9 shadow-2xl transition-[left] duration-300 ease-in-out dark:border-outline-gray-7"
      :style="{
        width: '350px',
        maxWidth: '350px',
        minWidth: '350px',
        left: sidebarOffset + 'px',
        backgroundColor: 'var(--surface-base, #ffffff)',
      }"
    >
      <!-- Header -->
      <div
        class="flex h-11 shrink-0 items-center justify-between border-b border-outline-gray-2 bg-surface-base px-4 dark:border-outline-gray-7"
        :style="{ backgroundColor: 'var(--surface-base, #ffffff)' }"
      >
        <div class="text-lg-medium text-ink-gray-8">
          {{ __('Notifications') }}
        </div>
        <div class="flex items-center gap-1">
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

      <!-- Tabs -->
      <div
        class="flex shrink-0 items-center justify-between border-b border-outline-gray-2 bg-surface-gray-1 px-4 py-2 dark:border-outline-gray-7"
        :style="{ backgroundColor: 'var(--surface-gray-1, #f4f4f5)' }"
      >
        <div class="flex gap-1 rounded-lg bg-surface-gray-3 p-0.5 text-xs">
          <button
            class="rounded-md px-2.5 py-1 font-medium transition-colors"
            :class="
              activeTab === 'unread'
                ? 'bg-surface-base text-ink-gray-9 shadow-sm'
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
                ? 'bg-surface-base text-ink-gray-9 shadow-sm'
                : 'text-ink-gray-6 hover:text-ink-gray-9'
            "
            @click="activeTab = 'all'"
          >
            {{ __('All') }}
          </button>
        </div>
      </div>

      <!-- Content Container -->
      <div
        class="relative flex flex-1 flex-col overflow-hidden bg-surface-base"
        :style="{ backgroundColor: 'var(--surface-base, #ffffff)' }"
      >
        <div
          v-if="displayedNotifications.length"
          class="divide-y divide-outline-elevation-2 overflow-y-auto text-base"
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
        <div
          v-else
          class="flex flex-1 flex-col items-center justify-center p-4 text-center bg-surface-base"
          :style="{ backgroundColor: 'var(--surface-base, #ffffff)' }"
        >
          <EmptyState
            v-if="activeTab === 'unread'"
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
    </div>
  </Teleport>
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
import { onClickOutside, useStorage } from '@vueuse/core'
import { useTelemetry } from '@framework/ui/telemetry'
import { timeAgo, sanitizeHTML } from '@/utils'
import { computed, onMounted, onBeforeUnmount, ref } from 'vue'

const props = defineProps({
  isSidebarCollapsed: {
    type: Boolean,
    default: false,
  },
})

const { $socket } = globalStore()
const { markAllAsRead, markNotificationAsRead, close } = notificationsStore()
const { capture } = useTelemetry()

const storageCollapsed = useStorage('isSidebarCollapsed', false)

const sidebarOffset = computed(() => {
  if (typeof document !== 'undefined') {
    const sidebarEl = document.querySelector('nav[data-slot="sidebar"]')
    if (sidebarEl) {
      const rect = sidebarEl.getBoundingClientRect()
      return Math.round(rect.right)
    }
  }
  const collapsed = props.isSidebarCollapsed ?? storageCollapsed.value
  return collapsed ? 49 : 241
})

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
  } else if (notification.route_name === 'CandidateApplicationDetail') {
    params = {
      applicationId: notification.reference_name,
    }
  }

  return {
    name: notification.route_name,
    params: params,
    hash: notification.hash,
  }
}
</script>
