<template>
  <!-- the Deals page's Kanban view, from CRM's own parts: its header and controls as GenericList draws them, columns as KanbanView -->
  <div class="flex h-full flex-col">
    <SetupPreviewHeader>
      <template #left>
        <ViewBreadcrumbs
          :model-value="VIEW_CRUMB"
          :label="__('Deals')"
          :route="{ name: 'Deals' }"
        />
      </template>
      <template #right>
        <Button
          v-if="isAdmin()"
          :label="__('Open in Desk')"
          icon-left="lucide-external-link"
          tabindex="-1"
        />
        <Button
          variant="solid"
          :label="__('Create')"
          icon-left="lucide-plus"
          tabindex="-1"
        />
      </template>
    </SetupPreviewHeader>

    <!-- GenericListControls: the quick filter, then Filter and More -->
    <div class="flex items-start justify-between gap-2 px-5 pb-2 pt-3">
      <div class="flex min-w-0 flex-1 flex-col">
        <QuickFilterInputs :fields="QUICK_FILTERS" :filters="[]" />
      </div>
      <div class="flex shrink-0 items-center gap-2">
        <Button
          :label="__('Filter')"
          icon-left="lucide-list-filter"
          tabindex="-1"
        />
        <Button icon="lucide-ellipsis" :label="__('More')" tabindex="-1" />
      </div>
    </div>

    <TransitionGroup
      tag="div"
      class="mx-2.5 flex min-h-0 flex-1 pb-3.5"
      :move-class="MOVE"
      :enter-active-class="FADE"
      enter-from-class="opacity-0"
      :leave-active-class="LEAVE"
      leave-to-class="opacity-0"
    >
      <div
        v-for="stage in stages"
        :key="stage.key"
        class="flex shrink-0 flex-col gap-2.5 rounded-6 p-2.5"
        :style="{ width: `${BOARD_COLUMN}px` }"
      >
        <div
          class="-mx-1 flex items-center justify-between gap-2 rounded-4 px-1 transition-colors duration-300 motion-reduce:transition-none"
          :class="hot && !stage.closed && 'bg-surface-amber-2'"
        >
          <div class="flex min-w-0 items-center text-base">
            <Button variant="ghost" size="sm" tabindex="-1">
              <IndicatorIcon :class="parseColor(stage.color)" />
            </Button>
            <span class="truncate text-ink-gray-9">{{ stage.label }}</span>
            <span v-if="stage.deals" class="ms-2 shrink-0 text-ink-gray-5">
              {{ stage.deals.toLocaleString() }}
            </span>
          </div>
          <Button icon="lucide-plus" variant="ghost" tabindex="-1" />
        </div>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup>
import { BOARD_COLUMN } from './previewCamera'
import { getDealQuickFilterFields } from './previewList'
import SetupPreviewHeader from '@/components/Setup/SetupPreviewHeader.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import KanbanIcon from '@/components/Icons/KanbanIcon.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { usersStore } from '@/stores/users'
import { parseColor } from '@/utils'
import QuickFilterInputs from '@framework/ui/components/QuickFilter/QuickFilterInputs.vue'
import { Button } from 'frappe-ui'
import { markRaw } from 'vue'

defineProps({
  /** The board's columns: [{ key, label, color, deals, closed }]. */
  stages: { type: Array, required: true },
  /** Flow's save is in: the stage headers glow a moment. */
  hot: { type: Boolean, default: false },
})

const { isAdmin } = usersStore()

// the Kanban view's crumb; it has no menu in the preview
const VIEW_CRUMB = {
  viewsDropdownOptions: [],
  currentView: { label: __('Kanban'), icon: markRaw(KanbanIcon) },
}

const QUICK_FILTERS = getDealQuickFilterFields()

const MOVE =
  'transition-transform duration-200 ease-in-out motion-reduce:transition-none'
const FADE = 'transition-opacity duration-200 motion-reduce:transition-none'
const LEAVE =
  'absolute transition-opacity duration-150 motion-reduce:transition-none'
</script>
