<!-- One person a record is shared with: who they are, and one menu for their level, resharing and removal. -->
<template>
  <div class="flex min-h-11 items-center gap-2.5">
    <UserAvatar :user="person.user" size="lg" />
    <span class="flex min-w-0 flex-1 flex-col">
      <span class="flex min-w-0 items-center gap-1.5">
        <span class="truncate text-base text-ink-gray-8">
          {{ user.full_name }}
        </span>
        <Badge
          v-if="person.canShare"
          :label="__('Can share')"
          theme="gray"
          size="sm"
        />
      </span>
      <span class="truncate text-sm text-ink-gray-5">{{ person.user }}</span>
    </span>
    <DropdownSheet :options="options" :title="user.full_name">
      <Button
        variant="ghost"
        :label="getLevelLabel(person.level)"
        iconRight="lucide-chevron-down"
      />
    </DropdownSheet>
  </div>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import DropdownSheet from '@/components/DropdownSheet.vue'
import { usersStore } from '@/stores/users'
import { getLevelDescription, getLevelLabel } from '@/utils/recordPeople'
import { Badge, Button } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** `{ user, level, canShare }`, getSharedPeople's. */
  person: { type: Object, required: true },
  /** The levels the record offers. */
  levels: { type: Array, required: true },
  /** The levels the current user may give. */
  grantable: { type: Array, required: true },
})

const emit = defineEmits(['setLevel', 'setCanShare', 'remove'])

const { getUser } = usersStore()
const user = computed(() => getUser(props.person.user))

const options = computed(() => [
  {
    group: 'level',
    hideLabel: true,
    options: props.levels.map((level) => ({
      label: getLevelLabel(level),
      description: getLevelDescription(level),
      selected: level === props.person.level,
      disabled: !props.grantable.includes(level),
      onClick: () => level !== props.person.level && emit('setLevel', level),
    })),
  },
  {
    group: 'share',
    hideLabel: true,
    options: [
      {
        label: __('Can share with others'),
        selected: props.person.canShare,
        onClick: () => emit('setCanShare', !props.person.canShare),
      },
    ],
  },
  {
    group: 'remove',
    hideLabel: true,
    options: [
      {
        label: __('Remove access'),
        theme: 'red',
        onClick: () => emit('remove'),
      },
    ],
  },
])
</script>
