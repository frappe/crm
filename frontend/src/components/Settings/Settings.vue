<template>
  <SettingsPhone v-if="isPhone" />
  <Dialog
    v-else
    :open="showSettings"
    :size="'5xl'"
    :dismissible="!disableSettingModalOutsideClick"
    bare
    @update:open="(open) => !open && closeSettings()"
  >
    <template #default>
      <Dialog.Title class="sr-only">{{ __('Settings') }}</Dialog.Title>
      <div class="flex h-[calc(100vh_-_8rem)] bg-surface-gray-1">
        <ScrollArea
          ref="sidebarContainer"
          class="m-1 w-56 shrink-0 rounded-l-6 bg-surface-gray-1"
          viewportClass="[&>div]:flex [&>div]:flex-col"
        >
          <template v-for="(tab, i) in tabs" :key="tab.label">
            <div v-if="!tab.hideLabel && i != 0" class="mx-1 mb-0.5 mt-[5px]" />
            <div
              v-if="!tab.hideLabel"
              class="h-7.5 px-2 py-[7px] my-[3px] flex cursor-pointer gap-1.5 text-xs-medium text-ink-gray-5 transition-all duration-300 ease-in-out sticky top-0 z-10 bg-surface-gray-1"
            >
              <span>{{ __(tab.label) }}</span>
            </div>
            <nav class="space-y-[3px] px-1">
              <SidebarItem
                v-for="item in tab.items"
                :key="item.key"
                :label="__(item.label)"
                :data-page="item.key"
                :active="activeTab?.key == item.key"
                :autofocus="activeTab?.key == item.key"
                class="w-full"
                :class="
                  activeTab?.key != item.key && 'hover:!bg-surface-gray-3'
                "
                @click="openSettings(item.key)"
              >
                <template #prefix>
                  <Icon :icon="item.icon" class="size-4 text-ink-gray-7" />
                </template>
              </SidebarItem>
            </nav>
          </template>
        </ScrollArea>
        <!-- each page fills the box and scrolls its own body -->
        <ScrollArea
          ref="pageContainer"
          class="flex-1 bg-surface-elevation-2"
          viewportClass="[&>div]:flex [&>div]:h-full [&>div]:flex-col"
        >
          <component :is="activeTab.component" v-if="activeTab" />
        </ScrollArea>
      </div>
    </template>
  </Dialog>
</template>
<script setup>
import SettingsPhone from '@/components/Settings/SettingsPhone.vue'
import Icon from '@/components/Icon.vue'
import { useSettingsTabs } from '@/components/Settings/settingsTabs'
import { useSettingReveal } from '@/components/Settings/revealSetting'
import {
  showSettings,
  activeSettingsPage,
  disableSettingModalOutsideClick,
  openSettings,
  closeSettings,
  replaceSettingsPage,
} from '@/composables/settings'
import { isPhone } from '@/composables/phone'
import { isSettingsHash } from '@/utils/settingsHash'
import { Dialog, ScrollArea, SidebarItem } from 'frappe-ui'
import { computed, ref, watch, nextTick, onBeforeUnmount } from 'vue'
import { useRouter } from 'vue-router'

const { tabs, pages, findPage, getVisiblePage } = useSettingsTabs()

const sidebarContainer = ref(null)
const pageContainer = ref(null)
useSettingReveal(() => pageContainer.value?.viewportElement)

// An unknown key opens the first page.
const activeTab = computed(
  () => getVisiblePage(activeSettingsPage.value) || pages.value[0],
)

// The address names its page by key: a label from an older caller becomes
// its key, and on a computer a bare "#settings" names the page it opens.
// A key the user cannot see stays, so it opens once they can (WhatsApp loads late).
watch(
  [showSettings, activeSettingsPage, isPhone],
  () => {
    if (!showSettings.value) return
    const key = activeSettingsPage.value
      ? findPage(activeSettingsPage.value)?.key
      : !isPhone.value && activeTab.value.key
    if (key && key !== activeSettingsPage.value) replaceSettingsPage(key)
  },
  { immediate: true },
)

// A builder with unsaved work blocks closing, so Back must not close Settings either.
const stopGuard = useRouter().beforeEach(
  (to, from) =>
    !(
      disableSettingModalOutsideClick.value &&
      isSettingsHash(from.hash) &&
      !isSettingsHash(to.hash)
    ),
)
onBeforeUnmount(stopGuard)

// Scroll the settings sidebar so the active page is in view (e.g. when opened
// deep-linked from onboarding, so the user sees where they landed).
function scrollActiveIntoView() {
  nextTick(() => {
    const el = sidebarContainer.value?.viewportElement?.querySelector(
      `[data-page="${activeTab.value?.key}"]`,
    )
    el?.scrollIntoView({ block: 'nearest' })
  })
}

watch([showSettings, activeTab], ([open]) => open && scrollActiveIntoView())
</script>
