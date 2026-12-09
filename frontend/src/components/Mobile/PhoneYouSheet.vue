<!-- The phone's You tab: the avatar menu and the app menu in one sheet, under the profile. -->
<template>
  <DropdownSheet :options="options" :title="__('You')">
    <MobileNavItem :label="__('You')">
      <UserAvatar size="md" />
    </MobileNavItem>
    <template #header>
      <div class="flex items-center gap-3 px-3 pb-3">
        <Avatar :image="user.user_image" :label="user.full_name" size="2xl" />
        <div class="flex min-w-0 flex-col gap-0.5">
          <span class="truncate text-lg-semibold text-ink-gray-9">
            {{ user.full_name }}
          </span>
          <span class="truncate text-sm text-ink-gray-5">
            {{ user.email || user.name }}
          </span>
        </div>
      </div>
      <div class="mx-3 mb-1 border-t border-outline-gray-1" />
    </template>
  </DropdownSheet>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { useAppMenu } from '@/composables/appMenu'
import { useUserMenu } from '@/composables/userMenu'
import { getSettings } from '@/stores/settings'
import { Avatar, MobileNavItem } from 'frappe-ui'
import { computed } from 'vue'

const { user, account, logout } = useUserMenu()
const { settings } = getSettings()
// Apps live in the Menu tab on a phone.
const { groups: appMenu } = useAppMenu(() =>
  (settings.value?.dropdown_items || []).filter(
    (item) => !(item.is_standard && item.name1 === 'app_selector'),
  ),
)

const options = computed(() => [
  { group: '', hideLabel: true, options: account.value },
  ...appMenu.value,
  { group: '', hideLabel: true, options: [logout] },
])
</script>
