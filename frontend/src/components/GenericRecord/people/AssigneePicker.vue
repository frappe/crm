<!-- The Assigned to editor on a computer: the avatars open a user search; each tick assigns, each untick unassigns. -->
<template>
  <MultiSelect
    v-model:open="open"
    :modelValue="assigned"
    :options="groups"
    :query="query"
    :loading="loading"
    :filterable="false"
    :emptyText="__('No users found')"
    :placeholder="__('Assign to…')"
    align="end"
    @update:modelValue="reassign"
    @update:query="(text) => (query = text)"
    @update:open="(open) => open && reset()"
  >
    <template #trigger="{ open: isOpen }">
      <ShortcutTooltip
        :label="__('Assign')"
        :combo="getShortcutCombo(SHORTCUTS.assign)"
      >
        <button
          type="button"
          class="flex w-fit min-w-0 max-w-full items-center gap-1 rounded-4 px-1.5 py-1 transition hover:bg-surface-gray-2 focus-visible:focus-ring"
          :aria-label="summary"
        >
          <PeopleAvatars :people="people" :placeholder="__('Add people…')" />
          <span
            v-if="people.length"
            class="lucide-chevron-down size-3.5 shrink-0 text-ink-gray-5 transition-transform"
            :class="{ 'rotate-180': isOpen }"
            aria-hidden="true"
          />
        </button>
      </ShortcutTooltip>
    </template>
    <!-- each pick writes at once, so no Select All or Clear All -->
    <template #footer />
    <template #item-prefix="{ item }">
      <UserAvatar
        :user="item.value"
        :label="item.avatarLabel"
        :image="item.image"
        size="sm"
      />
    </template>
  </MultiSelect>
</template>

<script setup>
import ShortcutTooltip from '@/components/ShortcutTooltip.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import PeopleAvatars from '@/components/GenericRecord/people/PeopleAvatars.vue'
import { useAssignPickerOpen, useUserSearch } from '@/composables/recordPeople'
import { SHORTCUTS, getShortcutCombo } from '@/utils/shortcuts'
import { MultiSelect } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** `{ id, name, image }` for each assignee. */
  people: { type: Array, required: true },
})

const emit = defineEmits(['assign', 'unassign'])

// a record page's A key opens it too
const open = useAssignPickerOpen()

const assigned = computed(() => props.people.map((person) => person.id))
const { query, options, loading, reset } = useUserSearch(() => assigned.value, {
  offerMe: true,
})

// "Assign to me" stands apart from the people under it
const groups = computed(() => {
  const [first, ...rest] = options.value
  if (query.value || !first) return options.value
  return [
    { group: 'me', hideLabel: true, options: [first] },
    { group: 'people', hideLabel: true, options: rest },
  ]
})

const summary = computed(() =>
  props.people.length
    ? __('Assigned to {0}', [
        props.people.map((person) => person.name).join(', '),
      ])
    : __('Assign to…'),
)

function reassign(picked) {
  picked
    .filter((user) => !assigned.value.includes(user))
    .forEach((user) => emit('assign', user))
  assigned.value
    .filter((user) => !picked.includes(user))
    .forEach((user) => emit('unassign', user))
}
</script>
