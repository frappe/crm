<!-- The phone's Notifications tab: the sidebar panel's list in a bottom sheet. -->
<template>
  <BottomSheet v-model:open="open" :title="__('Notifications')">
    <div class="flex flex-col pb-8 text-ink-gray-9">
      <NotificationFilters v-model:read="read" v-model:category="category" />
      <div
        v-if="shownGroups.length"
        class="divide-y divide-outline-gray-1 text-base"
      >
        <NotificationRow
          v-for="group in shownGroups"
          :key="group.key"
          :group="group"
          @click="markAsRead(group.docs)"
        />
      </div>
      <EmptyState
        v-else
        :title="
          notifications.data?.length
            ? __('Nothing Here')
            : __('No New Notifications')
        "
        :description="
          notifications.data?.length
            ? __('No notifications match these filters')
            : __('You have no new notifications')
        "
        :icon="NotificationsIcon"
        width="lg"
        class="py-10"
      />
      <Button
        v-if="unreadNotificationsCount"
        class="mx-4 mt-3"
        :label="__('Mark all as read')"
        :iconLeft="MarkAsDoneIcon"
        @click="markAllAsRead"
      />
    </div>
  </BottomSheet>
</template>

<script setup>
import MarkAsDoneIcon from '@/components/Icons/MarkAsDoneIcon.vue'
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import NotificationFilters from '@/components/NotificationFilters.vue'
import NotificationRow from '@/components/NotificationRow.vue'
import { useBackClose } from '@/composables/phone'
import {
  notifications,
  notificationsStore,
  unreadNotificationsCount,
  visible,
} from '@/stores/notifications'
import { groupNotifications, notificationCategory } from '@/utils/notifications'
import { useCloseOnNavigation } from './closeOnNavigation'
import { useTelemetry } from '@framework/ui/telemetry'
import { BottomSheet, Button } from 'frappe-ui'
import { computed, ref } from 'vue'

const open = defineModel('open', { type: Boolean, default: false })

const { mark_as_read, mark_doc_as_read } = notificationsStore()
const { capture } = useTelemetry()

const read = ref('all')
const category = ref('')

const shownGroups = computed(() =>
  groupNotifications(notifications.data || []).filter(
    (group) =>
      (read.value === 'all' || group.unread) &&
      (!category.value ||
        notificationCategory(group.latest) === category.value),
  ),
)

useBackClose(open, () => (open.value = false))
useCloseOnNavigation(() => (open.value = false))

// The store also toggles the desktop panel, which a phone does not draw: keep it shut.
function markAsRead(docs) {
  capture('notification_mark_as_read')
  mark_doc_as_read(docs)
  visible.value = false
}

function markAllAsRead() {
  capture('notification_mark_all_as_read')
  mark_as_read.reload()
}
</script>
