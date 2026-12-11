<template>
  <div
    class="flex h-full w-full flex-col overflow-hidden rounded-4 border border-outline-elevation-2 bg-surface-elevation-2"
  >
    <div class="flex shrink-0 items-start gap-2 pb-3 pl-4 pr-2 pt-4">
      <div class="flex min-w-0 flex-1 flex-col gap-1">
        <div class="flex h-6 min-w-0 items-center">
          <span class="truncate text-xl-semibold text-ink-gray-9">
            {{ title }}
          </span>
        </div>
        <slot name="subtitle">
          <div
            v-if="config && subtitleParts"
            class="flex min-w-0 items-center gap-1 text-base text-ink-gray-5"
          >
            <span v-if="subtitleParts[0]" class="shrink-0">
              {{ subtitleParts[0] }}
            </span>
            <PeriodPicker
              class="h-5 shrink-0 text-base"
              :period="doctype"
              :labels="RECORD_LABELS"
              @change="
                (value) => emit('update:config', { ...config, doctype: value })
              "
            />
            <span class="truncate">{{ subtitleParts[1] }}</span>
          </div>
          <span v-else class="truncate text-base text-ink-gray-5">
            {{ subtitle.replace('{0}', RECORD_LABELS[doctype]) }}
          </span>
        </slot>
      </div>
      <div v-if="$slots.tabs" class="shrink-0">
        <slot name="tabs" />
      </div>
    </div>

    <div class="flex min-h-0 flex-1 flex-col overflow-y-auto px-2">
      <div
        v-if="loading"
        :aria-label="__('Loading')"
        aria-busy="true"
        class="flex min-h-0 flex-1 flex-col overflow-hidden"
      >
        <Skeleton
          v-if="skeleton === 'block'"
          class="mx-2 mb-3 flex-1 rounded-4"
        />
        <template v-else>
          <div
            v-for="row in SKELETON_ROWS"
            :key="row"
            class="flex h-10 shrink-0 items-center justify-between gap-4 px-2"
          >
            <Skeleton class="h-3.5 w-2/5 rounded" />
            <Skeleton class="h-3.5 w-12 rounded" />
          </div>
        </template>
      </div>
      <EmptyState
        v-else-if="!rows.length"
        inline
        centered
        width="sm"
        class="!px-0 pb-10"
        :description="emptyText"
        :icon="emptyIcon"
      />
      <slot v-else :rows="rows" />
    </div>

    <div
      v-if="$slots.footer || (viewAll && total)"
      class="flex h-8 shrink-0 items-center justify-end px-2"
    >
      <slot name="footer" />
      <Button
        v-if="viewAll && total"
        variant="ghost"
        :label="__('View all')"
        iconRight="lucide-arrow-right"
        :route="viewAll"
      />
    </div>
  </div>
</template>
<script setup>
import PeriodPicker from '@/components/Home/PeriodPicker.vue'
import EmptyState from '@/components/ListViews/EmptyState.vue'
import { RECORD_LABELS } from '@/utils/home'
import { Skeleton } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  title: { type: String, required: true },
  // With a config, {0} in the subtitle becomes the Lead, Deal or Both picker
  subtitle: { type: String, required: true },
  resource: { type: Object, required: true },
  config: { type: Object, default: null },
  viewAll: { type: Object, default: null },
  emptyText: { type: String, required: true },
  emptyIcon: { type: String, default: 'lucide-check-circle-2' },
  // 'rows' for lists and tables, 'block' for a chart
  skeleton: { type: String, default: 'rows' },
})

// More than any widget's body fits; the body clips the rest
const SKELETON_ROWS = 8

const emit = defineEmits(['update:config'])

const doctype = computed(() => props.config?.doctype || 'Both')
const rows = computed(() => props.resource.data?.rows || [])
const total = computed(() => props.resource.data?.total || 0)
const loading = computed(() => props.resource.loading && !props.resource.data)

const subtitleParts = computed(() => {
  if (!props.subtitle.includes('{0}')) return null
  return props.subtitle.split('{0}').map((part) => part.trim())
})
</script>
