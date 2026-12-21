<template>
  <!-- a sample deal's page with its status menu drawn open: a real Dropdown would leave the scaled preview -->
  <div class="flex h-full flex-col">
    <SetupPreviewHeader>
      <template #left>
        <ViewBreadcrumbs :label="__('Deals')" :route="{ name: 'Deals' }">
          <span
            class="min-w-0 truncate px-1 py-1 text-lg-medium text-ink-gray-9"
          >
            {{ title }}
          </span>
        </ViewBreadcrumbs>
      </template>
      <template #right>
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
      </template>
    </SetupPreviewHeader>
    <div class="flex h-10 shrink-0 items-center gap-5 px-5 text-base">
      <span class="text-ink-gray-9">{{ __('Activity') }}</span>
      <span class="text-ink-gray-5">{{ __('Emails') }}</span>
      <span class="text-ink-gray-5">{{ __('Calls') }}</span>
      <span class="text-ink-gray-5">{{ __('Notes') }}</span>
      <span class="text-ink-gray-5">{{ __('Tasks') }}</span>
    </div>
    <!-- its Activity: how a new deal starts, faint behind the menu -->
    <div class="flex flex-col px-5 pt-2 text-base text-ink-gray-5">
      <div
        v-for="line in activity"
        :key="line"
        class="flex h-9 items-center gap-2"
      >
        <span class="lucide-circle-dot size-4 text-ink-gray-4" />
        {{ line }}
      </div>
    </div>
  </div>
</template>

<script setup>
import SetupPreviewHeader from '@/components/Setup/SetupPreviewHeader.vue'
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import ViewBreadcrumbs from '@/components/ViewBreadcrumbs.vue'
import { parseColor } from '@/utils'
import { Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The deal's stages: [{ key, label, color, closed }]. */
  stages: { type: Array, required: true },
  /** Flow's save is in: the menu glows a moment. */
  hot: { type: Boolean, default: false },
})

// a sample deal, as the welcome story's leads are; a new deal starts at the first stage
const title = 'Globex'
const current = computed(() => props.stages[0])
const activity = computed(() => [
  __('You created this deal'),
  __('Status set to {0}', [current.value?.label ?? '']),
])
</script>
