<template>
  <!-- DesktopLayout: the sidebar, then the page on the base surface -->
  <div class="flex h-full bg-surface-base">
    <PreviewSidebar
      :brand
      :collapsed
      :width="sidebarWidth"
      :active="active"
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
        <PreviewRecord v-else-if="page === 'record'" v-bind="record" />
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
import PreviewDeals from './PreviewDeals.vue'
import PreviewLeads from './PreviewLeads.vue'
import PreviewRecord from './PreviewRecord.vue'
import PreviewSidebar from './PreviewSidebar.vue'
import { SIDEBAR, SWAP } from './previewCamera'
import { RECORDS } from './previewRecord'
import SetupPreviewHome from '@/components/Setup/SetupPreviewHome.vue'
import { computed } from 'vue'

// the page in the window → the sidebar link it lights (route names); a record lights its list
const SIDEBAR_KEYS = { home: 'Home', deals: 'Deals' }

const props = defineProps({
  brand: { type: Object, required: true },
  rows: { type: Array, required: true },
  team: { type: Array, default: null },
  collapsed: { type: Boolean, default: false },
  plannedFaint: { type: Boolean, default: false },
  /** Flow's save is in: drafts show as saved. */
  applied: { type: Boolean, default: false },
  /** The part Flow just changed glows: brand, rows, owners or team. */
  hot: { type: String, default: '' },
  /** The page in the window: leads, deals (the board), record, or home once the CRM opens. */
  page: { type: String, default: 'leads' },
  /** The record page's scene (previewRecord.js getRecordScene), for page `record`. */
  record: { type: Object, default: null },
  /** The deal stages the deals pages show: [{ key, label, color, deals, closed }]. */
  stages: { type: Array, default: () => [] },
  /** The welcome story's team avatars (PreviewLeads `crew`). */
  crew: { type: Array, default: null },
  /** What just changed in the welcome story: { brand, team } glow a moment. */
  glow: { type: Object, default: () => ({}) },
  /** The open sidebar's width in px (the welcome's is narrower on smaller screens). */
  sidebarWidth: { type: Number, default: SIDEBAR },
})

const active = computed(() =>
  props.page === 'record'
    ? RECORDS[props.record.record].route
    : SIDEBAR_KEYS[props.page] || 'Leads',
)
</script>
