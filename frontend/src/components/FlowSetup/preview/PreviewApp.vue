<template>
  <!-- DesktopLayout: the sidebar, then the page on the base surface -->
  <div class="flex h-full bg-surface-base">
    <PreviewSidebar
      :brand
      :collapsed
      :active="SIDEBAR_KEYS[page] || 'Leads'"
      :glow="glow.brand || hot === 'brand'"
    />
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
          :lane="lane && lane - (collapsed ? RAIL : SIDEBAR)"
        />
      </Transition>
    </div>
  </div>
</template>

<script setup>
import PreviewDeal from './PreviewDeal.vue'
import PreviewDeals from './PreviewDeals.vue'
import PreviewLeads from './PreviewLeads.vue'
import PreviewSidebar from './PreviewSidebar.vue'
import { RAIL, SIDEBAR, SWAP } from './previewCamera'
import SetupPreviewHome from '@/components/Setup/SetupPreviewHome.vue'

// the page in the window → the sidebar link it lights (route names)
const SIDEBAR_KEYS = { home: 'Home', deals: 'Deals', deal: 'Deals' }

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
  /** How wide the window's part left of its fade is, in the app's pixels (PreviewLeads `lane`). */
  lane: { type: Number, default: 0 },
})
</script>
