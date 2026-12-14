<!-- The avatar menu at the foot of the sidebar: the person's profile, availability, settings, theme and log out. -->
<template>
  <Dropdown :options="menu" side="top" align="start">
    <button
      type="button"
      class="flex h-9 w-full min-w-0 items-center rounded-4 pl-1 text-left transition hover:bg-surface-gray-2 focus-visible:ring-0 focus-visible:focus-ring"
      :aria-label="user.full_name"
    >
      <UserAvatar size="md" />
      <span
        class="min-w-0 truncate text-sm text-ink-gray-8 transition-all ease-in-out"
        :class="
          isCollapsed
            ? 'ml-0 w-0 overflow-hidden opacity-0'
            : 'ml-2 w-auto opacity-100'
        "
      >
        {{ user.full_name }}
      </span>
    </button>
  </Dropdown>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { useUserMenu } from '@/composables/userMenu'
import { Avatar, Dropdown } from 'frappe-ui'
import { computed, h } from 'vue'

defineProps({
  isCollapsed: { type: Boolean, default: false },
})

const { user, account, logout } = useUserMenu()

const menu = computed(() =>
  [[profileHeader()], account.value, [logout]].map((options) => ({
    group: '',
    hideLabel: true,
    options,
  })),
)

// A disabled row cannot be selected; the inline cursor beats the wrapper's `cursor-not-allowed`.
function profileHeader() {
  const { full_name, user_image, email, name } = user.value
  return {
    label: full_name,
    disabled: true,
    slots: {
      item: () =>
        h(
          'div',
          {
            class: 'flex items-center gap-2 px-2 py-1.5',
            style: { cursor: 'default' },
          },
          [
            h(Avatar, { image: user_image, label: full_name, size: 'xl' }),
            h('div', { class: 'flex min-w-0 flex-col gap-0.5' }, [
              h(
                'div',
                { class: 'truncate text-sm font-semibold text-ink-gray-9' },
                full_name,
              ),
              h(
                'div',
                { class: 'truncate text-xs text-ink-gray-5' },
                email || name,
              ),
            ]),
          ],
        ),
    },
  }
}
</script>
