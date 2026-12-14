<!-- A user picker on a phone: the trigger opens a searchable sheet; each tap picks or drops one person. -->
<template>
  <span class="contents" @click.stop="open = true">
    <slot :open="open" />
  </span>
  <BottomSheet v-model:open="open" :title="title">
    <div class="flex flex-col px-2 pb-8">
      <div class="px-2 pb-2">
        <TextInput
          v-model="query"
          type="search"
          :placeholder="__('Search people')"
          :aria-label="__('Search people')"
        >
          <template #prefix>
            <span
              class="lucide-search size-4 text-ink-gray-5"
              aria-hidden="true"
            />
          </template>
        </TextInput>
      </div>
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        class="flex items-center gap-3 rounded-4 px-3 py-2.5 text-start hover:bg-surface-gray-2"
        :aria-pressed="picked.includes(option.value)"
        @click="toggle(option.value)"
      >
        <UserAvatar
          :user="option.value"
          :label="option.avatarLabel"
          :image="option.image"
          size="md"
        />
        <span class="flex min-w-0 flex-1 flex-col gap-0.5">
          <span class="truncate text-p-base text-ink-gray-8">
            {{ option.label }}
          </span>
          <span
            v-if="option.description"
            class="truncate text-sm text-ink-gray-5"
          >
            {{ option.description }}
          </span>
        </span>
        <span
          v-if="picked.includes(option.value)"
          class="lucide-check size-4 shrink-0 text-ink-gray-7"
          aria-hidden="true"
        />
      </button>
      <p
        v-if="!options.length && !loading"
        class="px-3 py-6 text-center text-sm text-ink-gray-5"
      >
        {{ __('No users found') }}
      </p>
      <div class="px-2 pt-3">
        <Button
          class="w-full"
          size="lg"
          variant="solid"
          :label="__('Done')"
          @click="open = false"
        />
      </div>
    </div>
  </BottomSheet>
</template>

<script setup>
import UserAvatar from '@/components/UserAvatar.vue'
import { useBackClose } from '@/composables/phone'
import { useUserSearch } from '@/composables/recordPeople'
import { BottomSheet, Button, TextInput } from 'frappe-ui'
import { computed, ref, watch } from 'vue'

const props = defineProps({
  title: { type: String, required: true },
  /** The users picked so far. */
  picked: { type: Array, required: true },
  /** Users left out of the list. */
  exclude: { type: Array, default: () => [] },
  /** An "Assign to me" row on top until a search starts. */
  offerMe: { type: Boolean, default: false },
})

const emit = defineEmits(['pick', 'unpick'])

const open = ref(false)
const search = useUserSearch(() => props.picked, { offerMe: props.offerMe })
const { query, loading, reset } = search
const options = computed(() =>
  search.options.value.filter(
    (option) => !props.exclude.includes(option.value),
  ),
)

useBackClose(
  () => open.value,
  () => (open.value = false),
)

watch(open, (isOpen) => isOpen && reset())

function toggle(user) {
  emit(props.picked.includes(user) ? 'unpick' : 'pick', user)
}
</script>
