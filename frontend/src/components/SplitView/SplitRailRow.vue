<template>
  <RouterLink
    :to="to"
    class="flex h-[72px] shrink-0 items-center gap-3 border-b border-outline-gray-1 px-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-outline-gray-3"
    :class="selected ? 'bg-surface-gray-1' : 'hover:bg-surface-gray-1'"
    :aria-current="selected ? 'page' : undefined"
  >
    <Avatar
      v-if="row.avatar"
      class="shrink-0"
      size="lg"
      :image="row.avatar.image"
      :label="row.avatar.label"
    />
    <div class="flex min-w-0 flex-1 flex-col gap-1.5">
      <div class="flex items-center gap-2">
        <span class="flex min-w-0 flex-1 items-center gap-1.5">
          <span class="truncate text-base text-ink-gray-9">
            {{ row.title }}
          </span>
          <span
            v-if="dirty"
            role="img"
            class="size-1.5 shrink-0 rounded-full bg-surface-amber-5"
            :aria-label="__('Unsaved changes')"
            :title="__('Unsaved changes')"
          />
        </span>
        <Tooltip :text="row.time.label">
          <span class="shrink-0 text-sm text-ink-gray-5">
            {{ row.time.timeAgo }}
          </span>
        </Tooltip>
      </div>
      <div class="flex h-4.5 items-center gap-1 text-sm">
        <template v-if="row.status.label">
          <IndicatorIcon class="-ml-1 shrink-0" :class="row.status.color" />
          <span class="shrink-0 text-ink-gray-7">{{ row.status.label }}</span>
        </template>
        <span class="min-w-0 flex-1 truncate text-ink-gray-5">
          <template v-if="details">
            <span v-if="row.status.label" aria-hidden="true">· </span>
            {{ details }}
          </template>
        </span>
        <MultipleAvatar
          class="shrink-0"
          :class="{ '!mr-0': row.assignees.length == 1 }"
          :avatars="row.assignees"
          size="xs"
          labelClass="hidden"
          hideStatus
        />
      </div>
    </div>
  </RouterLink>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import MultipleAvatar from '@/components/MultipleAvatar.vue'
import { Avatar, Tooltip } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // a row from getRailRow or getGenericRailRow; its avatar may be null
  row: { type: Object, required: true },
  to: { type: Object, required: true },
  selected: { type: Boolean, default: false },
  // the record has unsaved edits
  dirty: { type: Boolean, default: false },
})

const details = computed(() => props.row.details.join(' · '))
</script>
