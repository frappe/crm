<template>
  <!-- the Deals board, drawn like KanbanView: one column per stage, Won and Lost last -->
  <div class="flex h-full flex-col">
    <header
      class="flex h-[42px] shrink-0 items-center justify-between border-b border-outline-gray-1 px-5"
    >
      <div class="flex items-center gap-1 text-lg">
        <span class="text-ink-gray-5">{{ __('Deals') }}</span>
        <span class="text-ink-gray-4">/</span>
        <span class="lucide-kanban ms-1 size-4 text-ink-gray-7" />
        <span class="text-ink-gray-9">{{ __('Kanban') }}</span>
        <span class="lucide-chevron-down ms-1 size-4 text-ink-gray-6" />
      </div>
      <Button
        variant="solid"
        icon-left="lucide-plus"
        :label="__('Create')"
        tabindex="-1"
      />
    </header>

    <div class="flex h-[60px] shrink-0 items-center gap-2 px-5">
      <Button
        :label="__('Filter')"
        icon-left="lucide-list-filter"
        tabindex="-1"
      />
      <Button
        :label="__('Sort')"
        icon-left="lucide-arrow-down-up"
        tabindex="-1"
      />
    </div>

    <TransitionGroup
      tag="div"
      class="flex min-h-0 flex-1 gap-2 px-3"
      :move-class="MOVE"
      :enter-active-class="FADE"
      enter-from-class="opacity-0"
      :leave-active-class="LEAVE"
      leave-to-class="opacity-0"
    >
      <div
        v-for="stage in stages"
        :key="stage.key"
        class="flex shrink-0 flex-col gap-2.5 p-2.5"
        :style="{ width: `${BOARD_COLUMN}px` }"
      >
        <div
          class="-mx-1 flex h-7 items-center justify-between rounded-4 px-1 transition-colors duration-300 motion-reduce:transition-none"
          :class="hot && !stage.closed && 'bg-surface-amber-2'"
        >
          <div class="flex min-w-0 items-center text-base">
            <span class="flex size-7 shrink-0 items-center justify-center">
              <IndicatorIcon :class="parseColor(stage.color)" />
            </span>
            <span class="truncate text-ink-gray-9">{{ stage.label }}</span>
            <span v-if="stage.deals" class="ms-2 shrink-0 text-ink-gray-5">
              {{ stage.deals.toLocaleString() }}
            </span>
          </div>
          <span
            class="lucide-plus size-4 shrink-0 text-ink-gray-7"
            aria-hidden="true"
          />
        </div>
      </div>
    </TransitionGroup>
  </div>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { BOARD_COLUMN } from './previewCamera'
import { parseColor } from '@/utils'
import { Button } from 'frappe-ui'

defineProps({
  /** The board's columns: [{ key, label, color, deals, closed }]. */
  stages: { type: Array, required: true },
  /** Flow's save is in: the stage headers glow a moment. */
  hot: { type: Boolean, default: false },
})

const MOVE =
  'transition-transform duration-200 ease-in-out motion-reduce:transition-none'
const FADE = 'transition-opacity duration-200 motion-reduce:transition-none'
const LEAVE =
  'absolute transition-opacity duration-150 motion-reduce:transition-none'
</script>
