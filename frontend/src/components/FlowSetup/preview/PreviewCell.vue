<template>
  <!-- Assigned To: AvatarStackCell's one-person look; the owner may be an invitee, not a user yet -->
  <span
    v-if="column.key === '_assign'"
    :data-story="`owner-${index}`"
    class="-mx-1.5 flex min-h-7 min-w-0 items-center rounded-4 px-1.5"
    :class="[FLASH, (item.ownerFlash || hot === 'owners') && GLOW]"
  >
    <Transition v-bind="OWNER_IN">
      <span
        v-if="item.owner"
        :key="item.owner.name"
        class="flex min-w-0 items-center gap-1"
        :class="item.planned && plannedFaint && 'opacity-60'"
      >
        <Avatar
          class="shrink-0 ring-2 ring-outline-base"
          :label="item.owner.name"
          :image="item.owner.image"
          size="sm"
        />
        <span class="truncate text-base text-ink-gray-7">
          {{ item.owner.name }}
        </span>
      </span>
    </Transition>
  </span>
  <!-- the other columns are GenericCell's, filling in from a skeleton bar -->
  <PreviewFill
    v-else
    :data-story="STORY[column.key] && `${STORY[column.key]}-${index}`"
    :ghost="item.ghost"
    :bar="BARS[column.key]"
  >
    <span
      class="flex min-w-0 items-center"
      :class="[
        column.key === 'lead_name' && ['-mx-1.5 rounded-4 px-1.5 py-1', FLASH],
        column.key === 'lead_name' && (item.flash || hot === 'rows') && GLOW,
        column.key === 'status' &&
          'text-ink-gray-3 [&_svg]:transition-colors [&_svg]:duration-200 motion-reduce:[&_svg]:transition-none',
      ]"
    >
      <GenericCell
        :column
        :record="getCellRecord(item)"
        :options="getCellOptions(item)"
      />
    </span>
  </PreviewFill>
</template>

<script setup>
import PreviewFill from './PreviewFill.vue'
import { getCellOptions, getCellRecord } from './previewList'
import GenericCell from '@/components/ListViews/GenericCell.vue'
import { Avatar } from 'frappe-ui'

defineProps({
  item: { type: Object, required: true },
  index: { type: Number, required: true },
  column: { type: Object, required: true },
  /** The part Flow just changed glows: rows or owners. */
  hot: { type: String, default: '' },
  /** Owners the rule would give show faint while the rule is a draft. */
  plannedFaint: { type: Boolean, default: false },
})

// the welcome story points at a row's name and status
const STORY = { lead_name: 'row', status: 'status' }
const BARS = {
  lead_name: 'w-28',
  source: 'w-16',
  status: 'w-14',
  organization: 'w-24',
}

// what just changed glows a moment
const FLASH = 'transition-colors duration-300 motion-reduce:transition-none'
const GLOW = 'bg-surface-amber-2'

const OWNER_IN = {
  mode: 'out-in',
  enterActiveClass: 'transition duration-300 motion-reduce:transition-none',
  enterFromClass: 'opacity-0 scale-90',
}
</script>
