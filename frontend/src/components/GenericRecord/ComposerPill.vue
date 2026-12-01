<!-- The collapsed composer: Reply to the record (or Add a comment), a comment button, and a waiting draft. -->
<template>
  <div
    class="flex items-center gap-1 rounded-6 bg-surface-elevation-2 py-1.5 pl-2 pr-1.5 shadow-md"
    data-composer-pill
  >
    <button
      type="button"
      class="flex min-w-0 flex-1 items-center gap-2 text-left text-base text-ink-gray-5"
      @click="emit('open', primary)"
    >
      <Avatar
        :label="user.full_name || user.name"
        :image="user.user_image"
        size="sm"
      />
      <span class="truncate">
        {{ canEmail ? __('Reply to {0}', [title]) : __('Add a comment...') }}
      </span>
    </button>
    <Button
      v-if="shownDraft"
      size="sm"
      variant="subtle"
      class="shrink-0"
      :label="shownDraft === 'email' ? __('Email draft') : __('Comment draft')"
      @click="emit('open', shownDraft)"
    />
    <Button
      v-if="canEmail"
      icon="lucide-message-square"
      variant="ghost"
      size="sm"
      class="shrink-0"
      :label="__('Add a comment')"
      :tooltip="__('Add a comment')"
      @click="emit('open', 'comment')"
    />
  </div>
</template>

<script setup>
import { usersStore } from '@/stores/users'
import { Avatar } from 'frappe-ui'
import { computed } from 'vue'

const props = defineProps({
  /** The record's title as the header shows it. */
  title: { type: String, required: true },
  canEmail: { type: Boolean, default: false },
  /** The writer an unsent draft waits in: 'email', 'comment' or null. */
  draft: { type: String, default: null },
  /** The writer open in the floating window, if any. */
  writer: { type: String, default: null },
})

const emit = defineEmits(['open'])

// the store swaps in the full user once users load
const { getUser } = usersStore()
const user = computed(() => getUser())
const primary = computed(() => (props.canEmail ? 'email' : 'comment'))
// the open writer already shows its own draft
const shownDraft = computed(() =>
  props.draft && props.draft !== props.writer ? props.draft : null,
)
</script>
