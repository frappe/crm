<template>
  <!-- The notifications panel is absolutely positioned at `left: 100%`, so it
       needs a positioning context that is not the Sidebar itself (Sidebar sets
       overflow-x-hidden, which would clip the panel away).

       It also paints the sidebar surface: Sidebar's own `bg-surface-sidebar` is
       transparent in dark mode, and nothing behind it sets a background, so the
       column falls through to the white page canvas. The token cannot be
       overridden on the Sidebar element itself — `bg-surface-sidebar` is emitted
       after `bg-surface-gray-1` in the utilities layer and would win. -->
  <div class="relative flex h-full bg-surface-gray-1">
    <Sidebar
      v-model:collapsed="isSidebarCollapsed"
      :collapsible="!mobile"
      :width="mobile ? '260px' : undefined"
      class="peer/sidebar border-r border-outline-gray-1"
    >
      <div class="flex h-full flex-col p-2">
        <UserDropdown :isCollapsed="isCollapsed" />

        <div class="mt-2 flex shrink-0 flex-col gap-1">
          <SidebarItem
            class="shrink-0"
            :label="__('Search')"
            @click="onSearchClick"
          >
            <template #prefix>
              <LucideSearch class="size-4 text-ink-gray-7" />
            </template>
            <span class="flex-1 truncate text-sm leading-tighter">
              {{ __('Search') }}
            </span>
            <span
              v-if="!mobile"
              class="mr-2 rounded-1 bg-surface-gray-2 px-0.5 py-0 leading-none"
            >
              <KeyboardShortcut
                combo="Mod+K"
                show-plus
                class="!text-2xs [&_.size-3]:!size-2.5"
              />
            </span>
          </SidebarItem>

          <SidebarItem
            id="notifications-btn"
            class="shrink-0"
            :label="__('Notifications')"
            :route="mobile ? { name: 'Notifications' } : undefined"
            :active="mobile && activeItem === 'Notifications'"
            @click="onNotificationsClick"
          >
            <template #prefix>
              <span class="relative grid size-4 place-items-center">
                <NotificationsIcon class="size-4 text-ink-gray-7" />
                <span
                  v-if="isCollapsed && unreadNotificationsCount"
                  class="absolute -right-1 -top-1 size-1.5 rounded-full bg-surface-gray-9 ring-1 ring-[var(--surface-gray-1)]"
                />
              </span>
            </template>
            <!-- Not in #suffix: that slot sits outside the button, so a click on
                   the count would not toggle the panel. -->
            <span class="flex-1 truncate text-sm leading-tighter">
              {{ __('Notifications') }}
            </span>
            <Badge
              v-if="unreadNotificationsCount"
              class="mr-2"
              :label="unreadNotificationsCount"
              variant="subtle"
            />
          </SidebarItem>

          <SidebarItem
            v-if="showFlow && !showChats"
            class="shrink-0"
            :label="__('Flow')"
            @click="onFlowClick"
          >
            <template #prefix>
              <FlowIcon class="size-4 text-ink-gray-7" />
            </template>
            <span class="flex-1 truncate text-sm leading-tighter">
              {{ __('Flow') }}
            </span>
            <span
              v-if="!mobile"
              class="mr-2 rounded-1 bg-surface-gray-2 px-0.5 py-0 leading-none"
            >
              <KeyboardShortcut
                combo="Mod+I"
                show-plus
                class="!text-2xs [&_.size-3]:!size-2.5"
              />
            </span>
          </SidebarItem>
        </div>

        <!-- In the rail, a short line splits the rows above from the pages.
             It keeps its height while open, so no row moves on collapse. -->
        <div aria-hidden="true" class="mt-2 flex h-px shrink-0 ps-2">
          <span
            class="w-4 border-t border-outline-gray-2 transition-opacity duration-300"
            :class="isCollapsed ? 'opacity-100' : 'opacity-0'"
          />
        </div>

        <!-- ScrollArea clips its content, which would slice the active row's
             shadow. Widen it to the sidebar edges and pad the viewport back in
             so the shadow has room. While views scroll under the rows above,
             a soft shadow (as on a pinned side panel header) marks the edge. -->
        <ScrollArea
          ref="viewsScrollArea"
          class="-mx-2 min-h-0 flex-1 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:z-[1] before:h-2 before:bg-gradient-to-b before:from-black/[0.06] before:to-transparent dark:before:from-black/40 before:opacity-0 before:transition-opacity before:duration-150 data-[scrolled]:before:opacity-100"
          viewportClass="px-2 pt-2"
          :data-scrolled="viewsScrolled || undefined"
        >
          <div class="flex flex-col gap-1">
            <AppSidebarLink
              v-for="link in mainLinks"
              :key="link.key"
              :link="link"
              :active="activeItem === link.key"
              @select="selectItem"
            />
            <template v-if="isCollapsed">
              <div
                v-if="mainLinks.length && sections.length"
                aria-hidden="true"
                class="my-1 flex h-px ps-2"
              >
                <span class="w-4 border-t border-outline-gray-2" />
              </div>
              <AppSidebarSectionCell
                v-for="section in sections"
                :key="section.key"
                :section="section"
                :activeItem="activeItem"
                @select="selectItem"
              />
            </template>
            <template v-else>
              <!-- Keyed on `opened` too, so a saved Starts closed applies at once. -->
              <AppSidebarSection
                v-for="section in sections"
                :key="`${section.key}:${section.opened}`"
                :section="section"
                :activeItem="activeItem"
                @select="selectItem"
              />
            </template>
          </div>
        </ScrollArea>

        <div class="mt-auto flex flex-col gap-2 pt-2">
          <SidebarNoticeStack v-if="!mobile" :isCollapsed="isCollapsed" />
          <SidebarItem
            v-if="canSendFeedback"
            :label="__('Feedback')"
            @click="openFeedback"
          >
            <template #prefix>
              <LucideMessageSquare class="size-4 text-ink-gray-7" />
            </template>
          </SidebarItem>
          <UserMenu :isCollapsed="isCollapsed" />
        </div>
      </div>
    </Sidebar>
    <SidebarEdge
      v-if="!mobile"
      :collapsed="isCollapsed"
      @toggle="isSidebarCollapsed = !isSidebarCollapsed"
    />
    <Notifications v-if="!mobile" />
  </div>

  <template v-if="!mobile">
    <Settings />
    <CustomizeSidebarDialog />
  </template>
</template>

<script setup>
import AppSidebarLink from '@/components/Layouts/AppSidebarLink.vue'
import AppSidebarSection from '@/components/Layouts/AppSidebarSection.vue'
import AppSidebarSectionCell from '@/components/Layouts/AppSidebarSectionCell.vue'
import UserDropdown from '@/components/UserDropdown.vue'
import {
  doctypeLinkKey,
  getSidebarSections,
  isNewTabClick,
} from '@/utils/navigation'
import { getDoctypeFromSlug } from '@/utils/doctypeRoutes'
import { chatKey, chatRows, hasChatPage } from '@/utils/chat'
import { loadRecentChats, recentChats } from '@/components/FlowChat/askFlow'
import { sidebarItems } from '@/stores/sidebar'
import CustomizeSidebarDialog from '@/components/CustomizeSidebar/CustomizeSidebarDialog.vue'
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import Notifications from '@/components/Notifications.vue'
import LucideSearch from '~icons/lucide/search'
import LucideMessageSquare from '~icons/lucide/message-square'
import FlowIcon from '@/components/Icons/FlowIcon.vue'
import { hasFlowLauncher } from '@/utils/flowLauncher'
import { openCommandPalette } from '@/composables/useCommandPalette'
import Settings from '@/components/Settings/Settings.vue'
import { viewsStore } from '@/stores/views'
import {
  unreadNotificationsCount,
  notificationsStore,
} from '@/stores/notifications'
import { mobileSidebarOpened, closeMobileSidebar } from '@/composables/settings'
import { KeyboardShortcut, ScrollArea, Sidebar, SidebarItem } from 'frappe-ui'
import UserMenu from '@/components/Layouts/UserMenu.vue'
import SidebarNoticeStack from '@/components/Layouts/SidebarNoticeStack.vue'
import { useCanSendTrialFeedback } from '@/composables/trialCard'
import { showTrialFeedbackModal } from '@/composables/modals'
import SidebarEdge from '@/components/Layouts/SidebarEdge.vue'
import { useScroll, useStorage } from '@vueuse/core'
import { ref, computed, watch } from 'vue'
import { useRoute } from 'vue-router'

const props = defineProps({
  mobile: { type: Boolean, default: false },
})

const route = useRoute()

const views = viewsStore()
const { toggle: toggleNotificationPanel } = notificationsStore()

const isSidebarCollapsed = useStorage('isSidebarCollapsed', false)

// The mobile drawer pins the sidebar open, so it is never visually collapsed
// even when the stored rail state says otherwise.
const isCollapsed = computed(() => isSidebarCollapsed.value && !props.mobile)
const canSendFeedback = useCanSendTrialFeedback()
const openFeedback = () => (showTrialFeedbackModal.value = true)

const showFlow = hasFlowLauncher()

const viewsScrollArea = ref(null)
const { y: viewsScrollTop } = useScroll(
  computed(() => viewsScrollArea.value?.viewportElement),
)
const viewsScrolled = computed(() => viewsScrollTop.value > 0)

// With the Chat page, its chats replace the row that opens Flow's panel.
const showChats = hasChatPage(props.mobile)
if (showChats) loadRecentChats()

const allViews = computed(() => {
  const sections = getSidebarSections(sidebarItems.value, views, {
    mobile: props.mobile,
  })
  if (!showChats) return sections
  return [
    ...sections,
    {
      key: 'chats',
      name: __('Chats'),
      opened: true,
      collapsible: true,
      views: chatRows(recentChats.value),
    },
  ]
})
const mainLinks = computed(
  () => allViews.value.find((section) => section.key === 'main')?.views || [],
)
const sections = computed(() =>
  allViews.value.filter((section) => section.key !== 'main'),
)

// A saved view's key is its name; a built-in page's its route name, and a
// DocType row's the key `getSidebarLayout` gives it.
function currentRouteKey() {
  if (route.name === 'Chat') return chatKey(route.params.session)
  if (route.query.view) return route.query.view
  const doctype =
    route.name === 'Generic List' && getDoctypeFromSlug(route.params.slug)
  return doctype ? doctypeLinkKey(doctype) : route.name
}

// Set the highlight on click rather than waiting for the route, since route
// components are lazily imported and the first visit waits on a chunk fetch.
// Modified clicks open a new tab without navigating this one, so they must not
// move the highlight here.
const activeItem = ref(currentRouteKey())

function selectItem(event, key) {
  if (isNewTabClick(event)) return
  activeItem.value = key
  // Selecting the row for the route already open leaves the URL unchanged, so
  // the drawer's navigation watcher never fires. Close it here too.
  if (props.mobile) {
    mobileSidebarOpened.value = false
  }
}

watch(
  () => [route.name, route.params.slug, route.params.session, route.query.view],
  () => (activeItem.value = currentRouteKey()),
)

function onSearchClick() {
  if (props.mobile) closeMobileSidebar(openCommandPalette)
  else openCommandPalette()
}

function onFlowClick() {
  if (props.mobile) closeMobileSidebar(() => window.flow.toggle())
  else window.flow.toggle()
}

function onNotificationsClick(event) {
  if (props.mobile) {
    selectItem(event, 'Notifications')
  } else {
    toggleNotificationPanel()
  }
}
</script>
