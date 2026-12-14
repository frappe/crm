<!-- A call log's Caller or Receiver cell: a CRM user, or the other party by
     name (callColumns.getCallParty), else by number. -->
<template>
  <div class="flex min-w-0 items-center gap-2 text-base text-ink-gray-7">
    <UserAvatar
      v-if="party.user"
      :user="party.user"
      size="sm"
      class="shrink-0"
    />
    <Avatar
      v-else-if="party.isNamed"
      size="sm"
      :image="party.image"
      :label="party.label"
      class="shrink-0"
    />
    <Avatar v-else size="sm" label="#" class="shrink-0">
      <Icon icon="lucide-phone" class="size-3" />
    </Avatar>
    <span class="truncate">{{ party.label }}</span>
  </div>
</template>

<script setup>
import Icon from '@/components/Icon.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { usersStore } from '@/stores/users'
import { Avatar } from 'frappe-ui'
import { computed } from 'vue'
import { getCallParty } from './callColumns'

const props = defineProps({
  row: { type: Object, required: true },
  column: { type: Object, required: true },
})

const { getUser } = usersStore()

const party = computed(() =>
  getCallParty(props.row, props.column.fieldname, getUser),
)
</script>
