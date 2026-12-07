<!-- A group's name with its mark: a status's dot, a person's or record's avatar, a dashed ring for Not set. -->
<template>
  <span class="flex min-w-0 items-center gap-2.5">
    <span
      v-if="mark"
      class="flex size-5 shrink-0 items-center justify-center"
      aria-hidden="true"
    >
      <span
        v-if="group.is_not_set"
        class="size-3 rounded-full border border-dashed border-outline-gray-4"
      />
      <IndicatorIcon v-else-if="mark === 'status'" v-bind="dot" />
      <UserAvatar v-else-if="mark === 'user'" :user="group.value" size="sm" />
      <Avatar v-else :label="label" size="sm" />
    </span>
    <span
      class="truncate"
      :class="group.is_not_set ? 'text-ink-gray-5' : 'text-ink-gray-8'"
    >
      {{ label }}
    </span>
  </span>
</template>

<script setup>
import IndicatorIcon from '@/components/Icons/IndicatorIcon.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { Avatar } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  // a get_summary_view group
  group: { type: Object, required: true },
  label: { type: String, required: true },
  // get_summary_view's group_field
  groupField: { type: Object, default: null },
  // each status's IndicatorIcon props, by status
  statusDots: { type: Object, default: () => ({}) },
})

const mark = computed(() => {
  const field = props.groupField
  if (field?.fieldname === 'status') return 'status'
  if (field?.fieldtype !== 'Link') return null
  return field.options === 'User' ? 'user' : 'link'
})

const dot = computed(
  () => props.statusDots[props.group.value] || { class: 'text-ink-gray-4' },
)
</script>
