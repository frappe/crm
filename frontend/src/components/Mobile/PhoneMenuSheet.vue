<!-- The phone's Menu tab: CRM's pages, the sidebar's views and the other apps as a grid of tiles. -->
<template>
  <BottomSheet v-model:open="open" :title="appName">
    <nav class="flex flex-col gap-5 px-4 pb-8" :aria-label="appName">
      <section
        v-for="section in sections"
        :key="section.label"
        class="flex flex-col gap-3"
      >
        <h3 v-if="section.label" class="text-sm text-ink-gray-5">
          {{ section.label }}
        </h3>
        <div class="grid grid-cols-4 gap-x-2 gap-y-4">
          <RouterLink
            v-for="tile in section.tiles"
            :key="tile.key"
            :to="tile.to"
            :class="TILE_CELL"
            :aria-current="tile.key === currentKey ? 'page' : undefined"
          >
            <span :class="[TILE, tileTone(tile.key === currentKey)]">
              <Icon :icon="tile.icon" class="size-5" />
            </span>
            <span :class="[TILE_LABEL, labelTone(tile.key === currentKey)]">
              {{ tile.label }}
            </span>
          </RouterLink>
          <button
            v-if="!section.label && showFlow"
            type="button"
            :class="TILE_CELL"
            @click="openFlow"
          >
            <span :class="[TILE, tileTone(false)]">
              <FlowIcon class="size-5" />
            </span>
            <span :class="[TILE_LABEL, labelTone(false)]">
              {{ __('Flow') }}
            </span>
          </button>
        </div>
      </section>

      <section
        v-if="showApps"
        class="flex flex-col gap-3 border-t border-outline-gray-1 pt-4"
      >
        <h3 class="text-sm text-ink-gray-5">{{ __('Apps') }}</h3>
        <div class="grid grid-cols-4 gap-x-2 gap-y-4">
          <button
            type="button"
            :class="TILE_CELL"
            aria-current="page"
            @click="open = false"
          >
            <span :class="[TILE, tileTone(true)]">
              <BrandLogo v-model="brand" class="size-6" />
            </span>
            <span :class="[TILE_LABEL, labelTone(true)]">{{ appName }}</span>
          </button>
          <a
            v-for="app in apps.data || []"
            :key="app.name"
            :href="app.route"
            :class="TILE_CELL"
          >
            <span :class="[TILE, tileTone(false)]">
              <img :src="app.logo" alt="" class="size-6 rounded-3" />
            </span>
            <span :class="[TILE_LABEL, labelTone(false)]">{{ app.title }}</span>
          </a>
        </div>
      </section>
    </nav>
  </BottomSheet>
</template>

<script setup>
import BrandLogo from '@/components/BrandLogo.vue'
import Icon from '@/components/Icon.vue'
import FlowIcon from '@/components/Icons/FlowIcon.vue'
import { useApps } from '@/composables/appMenu'
import { useBackClose } from '@/composables/phone'
import { getSettings } from '@/stores/settings'
import { viewsStore } from '@/stores/views'
import { hasFlowLauncher } from '@/utils/flowLauncher'
import { currentMenuKey, getMenuSections } from './menuSections'
import { useCloseOnNavigation } from './closeOnNavigation'
import { BottomSheet } from 'frappe-ui'
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const open = defineModel('open', { type: Boolean, default: false })

const TILE_CELL = 'flex min-w-0 flex-col items-center gap-1.5'
const TILE = 'flex size-12 items-center justify-center rounded-5'
const TILE_LABEL =
  'line-clamp-2 w-full break-words text-center text-xs leading-tight'

const route = useRoute()
const { settings, brand } = getSettings()
const { getPinnedViews, getPublicViews } = viewsStore()
const apps = useApps()
const showFlow = hasFlowLauncher()

const appName = computed(() => __(brand.name || 'CRM'))
const currentKey = computed(() => currentMenuKey(route))
const sections = computed(() =>
  getMenuSections({
    publicViews: getPublicViews(),
    pinnedViews: getPinnedViews(),
  }),
)
// Apps sit in the app menu on a computer; it lists them unless FCRM Settings hides them.
const showApps = computed(() =>
  (settings.value?.dropdown_items || []).some(
    (item) => item.is_standard && item.name1 === 'app_selector' && !item.hidden,
  ),
)

useBackClose(open, () => (open.value = false))
useCloseOnNavigation(() => (open.value = false))

function openFlow() {
  open.value = false
  window.flow.toggle()
}

function tileTone(isCurrent) {
  return isCurrent
    ? 'bg-surface-gray-4 text-ink-gray-9'
    : 'bg-surface-gray-2 text-ink-gray-7'
}

function labelTone(isCurrent) {
  return isCurrent ? 'font-medium text-ink-gray-9' : 'text-ink-gray-7'
}
</script>
