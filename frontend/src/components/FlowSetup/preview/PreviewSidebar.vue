<template>
  <!-- AppSidebar's own wrapper, sidebar and rows; the brand and the person
       are copies, as the real ones read the saved brand and the session -->
  <div class="relative flex h-full shrink-0 bg-surface-gray-1">
    <Sidebar
      :collapsed="collapsed"
      :width="`${width}px`"
      class="border-r border-outline-gray-1 !duration-[400ms] !ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:!transition-none"
    >
      <div class="flex h-full w-full flex-col p-2">
        <!-- UserDropdown's button, with the draft brand -->
        <div
          data-story="brand"
          class="flex h-9 items-center rounded-4 px-1 transition-colors duration-300 motion-reduce:transition-none"
          :class="[
            collapsed ? 'w-auto' : 'w-full',
            glow && 'bg-surface-amber-2',
          ]"
        >
          <Transition v-bind="SWAP">
            <!-- a brand with no logo yet shows its letter, as the welcome story's does -->
            <Avatar
              v-if="brand.mark"
              :key="`mark-${brand.name}`"
              shape="square"
              size="md"
              :label="brand.name"
              class="shrink-0"
            />
            <BrandLogo
              v-else
              :key="brand.logo"
              :model-value="brand"
              class="h-6 max-w-12 flex-shrink-0"
              :class="brand.rounded && ROUNDED_ICON"
            />
          </Transition>
          <div
            class="flex flex-1 flex-col truncate text-left duration-300 ease-in-out"
            :class="hideCollapsed(collapsed, 'ml-2')"
          >
            <Transition v-bind="SWAP">
              <div
                :key="brand.name"
                class="truncate text-base-medium leading-none text-ink-gray-9"
              >
                {{ brand.name || __('CRM') }}
              </div>
            </Transition>
          </div>
          <div
            class="duration-300 ease-in-out"
            :class="hideCollapsed(collapsed, 'ml-2 mr-1')"
          >
            <span
              class="lucide-chevron-down size-4 text-ink-gray-5"
              aria-hidden="true"
            />
          </div>
        </div>

        <div class="mt-2 flex shrink-0 flex-col gap-1">
          <SidebarItem class="shrink-0" :label="__('Search')">
            <template #prefix>
              <LucideSearch class="size-4 text-ink-gray-7" />
            </template>
            <span class="flex-1 truncate text-sm leading-tighter">
              {{ __('Search') }}
            </span>
            <span
              class="mr-2 rounded-1 bg-surface-gray-2 px-0.5 py-0 leading-none"
            >
              <KeyboardShortcut
                combo="Mod+K"
                show-plus
                class="!text-2xs [&_.size-3]:!size-2.5"
              />
            </span>
          </SidebarItem>
          <SidebarItem class="w-full shrink-0" :label="__('Notifications')">
            <template #prefix>
              <span class="relative grid size-4 place-items-center">
                <NotificationsIcon class="size-4 text-ink-gray-7" />
              </span>
            </template>
            <span class="flex-1 truncate text-sm leading-tighter">
              {{ __('Notifications') }}
            </span>
          </SidebarItem>
        </div>

        <!-- the rail's short line between the rows above and the pages -->
        <div aria-hidden="true" class="mt-2 flex h-px shrink-0 ps-2">
          <span
            class="w-4 border-t border-outline-gray-2 transition-opacity duration-300"
            :class="collapsed ? 'opacity-100' : 'opacity-0'"
          />
        </div>

        <!-- as AppSidebar lays them out: the rows keep their height, the person stays at the bottom -->
        <div class="flex shrink-0 flex-col gap-1 pt-2">
          <AppSidebarLink
            v-for="link in links"
            :key="link.key"
            :link="link"
            :active="link.key === active"
          />
        </div>

        <!-- UserMenu's button, without its live availability -->
        <div class="mt-auto flex flex-col gap-2 pt-2">
          <div class="flex h-9 w-full min-w-0 items-center rounded-4 pl-1">
            <Avatar :label="me.name" :image="me.image" size="md" />
            <span
              class="min-w-0 truncate text-sm text-ink-gray-8 transition-all ease-in-out"
              :class="hideCollapsed(collapsed, 'ml-2')"
            >
              {{ me.name }}
            </span>
          </div>
        </div>
      </div>
    </Sidebar>
  </div>
</template>

<script setup>
import { SIDEBAR, SWAP } from './previewCamera'
import { ROUNDED_ICON } from './welcomeStory'
import AppSidebarLink from '@/components/Layouts/AppSidebarLink.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import { sidebarItems } from '@/stores/sidebar'
import { usersStore } from '@/stores/users'
import { getSidebarLayout } from '@/utils/navigation'
import { Avatar, KeyboardShortcut, Sidebar, SidebarItem } from 'frappe-ui'
import { computed } from 'vue'
import LucideSearch from '~icons/lucide/search'

defineProps({
  brand: { type: Object, required: true },
  collapsed: { type: Boolean, default: false },
  /** The open page's sidebar key: its route name, such as Leads or Home. */
  active: { type: String, default: '' },
  /** The brand just changed: it glows a moment. */
  glow: { type: Boolean, default: false },
  /** The open width in px. */
  width: { type: Number, default: SIDEBAR },
})

// the site's own main rows, as the real sidebar draws them; views and chats are empty on a new CRM
const links = computed(() => getSidebarLayout(sidebarItems.value).main)

const { getUser } = usersStore()
const me = computed(() => {
  const user = getUser() || {}
  return { name: user.full_name, image: user.user_image }
})

// UserDropdown's and UserMenu's way of hiding a label in the rail
function hideCollapsed(collapsed, open) {
  return collapsed
    ? 'ml-0 w-0 overflow-hidden opacity-0'
    : `${open} w-auto opacity-100`
}
</script>
