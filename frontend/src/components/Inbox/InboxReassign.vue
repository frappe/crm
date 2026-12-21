<!-- Who holds a teammate's Inbox item, as a menu that hands it to someone else: the record page's Assign to search, picking one person. -->
<template>
  <Combobox
    v-model:open="open"
    :modelValue="holder"
    :options="groups"
    :query="query"
    :loading="loading"
    :filterable="false"
    :emptyText="__('No users found')"
    :placeholder="__('Reassign to…')"
    align="end"
    @update:modelValue="pick"
    @update:query="(text) => (query = text)"
    @update:open="(isOpen) => isOpen && reset()"
  >
    <template #trigger="{ open: isOpen }">
      <Button
        variant="ghost"
        class="min-w-0"
        :loading="acting"
        :aria-label="__('Reassign from {0}', [holderName])"
      >
        <template #prefix>
          <UserAvatar :user="holder" size="sm" class="shrink-0" hideStatus />
        </template>
        <span class="truncate">{{ holderName }}</span>
        <template #suffix>
          <span
            class="size-4 shrink-0 text-ink-gray-5"
            :class="isOpen ? 'lucide-chevron-up' : 'lucide-chevron-down'"
            aria-hidden="true"
          />
        </template>
      </Button>
    </template>
    <template #item-prefix="{ item }">
      <UserAvatar
        :user="item.value"
        :label="item.avatarLabel"
        :image="item.image"
        size="sm"
      />
    </template>
  </Combobox>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { useUserSearch } from '@/composables/recordPeople'
import { usersStore } from '@/stores/users'
import { Button, Combobox } from 'frappe-ui'
import { computed, ref } from 'vue'

const props = defineProps({
  /** The user holding the item. */
  holder: { type: String, required: true },
  /** A reassign is running. */
  acting: { type: Boolean, default: false },
})

/** `reassign`: the user picked to take the item over. */
const emit = defineEmits(['reassign'])

const { getUserLabel } = usersStore()
const open = ref(false)
const holderName = computed(() => getUserLabel(props.holder))

const { query, options, loading, reset } = useUserSearch(() => [props.holder], {
  offerMe: true,
})

// one line each: the email is left out (the search still matches it);
// "Assign to me" stands apart from the people under it, as in Assign to
const groups = computed(() => {
  const people = options.value.map(({ description, ...option }) => option)
  const [first, ...rest] = people
  if (query.value || !first) return people
  return [
    { group: 'me', hideLabel: true, options: [first] },
    { group: 'people', hideLabel: true, options: rest },
  ]
})

function pick(user) {
  if (user && user !== props.holder) emit('reassign', user)
}
</script>
