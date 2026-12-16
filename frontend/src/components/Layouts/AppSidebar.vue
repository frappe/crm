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
      v-model:collapsed="isCollapsed"
      class="peer/sidebar border-r border-outline-gray-1"
    >
      <!-- a right-click on the sidebar's empty space or its brand; its rows have their own -->
      <ActionContextMenu :groups="sidebarGroups">
        <div class="flex h-full w-full flex-col p-2">
          <UserDropdown :isCollapsed="isCollapsed" />

          <div class="mt-2 flex shrink-0 flex-col gap-1">
            <!-- Search keeps the browser's menu -->
            <SidebarItem
              class="shrink-0"
              :label="__('Search')"
              @click="openCommandPalette"
              @contextmenu.stop
            >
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

            <ActionContextMenu :groups="notificationsGroups">
              <SidebarItem
                id="notifications-btn"
                class="w-full shrink-0"
                :label="__('Notifications')"
                @click="toggleNotificationPanel"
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
            </ActionContextMenu>

            <!-- customers' messages to act on; the count is a number, the rail shows none -->
            <ActionContextMenu :groups="inboxGroups" ownsLinks>
              <SidebarItem
                class="w-full shrink-0"
                :label="__('Inbox')"
                :route="{ name: 'Inbox' }"
                :active="activeItem === 'Inbox'"
                @click="selectItem($event, 'Inbox')"
              >
                <template #prefix>
                  <LucideInbox class="size-4 text-ink-gray-7" />
                </template>
                <span class="flex-1 truncate text-sm leading-tighter">
                  {{ __('Inbox') }}
                </span>
                <Badge
                  v-if="inbox.inboxCount"
                  class="mr-2"
                  :label="inbox.inboxCount"
                  variant="subtle"
                />
              </SidebarItem>
            </ActionContextMenu>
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
            class="-mx-2 min-h-0 flex-1 before:pointer-events-none before:absolute before:inset-x-0 before:top-0 before:z-[1] before:h-1.5 before:bg-gradient-to-b before:from-black/[0.04] before:to-transparent dark:before:from-black/30 before:opacity-0 before:transition-opacity before:duration-150 data-[scrolled]:before:opacity-100"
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
            <SidebarNoticeStack :isCollapsed="isCollapsed" />
            <SidebarItem
              v-if="canSendFeedback"
              :label="__('Feedback')"
              @click="openFeedback"
            >
              <template #prefix>
                <LucideMessageSquare class="size-4 text-ink-gray-7" />
              </template>
            </SidebarItem>
            <!-- the avatar keeps the browser's menu -->
            <div @contextmenu.stop>
              <UserMenu :isCollapsed="isCollapsed" />
            </div>
          </div>
        </div>
      </ActionContextMenu>
    </Sidebar>
    <SidebarEdge
      :collapsed="isCollapsed"
      @toggle="isCollapsed = !isCollapsed"
    />
    <Notifications />
  </div>

  <Settings />
  <CustomizeSidebarDialog />
  <!-- a sidebar view's Edit or Duplicate, from its right-click menu -->
  <ViewModal
    v-if="hostedViewMenu"
    v-model="hostedViewMenu.viewModal.show"
    v-model:view="hostedViewMenu.viewModal.view"
    :doctype="hostedViewMenu.doctype"
    :options="hostedViewMenu.modalOptions"
  />
</template>

<script setup>
import ActionContextMenu from '@/components/ContextMenu/ActionContextMenu.vue'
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
import { chatKey, chatRows, hasChatPage, newChatLink } from '@/utils/chat'
import { loadRecentChats, recentChats } from '@/components/FlowChat/askFlow'
import { sidebarItems } from '@/stores/sidebar'
import CustomizeSidebarDialog from '@/components/CustomizeSidebar/CustomizeSidebarDialog.vue'
import { openEditor } from '@/components/CustomizeSidebar/editor'
import {
  SIDEBAR_MENU,
  customizeSidebarItem,
  getLinkGroups,
  getNotificationsGroups,
  getSidebarGroups,
} from '@/components/Layouts/sidebarMenu'
import ViewModal from '@/components/Modals/ViewModal.vue'
import { isMobileView } from '@/composables/settings'
import NotificationsIcon from '@/components/Icons/NotificationsIcon.vue'
import Notifications from '@/components/Notifications.vue'
import LucideSearch from '~icons/lucide/search'
import LucideMessageSquare from '~icons/lucide/message-square'
import LucideInbox from '~icons/lucide/inbox'
import { openCommandPalette } from '@/composables/useCommandPalette'
import Settings from '@/components/Settings/Settings.vue'
import { viewsStore } from '@/stores/views'
import { inboxStore } from '@/stores/inbox'
import {
  notifications,
  unreadNotificationsCount,
  notificationsStore,
} from '@/stores/notifications'
import { KeyboardShortcut, ScrollArea, Sidebar, SidebarItem } from 'frappe-ui'
import UserMenu from '@/components/Layouts/UserMenu.vue'
import SidebarNoticeStack from '@/components/Layouts/SidebarNoticeStack.vue'
import { useCanSendTrialFeedback } from '@/composables/trialCard'
import { showTrialFeedbackModal } from '@/composables/modals'
import SidebarEdge from '@/components/Layouts/SidebarEdge.vue'
import { useShortcut } from '@/composables/useKeyboardShortcuts'
import { SHORTCUTS } from '@/utils/shortcuts'
import { useScroll, useStorage } from '@vueuse/core'
import { ref, computed, provide, shallowRef, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { copyToClipboard } from '@/utils'

const route = useRoute()
const router = useRouter()
const inbox = inboxStore()

const views = viewsStore()
const { toggle: toggleNotificationPanel, markAllAsRead } = notificationsStore()

const isCollapsed = useStorage('isSidebarCollapsed', false)
const toggleSidebar = () => (isCollapsed.value = !isCollapsed.value)
useShortcut({ shortcut: SHORTCUTS.toggleSidebar, action: toggleSidebar })

// right-click menus: Customize sidebar as the brand menu has it (not on a phone)
const customizeItem = () =>
  isMobileView.value ? null : customizeSidebarItem(openEditor)
const hostedViewMenu = shallowRef(null)
provide(SIDEBAR_MENU, {
  customizeItem,
  hostViewMenu: (viewMenu) => (hostedViewMenu.value = viewMenu),
})
const sidebarGroups = computed(() =>
  getSidebarGroups(
    { isCollapsed: isCollapsed.value, toggle: toggleSidebar },
    customizeItem(),
  ),
)
const notificationsGroups = computed(() =>
  getNotificationsGroups(
    { hasNotifications: Boolean(notifications.data?.length), markAllAsRead },
    customizeItem(),
  ),
)

const inboxHref = () =>
  new URL(router.resolve({ name: 'Inbox' }).href, window.location.origin).href
const inboxGroups = computed(() =>
  getLinkGroups({
    openInNewTab: () => window.open(inboxHref(), '_blank', 'noopener'),
    copyLink: () => copyToClipboard(inboxHref()),
    customizeItem: customizeItem(),
  }),
)

const canSendFeedback = useCanSendTrialFeedback()
const openFeedback = () => (showTrialFeedbackModal.value = true)

const viewsScrollArea = ref(null)
const { y: viewsScrollTop } = useScroll(
  computed(() => viewsScrollArea.value?.viewportElement),
)
const viewsScrolled = computed(() => viewsScrollTop.value > 0)

const showChats = hasChatPage()
if (showChats) loadRecentChats()

const allViews = computed(() =>
  getSidebarSections(sidebarItems.value, views, {
    fills: showChats ? { chats: chatsSection } : {},
  }),
)

function chatsSection() {
  const newChat = newChatLink()
  const chats = chatRows(recentChats.value)
  return {
    action: newChat,
    // the open sidebar has New chat in the title of the section; the rail has no title
    views: isCollapsed.value ? [newChat, ...chats] : chats,
    collapsible: chats.length > 0,
  }
}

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
}

watch(
  () => [route.name, route.params.slug, route.params.session, route.query.view],
  () => (activeItem.value = currentRouteKey()),
)
</script>
