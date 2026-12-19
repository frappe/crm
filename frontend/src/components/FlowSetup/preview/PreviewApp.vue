<template>
  <div class="flex h-full bg-surface-base">
    <!-- once the CRM opens, the real sidebar's width, so the app takes over in place -->
    <Sidebar
      :width="page === 'home' ? '15rem' : '14rem'"
      :collapsed="collapsed"
      class="shrink-0 border-e border-outline-gray-1 !duration-[400ms] !ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:!transition-none"
    >
      <div class="flex h-full flex-col p-2">
        <div
          data-story="brand"
          class="flex h-9 items-center rounded-4 px-1 transition-colors duration-300 motion-reduce:transition-none"
          :class="(glow.brand || hot === 'brand') && 'bg-surface-amber-2'"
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
              class="h-6 max-w-12 shrink-0"
            />
          </Transition>
          <div
            class="flex min-w-0 flex-1 items-center transition-opacity duration-300"
            :class="collapsed ? 'opacity-0' : 'ms-2'"
          >
            <Transition v-bind="SWAP">
              <span
                :key="brand.name"
                class="truncate text-base font-medium leading-none text-ink-gray-9"
              >
                {{ brand.name || __('CRM') }}
              </span>
            </Transition>
            <span
              class="lucide-chevron-down ms-auto size-4 shrink-0 text-ink-gray-5"
            />
          </div>
        </div>
        <nav class="mt-2 flex flex-col gap-1">
          <SidebarItem :label="__('Search')">
            <template #prefix>
              <span class="lucide-search size-4 text-ink-gray-7" />
            </template>
          </SidebarItem>
          <SidebarItem :label="__('Notifications')">
            <template #prefix>
              <span class="lucide-bell size-4 text-ink-gray-7" />
            </template>
          </SidebarItem>
          <SidebarItem
            v-for="(item, index) in navigationItems"
            :key="item.key"
            :label="__(item.label)"
            :active="item.key === (page === 'deal' ? 'deals' : page)"
            :class="index === 0 && 'mt-4'"
          >
            <template #prefix>
              <component :is="item.icon" class="size-4 text-ink-gray-7" />
            </template>
          </SidebarItem>
        </nav>
      </div>
    </Sidebar>
    <!-- "Open your CRM" lands on Home, drawn from the real page, so the app takes over without a cut -->
    <div class="relative min-w-0 flex-1 overflow-hidden">
      <Transition v-bind="SWAP">
        <SetupPreviewHome v-if="page === 'home'" />
        <PreviewDeals
          v-else-if="page === 'deals'"
          :stages
          :hot="hot === 'stages'"
        />
        <PreviewDeal
          v-else-if="page === 'deal'"
          :stages
          :title="brand.name || __('Untitled')"
          :hot="hot === 'stages'"
        />
        <PreviewLeads
          v-else
          :rows
          :team
          :planned-faint="plannedFaint"
          :crew
          :crew-glow="glow.team"
          :applied
          :hot
        />
      </Transition>
    </div>
  </div>
</template>

<script setup>
import PreviewDeal from './PreviewDeal.vue'
import PreviewDeals from './PreviewDeals.vue'
import PreviewLeads from './PreviewLeads.vue'
import SetupPreviewHome from '@/components/Setup/SetupPreviewHome.vue'
import BrandLogo from '@/components/BrandLogo.vue'
import { navigationItems } from '@/utils/navigation'
import { Avatar, Sidebar, SidebarItem } from 'frappe-ui'

defineProps({
  brand: { type: Object, required: true },
  rows: { type: Array, required: true },
  team: { type: Array, default: null },
  collapsed: { type: Boolean, default: false },
  plannedFaint: { type: Boolean, default: false },
  /** Flow's save is in: drafts show as saved. */
  applied: { type: Boolean, default: false },
  /** The part Flow just changed glows: brand, rows, owners or team. */
  hot: { type: String, default: '' },
  /** The page in the window: leads, deals (the board), deal, or home once the CRM opens. */
  page: { type: String, default: 'leads' },
  /** The deal stages the deals pages show: [{ key, label, color, deals, closed }]. */
  stages: { type: Array, default: () => [] },
  /** The welcome story's team avatars (PreviewLeads `crew`). */
  crew: { type: Array, default: null },
  /** What just changed in the welcome story: { brand, team } glow a moment. */
  glow: { type: Object, default: () => ({}) },
})

const SWAP = {
  mode: 'out-in',
  enterActiveClass:
    'transition-opacity duration-200 motion-reduce:transition-none',
  enterFromClass: 'opacity-0',
  leaveActiveClass:
    'transition-opacity duration-100 motion-reduce:transition-none',
  leaveToClass: 'opacity-0',
}
</script>
