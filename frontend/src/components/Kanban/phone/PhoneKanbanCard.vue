<!-- A kanban card at phone width: the title, one line of card fields, then the time and Move to. -->
<template>
  <div
    class="relative flex flex-col rounded-6 border border-outline-gray-1 bg-surface-base px-3 pb-2 pt-2.5 text-base shadow-sm"
  >
    <RouterLink
      :to="route"
      class="flex flex-col gap-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-outline-gray-3"
      draggable="false"
    >
      <div class="flex min-w-0 items-center gap-2">
        <Avatar
          v-if="image !== undefined"
          :image="image"
          :label="title"
          size="sm"
        />
        <span class="truncate text-base-medium text-ink-gray-9">
          {{ title }}
        </span>
      </div>
      <span v-if="line" class="truncate text-sm text-ink-gray-6">
        {{ line }}
      </span>
    </RouterLink>
    <div class="mt-1.5 flex items-center justify-between gap-2 text-sm">
      <span class="min-w-0 truncate tabular-nums text-ink-gray-4">
        {{ title !== record.name ? record.name : '' }}
      </span>
      <div class="flex shrink-0 items-center gap-1 text-ink-gray-5">
        <span v-if="record.modified" class="whitespace-nowrap">
          {{ timestampCell(record.modified).timeAgo }}
        </span>
        <DropdownSheet :options="moveOptions" :title="__('Move to')">
          <Button
            size="sm"
            variant="ghost"
            icon="lucide-ellipsis"
            :aria-label="__('Move to another column')"
          />
        </DropdownSheet>
      </div>
    </div>
  </div>
</template>

<script setup>
import DropdownSheet from '@/components/DropdownSheet.vue'
import { timestampCell } from '@/composables/useTimelinePreferences'
import { getPhoneLine } from '@/utils/genericListPhone'
import { Avatar } from 'frappe-ui'
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

const props = defineProps({
  record: { type: Object, required: true },
  route: { type: [Object, String], required: true },
  titleField: { type: String, default: '' },
  // CRM columns for the card fields, the column field left out
  fields: { type: Array, default: () => [] },
  // linkTitles, meta and formatters, as getCell takes them
  cellOptions: { type: Object, default: () => ({}) },
  // [{label, selected, onClick}]: the other columns
  moveOptions: { type: Array, default: () => [] },
})

const title = computed(
  () => props.record[props.titleField] || props.record.name,
)
const line = computed(() =>
  getPhoneLine(props.record, props.fields, props.cellOptions),
)
// the image field, when the card's record carries it
const image = computed(() => {
  const field = props.cellOptions.meta?.image_field
  return field && field in props.record ? props.record[field] : undefined
})
</script>
