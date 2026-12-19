<template>
  <!-- a deal's header with its status menu drawn open: a real Dropdown would leave the scaled preview -->
  <div class="flex h-full flex-col" :style="{ width: `${DEAL_WIDTH}px` }">
    <header
      class="flex h-[42px] shrink-0 items-center justify-between border-b border-outline-gray-1 px-5"
    >
      <div class="flex min-w-0 items-center gap-1 text-lg">
        <span class="text-ink-gray-5">{{ __('Deals') }}</span>
        <span class="text-ink-gray-4">/</span>
        <span class="truncate text-ink-gray-9">{{ title }}</span>
      </div>
      <div class="relative">
        <Button
          :label="current?.label"
          icon-right="lucide-chevron-down"
          tabindex="-1"
        >
          <template #prefix>
            <IndicatorIcon :class="parseColor(current?.color)" />
          </template>
        </Button>
        <div
          class="absolute end-0 top-9 z-10 w-52 rounded-6 bg-surface-elevation-2 p-1.5 shadow-2xl ring-1 ring-black ring-opacity-5 transition-colors duration-300 motion-reduce:transition-none"
          :class="hot && '!bg-surface-amber-2'"
        >
          <div
            v-for="stage in stages"
            :key="stage.key"
            class="flex h-7 items-center gap-2 rounded-4 px-2 text-base text-ink-gray-8"
            :class="stage === current && 'bg-surface-gray-3'"
          >
            <IndicatorIcon :class="parseColor(stage.color)" />
            <span class="truncate">{{ stage.label }}</span>
          </div>
        </div>
      </div>
    </header>
    <div class="flex h-10 shrink-0 items-center gap-5 px-5 text-base">
      <span class="text-ink-gray-9">{{ __('Activity') }}</span>
      <span class="text-ink-gray-5">{{ __('Emails') }}</span>
      <span class="text-ink-gray-5">{{ __('Calls') }}</span>
      <span class="text-ink-gray-5">{{ __('Notes') }}</span>
      <span class="text-ink-gray-5">{{ __('Tasks') }}</span>
    </div>
  </div>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import { DEAL_WIDTH } from './previewCamera'
import { parseColor } from '@/utils'
import { Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The deal's stages: [{ key, label, color, closed }]. */
  stages: { type: Array, required: true },
  /** The deal's organization, or the brand: the page's title. */
  title: { type: String, default: '' },
  /** Flow's save is in: the menu glows a moment. */
  hot: { type: Boolean, default: false },
})

// a new deal starts at the first stage
const current = computed(() => props.stages[0])
</script>
